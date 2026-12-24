/**
 * An in-memory stand-in for the Supabase client, so tests never touch a real
 * project. Supports the query shapes the app uses, the 1,000-row cap, the
 * unique index on drafts, and deleting an entry's letters with it.
 */
type Row = Record<string, unknown> & { id?: string };
type Result = { data: unknown; error: unknown };

const MAX_ROWS = 1000;

export const db: Record<string, Row[]> = {};
export const storage = { removed: [] as string[], signed: [] as string[] };
export const control = {
  failWrites: false,
  failReads: false,
  /** Runs before each write, so a test can hold one open. */
  beforeWrite: null as null | (() => Promise<void>),
};

let nextId = 0;

export function resetFake() {
  for (const table of Object.keys(db)) delete db[table];
  storage.removed = [];
  storage.signed = [];
  control.failWrites = false;
  control.failReads = false;
  control.beforeWrite = null;
}

function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  const orders: { column: string; ascending: boolean }[] = [];
  let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
  let body: Row[] = [];
  let changes: Row = {};
  let range: [number, number] = [0, MAX_ROWS - 1];
  let cardinality: 'many' | 'single' | 'maybeSingle' = 'many';

  const filter = (test: (row: Row) => boolean) => { filters.push(test); return query; };

  const run = async (): Promise<Result> => {
    if (action === 'select' ? control.failReads : control.failWrites) {
      return { data: null, error: new Error('Failed to fetch') };
    }
    if (action !== 'select') await control.beforeWrite?.();

    const rows = (db[table] ??= []);
    if (action === 'insert') {
      const duplicate = body.some((b) => rows.some((r) =>
        (b.id && r.id === b.id) ||
        (table === 'journal_entries' && b.status === 'draft' && r.status === 'draft' &&
          r.timestamp_started === b.timestamp_started)));
      if (duplicate) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      const added = body.map((b) => ({ id: `row-${++nextId}`, created_at: new Date().toISOString(), ...b }));
      rows.push(...added);
      return shape(added);
    }

    let hits = rows.filter((row) => filters.every((test) => test(row)));
    if (action === 'update') hits.forEach((row) => Object.assign(row, changes));
    if (action === 'delete') {
      db[table] = rows.filter((row) => !hits.includes(row));
      if (table === 'journal_entries' && db.future_letters) {
        db.future_letters = db.future_letters.filter((letter) => !hits.some(({ id }) => id === letter.source_entry_id));
      }
    }
    if (action === 'select') {
      hits = [...hits].sort((a, b) => {
        for (const { column, ascending } of orders) {
          const [x, y] = [String(a[column] ?? ''), String(b[column] ?? '')];
          if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
        }
        return 0;
      }).slice(range[0], Math.min(range[1] + 1, range[0] + MAX_ROWS));
    }
    return shape(hits.map((row) => ({ ...row })));
  };

  const shape = (rows: Row[]): Result => {
    if (cardinality === 'many') return { data: rows, error: null };
    if (rows.length === 0 && cardinality === 'single') return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    return { data: rows[0] ?? null, error: null };
  };

  const query = {
    select: () => query,
    insert: (rows: Row | Row[]) => { action = 'insert'; body = [rows].flat(); return query; },
    update: (values: Row) => { action = 'update'; changes = values; return query; },
    delete: () => { action = 'delete'; return query; },
    eq: (column: string, value: unknown) => filter((row) => row[column] === value),
    neq: (column: string, value: unknown) => filter((row) => row[column] !== value),
    is: (column: string, value: unknown) => filter((row) => (row[column] ?? null) === value),
    not: (column: string, _op: string, value: unknown) => filter((row) => (row[column] ?? null) !== value),
    in: (column: string, values: unknown[]) => filter((row) => values.includes(row[column])),
    lte: (column: string, value: string) => filter((row) => String(row[column]) <= value),
    order: (column: string, options?: { ascending?: boolean }) => {
      orders.push({ column, ascending: options?.ascending !== false });
      return query;
    },
    limit: (count: number) => { range = [0, count - 1]; return query; },
    range: (start: number, end: number) => { range = [start, end]; return query; },
    single: () => { cardinality = 'single'; return query; },
    maybeSingle: () => { cardinality = 'maybeSingle'; return query; },
    then: <T>(resolve: (result: Result) => T, reject?: (reason: unknown) => T) =>
      Promise.resolve().then(run).then(resolve, reject),
  };
  return query;
}

export const SUPABASE_URL = 'https://fake.supabase.co';
export const OPENED_FROM_RECOVERY_LINK = false;

export const supabase = {
  from,
  storage: {
    from: () => ({
      createSignedUrl: async (path: string) => {
        storage.signed.push(path);
        return { data: { signedUrl: `https://fake.supabase.co/storage/v1/object/sign/journal-images/${path}?token=fresh` }, error: null };
      },
      remove: async (paths: string[]) => {
        storage.removed.push(...paths);
        return { data: null, error: null };
      },
    }),
  },
};
