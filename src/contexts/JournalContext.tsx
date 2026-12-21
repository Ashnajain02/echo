import React, { createContext, useContext, useEffect, useMemo, useState, useRef, useCallback } from 'react';
import type { JournalEntry, JournalComment } from '@/types';
import { useAuth } from './AuthContext';
import { useSerialQueue } from '@/hooks/useSerialQueue';
import { supabase } from '@/integrations/supabase/client';

import { encryptJournalEntry, encryptText, decryptJournalEntry, decryptText } from '@/utils/encryption';
import { mapDbRowToJournalEntry, buildDbPayload } from '@/utils/journalEntryMapper';
import { assertRowUpdated, fetchAllRows } from '@/utils/supabaseRows';
import { getLocalDate } from '@/utils/dateUtils';
import { logger } from '@/lib/logger';

interface JournalContextType {
  entries: JournalEntry[];
  addEntry: (entry: JournalEntry) => Promise<void>;
  updateEntry: (entry: JournalEntry) => Promise<void>;
  updateEntryContent: (entryId: string, newContent: string) => Promise<void>;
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
 * `journal_entries.entry_text` holds content AND comments folded into one
 * encrypted JSON blob (see encryptJournalEntry/decryptJournalEntry) — there
 * is no way to update one without rewriting the whole column. Every write
 * below therefore re-fetches the row fresh and applies its change on top of
 * *that*, instead of trusting whatever this tab last loaded into local
 * state — otherwise an entry edited in one tab (or session) and commented
 * on in another silently loses whichever write lands second, with no
 * warning and no merge. This narrows the window to the gap between this
 * fetch and the write below (an unavoidable read-then-write gap without
 * server-side optimistic-concurrency checks or, better, giving comments
 * their own table+rows so they can't collide with content at all — see the
 * audit notes) rather than the entire lifetime of a tab.
 */
async function fetchFreshEntryBlob(
  entryId: string,
  userId: string,
): Promise<{ content: string; comments: JournalComment[] }> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('entry_text')
    .eq('id', entryId)
    .single();
  if (error) throw error;

  const decrypted = await decryptJournalEntry(
    { content: data.entry_text, comments: [] as JournalComment[] },
    userId,
  );
  return { content: decrypted.content, comments: decrypted.comments ?? [] };
}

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
  entriesRef.current = entries;

  useEffect(() => {
    setEntries([]);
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
        setEntries(loaded);
        setLoad({ userId, status: 'done' });
      } catch (error: unknown) {
        if (cancelled) return;
        logger.error('JournalContext', 'failed to load journal entries:', error);
        setLoad({ userId, status: 'failed' });
      }
    };
    loadEntries();

    return () => { cancelled = true; };
  }, [userId, attempt]);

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
    if (!userId) return;
    // Entry is already in DB (inserted by publishDraft) — just update local state.
    setEntries(prev => {
      const exists = prev.some(e => e.id === entry.id);
      return exists
        ? prev.map(e => e.id === entry.id ? entry : e)
        : [entry, ...prev];
    });
  }, [userId]);

  const updateEntry = useCallback(async (updatedEntry: JournalEntry) => {
    if (!userId) throw new Error('Authentication required');
    if (updatedEntry.decryptionFailed) throw new Error(ENTRY_LOCKED);

    try {
      const now = new Date();
      // Mood/track/weather genuinely come from this editing
      // session — that's what's being saved. Comments don't: this view
      // doesn't show or edit them (see JournalEditorInline), so carry
      // forward whatever is *actually* on the row right now rather than
      // whatever this session's `updatedEntry.comments` happens to hold
      // (typically whatever was loaded when editing started) — otherwise
      // saving an edit here can silently erase a note added elsewhere in
      // the meantime.
      const fresh = await fetchFreshEntryBlob(updatedEntry.id, userId);
      const encryptedEntry = await encryptJournalEntry(
        { ...updatedEntry, comments: fresh.comments },
        userId,
      );
      const payload = buildDbPayload(updatedEntry, encryptedEntry.content);

      const { data, error } = await supabase
        .from('journal_entries')
        .update({ ...payload, updated_at: now.toISOString() })
        .eq('id', updatedEntry.id)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, ENTRY_GONE);

      setEntries(prev => prev.map(e => e.id === updatedEntry.id
        ? {
            ...updatedEntry,
            comments: fresh.comments,
            reflectionQuestion: e.reflectionQuestion,
            reflectionAnswer: e.reflectionAnswer,
            updatedAt: now.getTime(),
          }
        : e));
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateEntry failed:', error);
      throw error;
    }
  }, [userId]);

  const updateEntryContent = useCallback(async (entryId: string, newContent: string) => {
    if (!userId) throw new Error('Authentication required');
    requireEntry(entryId);

    try {
      const now = new Date();
      // Comments live in the same blob as content (see fetchFreshEntryBlob)
      // — carry forward whatever is actually on the row right now, not this
      // tab's possibly-stale local copy, so a note added elsewhere isn't
      // silently wiped out by this content autosave.
      const fresh = await fetchFreshEntryBlob(entryId, userId);
      const encryptedEntry = await encryptJournalEntry(
        { content: newContent, comments: fresh.comments },
        userId,
      );

      const { data, error } = await supabase
        .from('journal_entries')
        .update({
          entry_text: encryptedEntry.content,
          updated_at: now.toISOString(),
        })
        .eq('id', entryId)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, ENTRY_GONE);

      setEntries(prev => prev.map(e =>
        e.id === entryId
          ? { ...e, content: newContent, comments: fresh.comments, updatedAt: now.getTime() }
          : e,
      ));
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateEntryContent failed:', error);
      throw error;
    }
  }, [requireEntry, userId]);

  const deleteEntry = useCallback(async (id: string) => {
    if (!userId) return;

    try {
      const { error } = await supabase.from('journal_entries').delete().eq('id', id);
      if (error) throw error;
      setEntries(prev => prev.filter(e => e.id !== id));
    } catch (error: unknown) {
      logger.error('JournalContext', 'deleteEntry failed:', error);
      throw error;
    }
  }, [userId]);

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

      setEntries(prev => prev.map(e =>
        e.id === entryId
          ? {
              ...e,
              reflectionQuestion: question ?? undefined,
              reflectionAnswer: answer ?? undefined,
              updatedAt: now.getTime(),
            }
          : e,
      ));
    } catch (error: unknown) {
      logger.error('JournalContext', 'updateReflection failed:', error);
      throw error;
    }
  }, [requireEntry, userId]);

  const addCommentToEntry = useCallback(async (entryId: string, content: string) => {
    if (!userId) throw new Error('Authentication required');
    requireEntry(entryId);

    try {
      const now = new Date();
      const newComment: JournalComment = {
        // crypto.randomUUID(), not `comment-${Date.now()}`: two comments
        // added within the same millisecond (a double-submit, or just fast
        // clicking) previously collided on id, which the fetch-fresh merge
        // below can't protect against on its own since it's a client-side
        // key collision, not a server race.
        id: crypto.randomUUID(),
        content,
        createdAt: now.getTime(),
      };

      // See fetchFreshEntryBlob: append onto the row as it actually is
      // right now, not this tab's local snapshot.
      const fresh = await fetchFreshEntryBlob(entryId, userId);
      const nextComments = [...fresh.comments, newComment];
      const encryptedEntry = await encryptJournalEntry({ content: fresh.content, comments: nextComments }, userId);

      const { data, error } = await supabase
        .from('journal_entries')
        .update({
          entry_text: encryptedEntry.content,
          updated_at: now.toISOString(),
        })
        .eq('id', entryId)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, ENTRY_GONE);

      setEntries(prev => prev.map(e =>
        e.id === entryId
          ? { ...e, content: fresh.content, comments: nextComments, updatedAt: now.getTime() }
          : e,
      ));
    } catch (error: unknown) {
      logger.error('JournalContext', 'addCommentToEntry failed:', error);
      throw error;
    }
  }, [requireEntry, userId]);

  const deleteCommentFromEntry = useCallback(async (entryId: string, commentId: string) => {
    if (!userId) throw new Error('Authentication required');
    requireEntry(entryId);

    try {
      // See fetchFreshEntryBlob: delete from the row as it actually is
      // right now, not this tab's local snapshot.
      const fresh = await fetchFreshEntryBlob(entryId, userId);
      const nextComments = fresh.comments.filter(c => c.id !== commentId);
      const encryptedEntry = await encryptJournalEntry({ content: fresh.content, comments: nextComments }, userId);

      const now = new Date();
      const { data, error } = await supabase
        .from('journal_entries')
        .update({
          entry_text: encryptedEntry.content,
          updated_at: now.toISOString(),
        })
        .eq('id', entryId)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, ENTRY_GONE);

      setEntries(prev => prev.map(e =>
        e.id === entryId
          ? { ...e, content: fresh.content, comments: nextComments, updatedAt: now.getTime() }
          : e,
      ));
    } catch (error: unknown) {
      logger.error('JournalContext', 'deleteCommentFromEntry failed:', error);
      throw error;
    }
  }, [requireEntry, userId]);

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
