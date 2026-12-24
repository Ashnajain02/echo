/**
 * Letters to your future self: a short letter written inside an entry (see
 * letterNode.ts), sealed until a date the writer picks (see delivery.ts), and
 * kept in the entry it came from.
 *
 * message/reply are client-side encrypted with the same primitives as entry
 * content (see @/utils/encryption) — same trust level as an entry itself.
 */
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { encryptText, decryptText } from '@/utils/encryption';
import type { FutureLetter, FutureLetterKind } from '@/types';
import type { Database } from '@/integrations/supabase/types';
import { fetchAllRows } from '@/utils/supabaseRows';
import { logger } from '@/lib/logger';
import { deliveryDate } from './delivery';

type FutureLetterRow = Database['public']['Tables']['future_letters']['Row'];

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

/** The id belongs to a letter from another entry, or to one that was already read. */
class LetterIdTakenError extends Error {}

interface NewLetter {
  id: string;
  userId: string;
  sourceEntryId: string;
  kind: FutureLetterKind;
  message: string;
  deliverAt: string;
}

/**
 * For a letter that turns out to have been sent before: the entry it's in
 * couldn't be saved afterwards, so it still looked unsent there. If it was
 * edited since, the edit goes into the letter that's already on its way.
 */
async function updateSentLetter({ id, userId, sourceEntryId, message, deliverAt }: NewLetter): Promise<string> {
  const { data: sent, error: readError } = await supabase
    .from('future_letters')
    .select('source_entry_id, message_encrypted, deliver_at, opened_at')
    .eq('id', id)
    .maybeSingle();
  if (readError) throw readError;
  if (sent?.source_entry_id !== sourceEntryId) throw new LetterIdTakenError();

  const isSameMessage = await decryptText(sent.message_encrypted, userId) === message;
  const hasArrived = Date.parse(sent.deliver_at) <= Date.now();
  if (isSameMessage && (sent.opened_at || hasArrived)) return sent.deliver_at;

  const { data: updated, error } = await supabase
    .from('future_letters')
    .update({ message_encrypted: await encryptText(message, userId), deliver_at: deliverAt })
    .eq('id', id)
    .eq('user_id', userId)
    .is('opened_at', null)
    .select('id');
  if (error) throw error;
  // Already read, so new words need a letter of their own.
  if (updated.length === 0) throw new LetterIdTakenError();
  return deliverAt;
}

/**
 * Creates a sealed letter. `id` is chosen by the caller and stays the same on
 * a retry, so a letter whose first attempt did reach the database isn't sent
 * twice.
 */
export async function createFutureLetter(letter: NewLetter): Promise<FutureLetter> {
  const { id, userId, sourceEntryId, kind, message } = letter;
  let { deliverAt } = letter;

  const { error } = await supabase.from('future_letters').insert({
    id,
    user_id: userId,
    source_entry_id: sourceEntryId,
    kind,
    message_encrypted: await encryptText(message, userId),
    deliver_at: deliverAt,
  });
  if (error?.code === UNIQUE_VIOLATION) deliverAt = await updateSentLetter(letter);
  else if (error) throw error;

  return { id, sourceEntryId, kind, message, deliverAt, createdAt: Date.now() };
}

/**
 * Letters due (deliver_at has passed) and not yet opened — the feed's
 * arrivals.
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

/**
 * Opened letters whose entry was deleted, newest first. No entry shows these.
 * Only older ones exist: an entry's letters are now deleted with it.
 */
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

/** A repeatable id for a letter sealed before letters were given ids (see letterNode.ts). */
async function deriveLetterId(...parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join('\n'));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

// Not where it runs into the sentence, as in "Dear future me and my sister".
const TYPED_SALUTATION = /^\s*dear future me\b(?!\s*['’&+\d]|\s+(?:and|plus|with|who|in|of|at)\b)[\s,.!:;…–—-]*/i;

/** The salutation is printed on every note, so it's left out where someone also typed it. */
export const withoutSalutation = (message: string) => message.replace(TYPED_SALUTATION, '');

/** Whether there's more to a letter than its salutation. */
export const hasWords = (message: string) => withoutSalutation(message).trim() !== '';

/** Whether the entry has a letter with words in it and no delivery date yet. */
export function hasUnsealedLetter(content: string): boolean {
  if (!content.includes('data-future-letter')) return false;
  const doc = new DOMParser().parseFromString(content, 'text/html');
  return Array.from(doc.querySelectorAll('[data-future-letter][data-sealed="false"]'))
    .some((letter) => hasWords(letter.getAttribute('data-message') ?? ''));
}

interface ProcessedLetters {
  content: string;
  created: FutureLetter[];
  /** Sealed letters that couldn't be sent. They stay pending in the content. */
  failed: number;
}

/**
 * Scans saved entry content for sealed letters that haven't been sent yet (see
 * letterNode.ts), creates a future_letters row for each, and returns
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
  if (!content || !content.includes('data-future-letter')) {
    return { content, created, failed };
  }

  const doc = new DOMParser().parseFromString(content, 'text/html');
  const chips = Array.from(doc.querySelectorAll('div[data-future-letter]:not([data-created])'));
  const usedIds = new Set<string>();

  for (const [index, chip] of chips.entries()) {
    const kind = (chip.getAttribute('data-kind') as FutureLetterKind) || 'note';
    const message = chip.getAttribute('data-message')?.trim();
    if (!message || chip.getAttribute('data-sealed') === 'false') continue;
    // Counted from when the entry is published, not from when a draft was started.
    const deliverAt = deliveryDate(chip.getAttribute('data-deliver-in'));

    try {
      let id = chip.getAttribute('data-letter-id');
      // A chip that was copied and pasted carries the same id as the original.
      if (!id || usedIds.has(id)) {
        id = await deriveLetterId(sourceEntryId, id ?? '', String(index), message);
      }
      usedIds.add(id);

      try {
        created.push(await createFutureLetter({ id, userId, sourceEntryId, kind, message, deliverAt }));
      } catch (error) {
        if (!(error instanceof LetterIdTakenError)) throw error;
        id = await deriveLetterId(sourceEntryId, id, String(index), message);
        created.push(await createFutureLetter({ id, userId, sourceEntryId, kind, message, deliverAt }));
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
  };
}
