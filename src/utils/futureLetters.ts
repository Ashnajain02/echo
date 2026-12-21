/**
 * Future Letters — a short note or question, written inline while journaling
 * (see futureLetterNode.ts for the composer block), sealed with a delivery
 * date 6 months out, and re-attached to the entry it came from.
 *
 * message/reply are client-side encrypted with the same primitives as entry
 * content (see @/utils/encryption) — same trust level as an entry itself.
 */
import { addMonths } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { encryptText, decryptText } from '@/utils/encryption';
import type { FutureLetter, FutureLetterKind } from '@/types';
import type { Database } from '@/integrations/supabase/types';
import { fetchAllRows } from '@/utils/supabaseRows';
import { logger } from '@/lib/logger';

type FutureLetterRow = Database['public']['Tables']['future_letters']['Row'];

const DELIVERY_MONTHS_OUT = 6;

// Dev-only testing aid: in `npm run dev` (import.meta.env.DEV), letters
// arrive 30 seconds after being sealed instead of 6 months out, so the
// arrival/opening experience can be previewed without waiting. This reverts
// automatically in production builds (`vite build`) — nothing to remember
// to undo before shipping.
const DEV_DELIVERY_DELAY_MS = 30_000;

/**
 * Picks the delivery date — 6 months out in production, or 30 seconds out
 * in dev builds (see above). Returns a full ISO timestamp.
 */
export function defaultDeliveryDate(from: Date = new Date()): string {
  if (import.meta.env.DEV) {
    return new Date(from.getTime() + DEV_DELIVERY_DELAY_MS).toISOString();
  }

  // addMonths clamps to the end of shorter months (31 Aug -> 28 Feb, not 3 Mar).
  return addMonths(from, DELIVERY_MONTHS_OUT).toISOString();
}

function mapRow(row: FutureLetterRow, decryptedMessage: string, decryptedReply?: string): FutureLetter {
  return {
    id: row.id,
    sourceEntryId: row.source_entry_id,
    kind: row.kind as FutureLetterKind,
    message: decryptedMessage,
    reply: decryptedReply,
    deliverAt: row.deliver_at,
    createdAt: new Date(row.created_at).getTime(),
    openedAt: row.opened_at ? new Date(row.opened_at).getTime() : undefined,
    repliedAt: row.replied_at ? new Date(row.replied_at).getTime() : undefined,
  };
}

async function decryptRow(row: FutureLetterRow, userId: string): Promise<FutureLetter> {
  const message = await decryptText(row.message_encrypted, userId);
  const reply = row.reply_encrypted ? await decryptText(row.reply_encrypted, userId) : undefined;
  return mapRow(row, message, reply);
}

/** Decrypts rows, leaving out any that can't be unlocked, and says so. */
async function decryptRows(rows: FutureLetterRow[], userId: string): Promise<FutureLetter[]> {
  const results = await Promise.allSettled(rows.map((row) => decryptRow(row, userId)));
  if (results.some((result) => result.status === 'rejected')) {
    toast.error("Some letters couldn't be opened. They're still saved. Reload the page to try again.", { id: 'locked-letters' });
  }
  return results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
}

const UNIQUE_VIOLATION = '23505';

/** The id belongs to a letter from another entry. */
class LetterIdTakenError extends Error {}

/**
 * Creates a sealed letter. `id` is chosen by the caller and stays the same on
 * a retry, so a letter whose first attempt did reach the database isn't sent
 * twice.
 */
export async function createFutureLetter(params: {
  id: string;
  userId: string;
  sourceEntryId: string;
  kind: FutureLetterKind;
  message: string;
  deliverAt?: string;
}): Promise<FutureLetter> {
  const { id, userId, sourceEntryId, kind, message } = params;
  const deliverAt = params.deliverAt ?? defaultDeliveryDate();

  const { error } = await supabase.from('future_letters').insert({
    id,
    user_id: userId,
    source_entry_id: sourceEntryId,
    kind,
    message_encrypted: await encryptText(message, userId),
    deliver_at: deliverAt,
  });
  if (error?.code === UNIQUE_VIOLATION) {
    // Either an earlier try that worked, or a letter copied from another entry.
    const { data: existing, error: readError } = await supabase
      .from('future_letters')
      .select('source_entry_id')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw readError;
    if (existing?.source_entry_id !== sourceEntryId) throw new LetterIdTakenError();
  } else if (error) {
    throw error;
  }

  return { id, sourceEntryId, kind, message, deliverAt, createdAt: Date.now() };
}

/**
 * Letters due (deliver_at has passed) and not yet opened — the feed "a letter
 * arrived" banner.
 *
 * Reads throw rather than returning `[]`, so React Query can retry them and
 * distinguish "no letters" from "couldn't load"; swallowing the error here
 * would cache an empty list and quietly hide a letter that had arrived.
 */
export async function fetchDueLetters(userId: string): Promise<FutureLetter[]> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('future_letters')
    .select('*')
    .eq('user_id', userId)
    .is('opened_at', null)
    .lte('deliver_at', now)
    .order('deliver_at', { ascending: true });

  if (error) {
    logger.error('futureLetters', 'failed to fetch due letters:', error);
    throw error;
  }
  return decryptRows(data || [], userId);
}

/** Every letter that belongs to an entry, oldest first. Callers pick out the ones they need. */
export async function fetchAttachedLetters(userId: string): Promise<FutureLetter[]> {
  try {
    const rows = await fetchAllRows((from, to) =>
      supabase
        .from('future_letters')
        .select('*')
        .eq('user_id', userId)
        .not('source_entry_id', 'is', null)
        .order('created_at', { ascending: true })
        .order('id')
        .range(from, to),
    );
    return decryptRows(rows, userId);
  } catch (error) {
    logger.error('futureLetters', 'failed to fetch letters:', error);
    throw error;
  }
}

/** Opened letters whose entry was deleted, newest first. No entry shows these. */
export async function fetchLettersWithoutEntry(userId: string): Promise<FutureLetter[]> {
  const rows = await fetchAllRows((from, to) =>
    supabase
      .from('future_letters')
      .select('*')
      .eq('user_id', userId)
      .is('source_entry_id', null)
      .not('opened_at', 'is', null)
      .order('opened_at', { ascending: false })
      .order('id')
      .range(from, to),
  );
  return decryptRows(rows, userId);
}

/**
 * Writes throw too — the callers apply the change optimistically and need to
 * know to roll back. `user_id` is matched alongside `id` so a mismatched
 * write is an explicit no-op rather than relying on RLS alone.
 */
export async function markLetterOpened(letterId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('future_letters')
    .update({ opened_at: new Date().toISOString() })
    .eq('id', letterId)
    .eq('user_id', userId)
    // Never overwrite the original opened-at: re-opening an already-read
    // letter is a no-op, not a new arrival timestamp.
    .is('opened_at', null);

  if (error) {
    logger.error('futureLetters', 'failed to mark letter opened:', error);
    throw error;
  }
}

export async function saveLetterReply(letterId: string, reply: string, userId: string): Promise<void> {
  const replyEncrypted = await encryptText(reply, userId);
  const { data, error } = await supabase
    .from('future_letters')
    .update({ reply_encrypted: replyEncrypted, replied_at: new Date().toISOString() })
    .eq('id', letterId)
    .eq('user_id', userId)
    // Never overwrite a reply saved on another device.
    .is('replied_at', null)
    .select('id');

  if (error) {
    logger.error('futureLetters', 'failed to save letter reply:', error);
    throw error;
  }
  if (data.length > 0) return;

  const { data: existing, error: readError } = await supabase
    .from('future_letters')
    .select('reply_encrypted')
    .eq('id', letterId)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw readError;
  if (!existing?.reply_encrypted) throw new Error('This letter no longer exists, so your reply was not saved.');
  // The same reply means an earlier try worked and its answer was lost.
  if (await decryptText(existing.reply_encrypted, userId) !== reply) {
    throw new Error('You already replied to this letter somewhere else. Copy this reply, then reload the page to see the other one.');
  }
}

/** A repeatable id for a letter sealed before letters were given ids (see futureLetterNode.ts). */
async function deriveLetterId(...parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join('\n'));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

interface ProcessedLetters {
  content: string;
  created: FutureLetter[];
  /** Sealed letters that couldn't be sent. They stay pending in the content. */
  failed: number;
  /** Letters with text that were never sealed. They stay in the content for later. */
  unsealed: number;
}

/**
 * Scans saved entry content for sealed letters that haven't been sent yet (see
 * futureLetterNode.ts), creates a future_letters row for each, and returns
 * the content with those chips flagged `data-created` and stripped of their
 * `data-message` attribute — so a chip is only ever sent once, even across
 * repeated edits/saves of the same entry.
 */
export async function processPendingFutureLetters(
  content: string,
  sourceEntryId: string,
  userId: string,
): Promise<ProcessedLetters> {
  const created: FutureLetter[] = [];
  let failed = 0;
  let unsealed = 0;
  if (!content || !content.includes('data-future-letter')) {
    return { content, created, failed, unsealed };
  }

  const doc = new DOMParser().parseFromString(content, 'text/html');
  const chips = Array.from(doc.querySelectorAll('div[data-future-letter]:not([data-created])'));
  const usedIds = new Set<string>();

  for (const [index, chip] of chips.entries()) {
    const kind = (chip.getAttribute('data-kind') as FutureLetterKind) || 'note';
    const message = chip.getAttribute('data-message')?.trim();
    if (!message) continue;
    if (chip.getAttribute('data-sealed') === 'false') {
      unsealed += 1;
      continue;
    }

    try {
      let id = chip.getAttribute('data-letter-id');
      // A chip that was copied and pasted carries the same id as the original.
      if (!id || usedIds.has(id)) {
        id = await deriveLetterId(sourceEntryId, id ?? '', String(index), message);
      }
      usedIds.add(id);

      try {
        created.push(await createFutureLetter({ id, userId, sourceEntryId, kind, message }));
      } catch (error) {
        if (!(error instanceof LetterIdTakenError)) throw error;
        id = await deriveLetterId(sourceEntryId, id, String(index), message);
        created.push(await createFutureLetter({ id, userId, sourceEntryId, kind, message }));
      }
      usedIds.add(id);
      chip.setAttribute('data-created', 'true');
      chip.setAttribute('data-letter-id', id);
      chip.removeAttribute('data-message');
    } catch (error) {
      logger.error('futureLetters', 'failed to create future letter:', error);
      failed += 1;
    }
  }

  return {
    content: created.length > 0 ? doc.body.innerHTML : content,
    created,
    failed,
    unsealed,
  };
}
