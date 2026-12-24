import { useCallback, useEffect, useReducer } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useJournal } from '@/contexts/JournalContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchAttachedLetters,
  fetchDueLetters,
  fetchLettersWithoutEntry,
  markLetterOpened,
  hasUnsealedLetter,
  processPendingFutureLetters,
  saveLetterReply,
} from './letters';
import { logger } from '@/lib/logger';
import { scrollBehavior } from '@/lib/motion';
import { trackEvent } from '@/lib/analytics';
import type { FutureLetter, JournalEntry } from '@/types';

const dueKey = (userId: string | undefined) => ['future-letters-due', userId] as const;
const attachedKey = (userId: string | undefined) => ['future-letters-attached', userId] as const;

// A stable empty list, so entries without letters don't re-render needlessly.
const NO_LETTERS: FutureLetter[] = [];

/**
 * Letters change on the order of once a year, and the two queries below are
 * mounted on every entry page. A generous staleTime keeps navigating between
 * entries from re-fetching and re-decrypting the same rows.
 */
const LETTERS_STALE_TIME = 5 * 60 * 1000;

/**
 * Shorter for the arrivals query: it's a single query at the top of the feed,
 * and it's the one that should notice a letter crossing its delivery moment
 * reasonably promptly (immediately, in dev's 30-second delivery mode).
 */
const ARRIVALS_STALE_TIME = 30 * 1000;

/**
 * A letter lives in two caches at once — the feed's due list and its source
 * entry's archive — so every mutation has to touch both, or opening a letter
 * in one place leaves a stale copy in the other. These write to both directly
 * rather than invalidating: the data is already known, and an invalidate would
 * mean a round trip plus a re-decrypt for a change we can apply locally.
 */
function patchLetterEverywhere(
  queryClient: QueryClient,
  userId: string | undefined,
  letter: FutureLetter,
  patch: Partial<FutureLetter>,
): () => void {
  const dueSnapshot = queryClient.getQueryData<FutureLetter[]>(dueKey(userId));
  const attachedSnapshot = queryClient.getQueryData<FutureLetter[]>(attachedKey(userId));

  // Opened letters drop out of the due list by definition (`opened_at IS NULL`).
  queryClient.setQueryData<FutureLetter[]>(dueKey(userId), (prev) =>
    (prev || []).flatMap((l) =>
      l.id !== letter.id ? [l] : patch.openedAt !== undefined ? [] : [{ ...l, ...patch }],
    ),
  );

  queryClient.setQueryData<FutureLetter[]>(attachedKey(userId), (prev) =>
    prev?.map((l) => (l.id === letter.id ? { ...l, ...patch } : l)),
  );

  return () => {
    queryClient.setQueryData(dueKey(userId), dueSnapshot);
    queryClient.setQueryData(attachedKey(userId), attachedSnapshot);
  };
}

/**
 * Shared open/reply mutations. Both apply optimistically before the network
 * call so the UI never waits on a round trip, and both roll the cache back if
 * the write fails — otherwise a letter would look opened (or replied to) and
 * silently revert on the next load.
 */
function useLetterMutations(userId: string | undefined) {
  const queryClient = useQueryClient();

  const openLetter = useCallback(
    async (letter: FutureLetter) => {
      if (!userId || letter.openedAt !== undefined) return;

      const rollback = patchLetterEverywhere(queryClient, userId, letter, { openedAt: Date.now() });
      try {
        await markLetterOpened(letter.id, userId);
      } catch (error) {
        logger.error('useLetters', 'failed to open letter:', error);
        rollback();
        // The letter is already on screen, so only say what didn't get saved.
        toast.error("Couldn't save that you opened this letter. It may show up as new again.");
      }
    },
    [queryClient, userId],
  );

  const saveReply = useCallback(
    async (letter: FutureLetter, reply: string) => {
      if (!userId) return;

      const rollback = patchLetterEverywhere(queryClient, userId, letter, {
        reply,
        repliedAt: Date.now(),
      });
      try {
        await saveLetterReply(letter.id, reply, userId);
      } catch (error) {
        logger.error('useLetters', 'failed to save letter reply:', error);
        rollback();
        // Rethrow so the card can keep the draft on screen instead of
        // clearing a reply that was never stored.
        throw error;
      }
    },
    [queryClient, userId],
  );

  return { openLetter, saveReply };
}

/**
 * Letters that have arrived (delivery date passed) and haven't been opened
 * yet, for the top of the main feed.
 *
 * Deliberately just a filtered, indexed query (`deliver_at <= now()`), not a
 * background job or a live subscription: "delivered" here means "shows up
 * next time you open Echo," which this is already correct for on every
 * mount (and every window refocus — react-query's default behavior, not
 * anything custom). That's the whole mechanism, and it costs the same
 * whether it's 1 user or 100,000 — no polling, no websocket, no scheduler.
 */
export function useArrivedLetters() {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const { openLetter, saveReply } = useLetterMutations(userId);

  const { data: dueLetters = NO_LETTERS } = useQuery<FutureLetter[]>({
    queryKey: dueKey(userId),
    queryFn: () => fetchDueLetters(userId as string),
    enabled: !!userId,
    staleTime: ARRIVALS_STALE_TIME,
  });

  // Kept up to date by replies from anywhere, unlike a letter that has left the due list.
  const { data: attachedLetters = NO_LETTERS } = useQuery<FutureLetter[]>({
    queryKey: attachedKey(userId),
    queryFn: () => fetchAttachedLetters(userId as string),
    enabled: !!userId,
    staleTime: LETTERS_STALE_TIME,
  });

  return { dueLetters, attachedLetters, openLetter, saveReply };
}

/**
 * All letters attached to a given entry (its permanent archive), plus
 * mutations for opening one from here and saving a reply.
 *
 * Every entry in the feed calls this, so they share one query for all the
 * user's letters and each picks out its own, instead of one request per entry.
 */
export function useEntryLetters(entryId: string | undefined) {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const { openLetter, saveReply } = useLetterMutations(userId);

  const selectForEntry = useCallback(
    (letters: FutureLetter[]) => letters.filter((letter) => letter.sourceEntryId === entryId),
    [entryId],
  );

  const { data: letters = NO_LETTERS } = useQuery({
    queryKey: attachedKey(userId),
    queryFn: () => fetchAttachedLetters(userId as string),
    select: selectForEntry,
    enabled: !!userId && !!entryId,
    staleTime: LETTERS_STALE_TIME,
  });

  return { letters, openLetter, saveReply };
}

/** Takes a deleted entry's letters off the screen. The database deletes them along with the entry. */
export function useForgetEntryLetters() {
  const userId = useAuth().authState.user?.id;
  const queryClient = useQueryClient();
  return useCallback((entryId: string) => {
    for (const queryKey of [dueKey(userId), attachedKey(userId)]) {
      queryClient.setQueryData<FutureLetter[]>(queryKey, (letters) =>
        letters?.filter((letter) => letter.sourceEntryId !== entryId));
    }
  }, [queryClient, userId]);
}

/** One letter from an entry, or undefined until it's loaded. */
export function useLetter(letterId: string | null): FutureLetter | undefined {
  const userId = useAuth().authState.user?.id;
  const { data } = useQuery({
    queryKey: attachedKey(userId),
    queryFn: () => fetchAttachedLetters(userId as string),
    select: (letters: FutureLetter[]) => letters.find((letter) => letter.id === letterId),
    enabled: !!userId && !!letterId,
    staleTime: LETTERS_STALE_TIME,
  });
  return data;
}

/** setTimeout fires at once past ~24.8 days, and nobody keeps a page open that long. */
const ARRIVAL_TIMER_LIMIT_MS = 24 * 60 * 60 * 1000;

/** Whether a letter's delivery time has passed. Changes by itself if that happens on screen. */
export function useHasArrived(deliverAt: string): boolean {
  const [, checkAgain] = useReducer((count: number) => count + 1, 0);
  const arrivesAt = Date.parse(deliverAt);
  useEffect(() => {
    const wait = arrivesAt - Date.now();
    if (!(wait > 0 && wait < ARRIVAL_TIMER_LIMIT_MS)) return;
    const timer = window.setTimeout(checkAgain, wait + 50);
    return () => window.clearTimeout(timer);
  }, [arrivesAt]);
  return arrivesAt <= Date.now();
}

/** Opened letters whose entry was deleted back when that kept its letters. */
export function useLettersWithoutEntry() {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const { openLetter, saveReply } = useLetterMutations(userId);
  const queryClient = useQueryClient();
  const queryKey = ['future-letters-without-entry', userId];

  const { data: letters = NO_LETTERS } = useQuery({
    queryKey,
    queryFn: () => fetchLettersWithoutEntry(userId as string),
    enabled: !!userId,
  });

  const saveReplyAndRefresh = async (letter: FutureLetter, reply: string) => {
    await saveReply(letter, reply);
    await queryClient.invalidateQueries({ queryKey });
  };
  return { letters, openLetter, saveReply: saveReplyAndRefresh };
}

/**
 * True if a letter in the entry still needs a delivery date, after pointing the
 * writer to it. Saving the entry anyway would hide the letter without sending it.
 */
export function askToSealLetters(content: string): boolean {
  if (!hasUnsealedLetter(content)) return false;
  toast.info('Choose when your letter should arrive.');
  document.querySelector('[data-unsealed-letter]')?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  return true;
}

/**
 * Sends the sealed letters in an entry that has just been saved, then marks
 * them as sent in the entry's text. Never throws: the entry itself is already
 * safe, and anything left unsent is picked up the next time it's saved.
 */
export function useSendPendingLetters() {
  const queryClient = useQueryClient();
  const { updateEntry } = useJournal();

  return useCallback(async (entry: JournalEntry, userId: string): Promise<void> => {
    try {
      const { content, created, failed } =
        await processPendingFutureLetters(entry.content, entry.id, userId);

      if (failed > 0) {
        toast.error("Your entry was saved, but a letter to your future self wasn't sent. Edit and save the entry to try again.");
      }
      if (created.length > 0) {
        created.forEach(() => trackEvent('future_letter_created'));
        void queryClient.invalidateQueries({ queryKey: attachedKey(userId) });
        void queryClient.invalidateQueries({ queryKey: dueKey(userId) });
        await updateEntry({ ...entry, content }, entry);
      }
    } catch (error) {
      logger.error('useLetters', 'failed to send letters:', error);
    }
  }, [queryClient, updateEntry]);
}
