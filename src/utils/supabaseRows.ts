const PAGE_SIZE = 1000;

interface PageResult<T> {
  data: T[] | null;
  error: unknown;
}

/**
 * Reads every row of a query, one page at a time. The API returns at most
 * 1,000 rows per request, so a single request would silently drop the rest.
 * The query must have a stable order.
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/**
 * An update that matches no row is not an error to the API, so callers ask for
 * the changed ids back and check them here. Otherwise a write to an entry that
 * was deleted elsewhere would look saved.
 */
export function assertRowUpdated(data: unknown[] | null | undefined, message: string): void {
  if (!data || data.length === 0) throw new Error(message);
}
