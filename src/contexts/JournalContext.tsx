import React, { createContext, useContext, useEffect, useMemo, useState, useRef, useCallback } from 'react';
import type { JournalEntry, JournalComment, Mood, MusicTrack, WeatherData } from '@/types';
import { useAuth } from './AuthContext';
import { clearReplyDrafts } from '@/features/letters/useReplyDrafts';
import { useSerialQueue } from '@/hooks/useSerialQueue';
import { supabase } from '@/integrations/supabase/client';

import { encryptJournalEntry, encryptText, decryptJournalEntry, decryptText } from '@/utils/encryption';
import { mapDbRowToJournalEntry, buildDbPayload } from '@/utils/journalEntryMapper';
import { assertRowUpdated, fetchAllRows } from '@/utils/supabaseRows';
import { getLocalDate } from '@/utils/dateUtils';
import { EntryChangedError } from '@/lib/errors';
import { logger } from '@/lib/logger';

/** What the entry editor holds before it's saved. */
export interface UnsavedEdit {
  content: string;
  mood: Mood;
  track?: MusicTrack;
  weather?: WeatherData;
  /** The entry as it was when editing started. */
  startedFrom: JournalEntry;
}

interface JournalContextType {
  entries: JournalEntry[];
  addEntry: (entry: JournalEntry) => Promise<void>;
  /**
   * These two throw EntryChangedError, saving nothing, if the entry on the
   * server isn't the one the change started from.
   */
  updateEntry: (entry: JournalEntry, startedFrom?: JournalEntry) => Promise<void>;
  updateEntryContent: (entryId: string, newContent: string, startedFrom?: string) => Promise<void>;
  /** Unsaved edits to published entries, by entry id. In memory only. */
  unsavedEdits: Map<string, UnsavedEdit>;
  /** Saves a reflection, or removes it when both values are null. */
  updateReflection: (entryId: string, question: string | null, answer: string | null) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  addCommentToEntry: (entryId: string, content: string) => Promise<void>;
  deleteCommentFromEntry: (entryId: string, commentId: string) => Promise<void>;
  getRandomEntries: (count: number) => JournalEntry[];
  isLoading: boolean;
  /** True when entries couldn't be loaded, so an empty list doesn't mean "no entries". */
  loadFailed: boolean;
  retryLoad: () => void;
}

const ENTRY_GONE = 'This entry was deleted somewhere else, so nothing was saved.';
const ENTRY_LOCKED = "This entry couldn't be unlocked. Please reload the page before changing it.";
const LOCKED_NOTICE = "<p><em>This entry couldn't be unlocked. It's still saved. Please reload the page to try again.</em></p>";

const JournalContext = createContext<JournalContextType | undefined>(undefined);

/**
 * Turns a row into an entry. One that can't be decrypted still appears in the
 * feed, with a notice in place of its text, so it neither hides the other
 * entries nor looks deleted.
 */
async function readEntryRow(row: Parameters<typeof mapDbRowToJournalEntry>[0], userId: string): Promise<JournalEntry> {
  const entry = mapDbRowToJournalEntry(row);
  try {
    const decrypted = await decryptJournalEntry(entry, userId);
    // If only the answer fails it's an old, never-encrypted one that happens
    // to look like ciphertext.
    const stored = entry.reflectionAnswer;
    const reflectionAnswer = stored && await decryptText(stored, userId).catch(() => stored);
    return { ...decrypted, reflectionAnswer };
  } catch {
    return {
      ...entry,
      content: LOCKED_NOTICE,
      comments: [],
      reflectionQuestion: undefined,
      reflectionAnswer: undefined,
      decryptionFailed: true,
    };
  }
}

/** The entry as it is on the server right now, with the version a save has to match. */
async function fetchFreshEntry(entryId: string, userId: string): Promise<{ entry: JournalEntry; version: string | null }> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('*')
    .eq('id', entryId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(ENTRY_GONE);

  const entry = await readEntryRow(data, userId);
  if (entry.decryptionFailed) throw new Error(ENTRY_LOCKED);
  return { entry, version: data.updated_at };
}

/** Whether the parts the entry editor shows are the same in both. */
const looksTheSame = (a: JournalEntry, b: JournalEntry) =>
  a.content === b.content && a.mood === b.mood && (a.track?.uri ?? null) === (b.track?.uri ?? null);

export const useJournal = () => {
  const context = useContext(JournalContext);
  if (!context) {
    throw new Error('useJournal must be used within a JournalProvider');
  }
  return context;
};

interface JournalProviderProps {
  children: React.ReactNode;
}

export const JournalProvider = ({ children }: JournalProviderProps) => {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [load, setLoad] = useState<{ userId?: string; status: 'done' | 'failed' }>({ status: 'done' });
  const [attempt, setAttempt] = useState(0);

  // Lets the write functions read current entries without being recreated on
  // every change.
  const entriesRef = useRef(entries);
  const applyToEntries = useCallback((change: (current: JournalEntry[]) => JournalEntry[]) => {
    entriesRef.current = change(entriesRef.current);
    setEntries(entriesRef.current);
  }, []);
  const replaceEntry = useCallback((entry: JournalEntry) => {
    applyToEntries((current) => current.map((e) => (e.id === entry.id ? entry : e)));
  }, [applyToEntries]);

  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  // When this tab last tried to write an entry's text. If the reply to a save
  // was lost, this is how the next save recognises its own earlier one.
  const ownWritesRef = useRef(new Set<number>());

  // Edits to published entries that haven't been saved yet, by entry id. Kept
  // here, in memory only, so they survive the editor leaving the screen.
  const unsavedEditsRef = useRef(new Map<string, UnsavedEdit>());
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsavedEditsRef.current.size > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  useEffect(() => {
    applyToEntries(() => []);
    setLoad({ status: 'done' });
    if (!userId) return;

    let cancelled = false;
    const loadEntries = async () => {
      try {
        const rows = await fetchAllRows((from, to) =>
          supabase
            .from('journal_entries')
            .select('*')
            .eq('user_id', userId)
            .eq('status', 'published')
            .order('timestamp_started', { ascending: false })
            .order('id')
            .range(from, to),
        );
        const loaded = await Promise.all(rows.map((row) => readEntryRow(row, userId)));
        if (cancelled) return;
        // Keep anything published or changed while this was loading.
        applyToEntries((current) => [
          ...current.filter((e) => !loaded.some((l) => l.id === e.id)),
          ...loaded.map((l) => current.find((e) => e.id === l.id) ?? l),
        ]);
        setLoad({ userId, status: 'done' });
      } catch (error: unknown) {
        if (cancelled) return;
        logger.error('JournalContext', 'failed to load journal entries:', error);
        setLoad({ userId, status: 'failed' });
      }
    };
    loadEntries();

    return () => { cancelled = true; };
  }, [userId, attempt, applyToEntries]);

  // Another user must never see these.
  useEffect(() => () => {
    unsavedEditsRef.current.clear();
    ownWritesRef.current.clear();
    clearReplyDrafts();
  }, [userId]);

  const isLoading = !!userId && load.userId !== userId;
  const loadFailed = !!userId && load.userId === userId && load.status === 'failed';
  const retryLoad = useCallback(() => setAttempt((n) => n + 1), []);

  const requireEntry = useCallback((entryId: string): JournalEntry => {
    const entry = entriesRef.current.find((e) => e.id === entryId);
    if (!entry) throw new Error('Entry not found');
    if (entry.decryptionFailed) throw new Error(ENTRY_LOCKED);
    return entry;
  }, []);

  const getRandomEntries = useCallback((count: number): JournalEntry[] => {
    const today = getLocalDate();
    const pastEntries = entries.filter(e => e.date !== today);
    if (pastEntries.length === 0) return [];
    // Fisher-Yates: sorting by a random comparator favours some entries.
    const shuffled = [...pastEntries];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, count);
  }, [entries]);

  const addEntry = useCallback(async (entry: JournalEntry) => {
    if (!userId || userIdRef.current !== userId) return;
    // Entry is already in DB (inserted by publishDraft) — just update local state.
    applyToEntries((current) => (current.some((e) => e.id === entry.id)
      ? current.map((e) => (e.id === entry.id ? entry : e))
      : [entry, ...current]));
  }, [userId, applyToEntries]);

  /**
   * Every change to an entry's text goes through here. It applies `change` to
   * the entry as it is on the server, then saves only if nobody else has saved
   * in between, so an old tab can't overwrite newer writing. `change` throws
   * EntryChangedError if what this tab started from is out of date; the newer
   * entry is then shown, and nothing is saved.
   */
  const saveEntry = useCallback(async (
    entryId: string,
    change: (fresh: JournalEntry, savedHere: boolean) => Partial<JournalEntry>,
  ) => {
    if (!userId) throw new Error('Authentication required');

    for (let attemptsLeft = 3; attemptsLeft > 0; attemptsLeft--) {
      const { entry: fresh, version } = await fetchFreshEntry(entryId, userId);
      const savedHere = fresh.updatedAt !== undefined && ownWritesRef.current.has(fresh.updatedAt);

      let changes: Partial<JournalEntry>;
      try {
        changes = change(fresh, savedHere);
      } catch (error) {
        if (error instanceof EntryChangedError) replaceEntry(fresh);
        throw error;
      }

      const next = { ...fresh, ...changes };
      const encrypted = await encryptJournalEntry(next, userId);
      const now = new Date();
      if (changes.content !== undefined) ownWritesRef.current.add(now.getTime());

      const update = supabase
        .from('journal_entries')
        .update({
          // A note or a checkbox leaves mood, song and weather alone.
          ...(changes.mood ? buildDbPayload(next, encrypted.content) : { entry_text: encrypted.content }),
          updated_at: now.toISOString(),
        })
        .eq('id', entryId)
        .eq('user_id', userId);
      const { data, error } = await (version === null
        ? update.is('updated_at', null)
        : update.eq('updated_at', version)
      ).select('id');
      if (error) throw error;

      if (data.length > 0) {
        replaceEntry({ ...next, updatedAt: now.getTime() });
        return;
      }
      // Someone saved between the read and the write. Look again.
    }
    throw new Error("Couldn't save because this entry keeps changing somewhere else. Please try again.");
  }, [userId, replaceEntry]);

  const updateEntry = useCallback(async (updatedEntry: JournalEntry, startedFrom?: JournalEntry) => {
    if (updatedEntry.decryptionFailed) throw new Error(ENTRY_LOCKED);
    const base = startedFrom ?? requireEntry(updatedEntry.id);

    try {
      await saveEntry(updatedEntry.id, (fresh, savedHere) => {
        if (!savedHere && !looksTheSame(fresh, base)) {
          throw new EntryChangedError(
            'This entry was changed somewhere else, so nothing was saved. Copy your text, then press Cancel to see the newer version.',
          );
        }
        const { content, mood, track, weather } = updatedEntry;
        return { content, mood, track, weather };
      });
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateEntry failed:', error);
      throw error;
    }
  }, [requireEntry, saveEntry]);

  const updateEntryContent = useCallback(async (entryId: string, content: string, startedFrom?: string) => {
    const base = startedFrom ?? requireEntry(entryId).content;

    try {
      await saveEntry(entryId, (fresh, savedHere) => {
        if (!savedHere && fresh.content !== base) {
          throw new EntryChangedError(
            'This entry was changed somewhere else. The newer version is now showing, so please make your change again.',
          );
        }
        return { content };
      });
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateEntryContent failed:', error);
      throw error;
    }
  }, [requireEntry, saveEntry]);

  const deleteEntry = useCallback(async (id: string) => {
    if (!userId) return;

    try {
      const { error } = await supabase.from('journal_entries').delete().eq('id', id);
      if (error) throw error;
      unsavedEditsRef.current.delete(id);
      applyToEntries((current) => current.filter((e) => e.id !== id));
    } catch (error: unknown) {
      logger.error('JournalContext', 'deleteEntry failed:', error);
      throw error;
    }
  }, [userId, applyToEntries]);

  const updateReflection = useCallback(async (
    entryId: string,
    question: string | null,
    answer: string | null,
  ) => {
    if (!userId) throw new Error('Authentication required');
    requireEntry(entryId);

    try {
      const now = new Date();
      const { data, error } = await supabase
        .from('journal_entries')
        .update({
          reflection_question: question,
          reflection_answer: answer && await encryptText(answer, userId),
          updated_at: now.toISOString(),
        })
        .eq('id', entryId)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, ENTRY_GONE);

      applyToEntries((current) => current.map((e) => (e.id === entryId
        ? {
            ...e,
            reflectionQuestion: question ?? undefined,
            reflectionAnswer: answer ?? undefined,
            updatedAt: now.getTime(),
          }
        : e)));
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateReflection failed:', error);
      throw error;
    }
  }, [requireEntry, userId, applyToEntries]);

  const addCommentToEntry = useCallback(async (entryId: string, content: string) => {
    requireEntry(entryId);
    const comment: JournalComment = { id: crypto.randomUUID(), content, createdAt: Date.now() };
    try {
      await saveEntry(entryId, (fresh) => ({ comments: [...(fresh.comments ?? []), comment] }));
    } catch (error: unknown) {
      logger.error('JournalContext', 'addCommentToEntry failed:', error);
      throw error;
    }
  }, [requireEntry, saveEntry]);

  const deleteCommentFromEntry = useCallback(async (entryId: string, commentId: string) => {
    requireEntry(entryId);
    try {
      await saveEntry(entryId, (fresh) => ({ comments: (fresh.comments ?? []).filter((c) => c.id !== commentId) }));
    } catch (error: unknown) {
      logger.error('JournalContext', 'deleteCommentFromEntry failed:', error);
      throw error;
    }
  }, [requireEntry, saveEntry]);

  // Content and comments share one encrypted column, so each of these reads the
  // row and writes it back. Running them one at a time stops two quick changes
  // (a checkbox, then a note) from overwriting each other.
  const enqueue = useSerialQueue();
  const writes = useMemo(() => {
    const queued = <A extends unknown[]>(write: (...args: A) => Promise<void>) =>
      (...args: A) => enqueue(() => write(...args));
    return {
      updateEntry: queued(updateEntry),
      updateEntryContent: queued(updateEntryContent),
      addCommentToEntry: queued(addCommentToEntry),
      deleteCommentFromEntry: queued(deleteCommentFromEntry),
    };
  }, [enqueue, updateEntry, updateEntryContent, addCommentToEntry, deleteCommentFromEntry]);

  const value = useMemo<JournalContextType>(() => ({
    ...writes,
    unsavedEdits: unsavedEditsRef.current,
    entries,
    addEntry,
    updateReflection,
    deleteEntry,
    getRandomEntries,
    isLoading,
    loadFailed,
    retryLoad,
  }), [
    writes,
    entries,
    addEntry,
    updateReflection,
    deleteEntry,
    getRandomEntries,
    isLoading,
    loadFailed,
    retryLoad,
  ]);

  return (
    <JournalContext.Provider value={value}>
      {children}
    </JournalContext.Provider>
  );
};
