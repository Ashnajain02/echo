import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { JournalEntry } from '@/types';

import { useAuth } from '@/contexts/AuthContext';
import { useSerialQueue } from '@/hooks/useSerialQueue';
import { supabase } from '@/integrations/supabase/client';
import { encryptJournalEntry, decryptJournalEntry } from '@/utils/encryption';
import { mapDbRowToJournalEntry, buildDbPayload, hasMeaningfulContent, hasBodyContent } from '@/utils/journalEntryMapper';
import { fetchAllRows } from '@/utils/supabaseRows';
import { removeUnusedImages } from '@/utils/journalImages';
import { getLocalDate, getUtcTimestamp, getUserTimezone } from '@/utils/dateUtils';
import { onBeforeSignOut } from '@/lib/beforeSignOut';
import { EntryChangedError } from '@/lib/errors';
import { logger } from '@/lib/logger';

interface DraftsContextType {
  drafts: JournalEntry[];
  /** Saves now, replacing any pending auto-save. Null if there's nothing to save. Throws on failure. */
  saveDraft: (entry: JournalEntry) => Promise<string | null>;
  /** Throws if the draft couldn't be deleted. */
  deleteDraft: (draft: Pick<JournalEntry, 'id' | 'timestamp'>) => Promise<void>;
  /** Throws if the entry couldn't be published. */
  publishDraft: (entry: JournalEntry, addToContext: (entry: JournalEntry) => Promise<void>) => Promise<JournalEntry | null>;
  createNewDraft: () => JournalEntry;
  autoSaveDraft: (entry: JournalEntry) => void;
  lastAutoSave: Date | null;
  /** Why the last auto-save didn't work, to show the user. */
  autoSaveError: string | null;
  /**
   * The newest version of a draft, for opening it. Null if it was published or
   * deleted somewhere else. Throws if the server can't be reached.
   */
  refreshDraft: (draft: JournalEntry) => Promise<JournalEntry | null>;
  /** Forgets the last auto-save's status, for when an editor opens. */
  resetAutoSaveStatus: () => void;
}

const AUTO_SAVE_DELAY_MS = 1000;
const FIRST_RETRY_DELAY_MS = 5000;
const MAX_RETRY_DELAY_MS = 60_000;

const COPY_TEXT = 'Copy your text before closing.';
const DRAFT_GONE = `This draft was deleted somewhere else. ${COPY_TEXT}`;
const DRAFT_PUBLISHED = `This draft was already published somewhere else. ${COPY_TEXT}`;
const DRAFT_CHANGED = `This draft was changed somewhere else, so it can't be saved here. ${COPY_TEXT}`;

const isTempId = (id: string) => id.startsWith('draft-');

const DraftsContext = createContext<DraftsContextType | undefined>(undefined);

export function useDrafts(): DraftsContextType {
  const context = useContext(DraftsContext);
  if (!context) {
    throw new Error('useDrafts must be used within a DraftsProvider');
  }
  return context;
}

export function DraftsProvider({ children }: { children: React.ReactNode }) {
  const { authState } = useAuth();
  // The id, not the user object: auth hands out a new object each time the tab
  // regains focus, which would otherwise reload every draft.
  const userId = authState.user?.id;

  const [drafts, setDrafts] = useState<JournalEntry[]>([]);
  const [lastAutoSave, setLastAutoSave] = useState<Date | null>(null);
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const autoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Text not saved yet, by draft. It stays here until a save works.
  const pendingRef = useRef(new Map<string, JournalEntry>());
  const retryDelayRef = useRef(FIRST_RETRY_DELAY_MS);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  // Saves, publishes and deletes run strictly one after another. A save checks
  // for an existing row and then inserts, so two running together could both
  // insert; a save landing after a delete or publish would undo it.
  const enqueue = useSerialQueue();
  // Temp id -> real database id, for new entries that have been saved.
  const savedIdsRef = useRef(new Map<string, string>());
  // Drafts that were published or deleted here. Late saves to them are dropped.
  const closedIdsRef = useRef(new Set<string>());

  // Each row's `updated_at` when this tab last read or wrote it. A save only goes
  // through if it still matches, so an old tab can't overwrite newer writing.
  const versionsRef = useRef(new Map<string, string | null>());
  // When this tab tried to save. If the reply to a save was lost, this is how the
  // next one recognises its own earlier write.
  const ownWritesRef = useRef(new Set<number>());

  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  const cancelAutoSave = useCallback(() => {
    if (autoSaveTimeoutRef.current) clearTimeout(autoSaveTimeoutRef.current);
    autoSaveTimeoutRef.current = null;
  }, []);

  /** One key per draft, whether it's known by its temporary or its real id. */
  const keyOf = (id: string) => savedIdsRef.current.get(id) ?? id;

  const forgetPending = useCallback((id: string) => {
    pendingRef.current.delete(id);
    pendingRef.current.delete(keyOf(id));
    if (pendingRef.current.size === 0) cancelAutoSave();
  }, [cancelAutoSave]);

  /** Keeps text that failed to save, to try again later, unless something newer is waiting. */
  const retryLater = useCallback((entry: JournalEntry) => {
    const isWaiting = [entry.id, keyOf(entry.id)].some((id) => pendingRef.current.has(id));
    if (!isWaiting && !closedIdsRef.current.has(entry.id)) pendingRef.current.set(keyOf(entry.id), entry);
    if (pendingRef.current.size === 0 || autoSaveTimeoutRef.current) return;
    autoSaveTimeoutRef.current = setTimeout(() => flushRef.current(), retryDelayRef.current);
    retryDelayRef.current = Math.min(retryDelayRef.current * 2, MAX_RETRY_DELAY_MS);
  }, []);

  // ── Load drafts from DB ──

  useEffect(() => {
    savedIdsRef.current.clear();
    closedIdsRef.current.clear();
    versionsRef.current.clear();
    ownWritesRef.current.clear();
    pendingRef.current.clear();
    cancelAutoSave();
    setDrafts([]);
    setLastAutoSave(null);
    setAutoSaveError(null);
    if (!userId) return;

    let cancelled = false;
    const loadDrafts = async () => {
      try {
        const rows = await fetchAllRows((from, to) =>
          supabase
            .from('journal_entries')
            .select('*')
            .eq('user_id', userId)
            .eq('status', 'draft')
            .order('updated_at', { ascending: false, nullsFirst: false })
            .order('id')
            .range(from, to),
        );

        const results = await Promise.allSettled(
          rows.map((row) => decryptJournalEntry(mapDbRowToJournalEntry(row), userId)),
        );
        if (cancelled) return;

        // A draft saved while this was loading already has a newer version.
        rows.forEach((row) => {
          if (!versionsRef.current.has(row.id)) versionsRef.current.set(row.id, row.updated_at);
        });
        const loaded = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
        // Keep anything saved while this was loading.
        setDrafts((prev) => [...prev, ...loaded.filter((d) => !prev.some((p) => p.id === d.id) && !closedIdsRef.current.has(d.id))]);

        // An unreadable draft is left out of the list: opening it would
        // auto-save the wrong text over the real one.
        if (loaded.length < rows.length) {
          toast.error("Some drafts couldn't be opened. They're still saved. Reload the page to try again.");
        }
      } catch (error: unknown) {
        if (cancelled) return;
        logger.error('DraftsContext', 'failed to load drafts:', error);
        toast.error("Couldn't load your drafts. Reload the page to try again.");
      }
    };
    loadDrafts();

    return () => { cancelled = true; };
  }, [userId, cancelAutoSave]);

  // ── Create new draft (in-memory only, no DB hit) ──

  const createNewDraft = useCallback((): JournalEntry => {
    return {
      id: `draft-${crypto.randomUUID()}`,
      content: '',
      date: getLocalDate(),
      timestamp: getUtcTimestamp(),
      timezone: getUserTimezone(),
      mood: 'neutral',
      createdAt: Date.now(),
    };
  }, []);

  /** The database id of a draft, or null if it was never saved. */
  const findSavedId = useCallback(async (draft: Pick<JournalEntry, 'id' | 'timestamp'>): Promise<string | null> => {
    if (!isTempId(draft.id)) return draft.id;
    const known = savedIdsRef.current.get(draft.id);
    if (known) return known;

    // An earlier insert may have worked even though its response was lost.
    // The start time identifies the draft (there's a unique index on it).
    const { data, error } = await supabase
      .from('journal_entries')
      .select('id, updated_at')
      .eq('user_id', userId!)
      .eq('timestamp_started', draft.timestamp)
      .eq('status', 'draft')
      .maybeSingle();
    if (error) throw error;
    if (data) {
      savedIdsRef.current.set(draft.id, data.id);
      versionsRef.current.set(data.id, data.updated_at);
    }
    return data?.id ?? null;
  }, [userId]);

  /**
   * Updates a draft's row, unless it changed since this tab last saw it. Throws
   * EntryChangedError in that case. Only ever called from the queue.
   */
  const updateDraftRow = useCallback(async (
    id: string,
    values: ReturnType<typeof buildDbPayload> & { status?: 'published' },
  ) => {
    let status = 'draft';
    for (let attemptsLeft = 3; attemptsLeft > 0; attemptsLeft--) {
      const now = new Date();
      ownWritesRef.current.add(now.getTime());
      const version = versionsRef.current.get(id) ?? null;

      const update = supabase
        .from('journal_entries')
        .update({ ...values, updated_at: now.toISOString() })
        .eq('id', id)
        .eq('user_id', userId!)
        .eq('status', status);
      const { data, error } = await (version === null
        ? update.is('updated_at', null)
        : update.eq('updated_at', version)
      ).select('id, updated_at');
      if (error) throw error;
      if (data.length > 0) {
        versionsRef.current.set(id, data[0].updated_at);
        return;
      }

      const { data: row, error: readError } = await supabase
        .from('journal_entries')
        .select('status, updated_at')
        .eq('id', id)
        .eq('user_id', userId!)
        .maybeSingle();
      if (readError) throw readError;
      if (!row) throw new EntryChangedError(DRAFT_GONE);

      const savedHere = row.updated_at !== null && ownWritesRef.current.has(Date.parse(row.updated_at));
      // Publishing again is fine if the first try worked and its reply was lost.
      if (row.status !== 'draft' && !(savedHere && values.status)) throw new EntryChangedError(DRAFT_PUBLISHED);
      if (!savedHere) throw new EntryChangedError(DRAFT_CHANGED);
      status = row.status;
      versionsRef.current.set(id, row.updated_at);
    }
    throw new EntryChangedError(DRAFT_CHANGED);
  }, [userId]);

  // ── Save draft to DB (insert or update). Only ever called from the queue. ──

  const writeDraft = useCallback(async (entry: JournalEntry): Promise<string | null> => {
    if (!userId || closedIdsRef.current.has(entry.id)) return null;
    // Nothing to save yet. A draft that was saved and then cleared does get saved.
    if (!hasMeaningfulContent(entry) && isTempId(keyOf(entry.id))) return null;

    const encrypted = await encryptJournalEntry(entry, userId);
    const payload = buildDbPayload(entry, encrypted.content);

    let savedId = await findSavedId(entry);
    if (savedId) {
      await updateDraftRow(savedId, payload);
    } else {
      const now = new Date();
      ownWritesRef.current.add(now.getTime());
      const { data, error } = await supabase
        .from('journal_entries')
        .insert({
          user_id: userId,
          ...payload,
          status: 'draft',
          timestamp_started: entry.timestamp,
          timezone: entry.timezone || getUserTimezone(),
          updated_at: now.toISOString(),
        })
        .select('id, updated_at')
        .single();
      if (error) throw error;
      savedId = data.id;
      savedIdsRef.current.set(entry.id, savedId);
      versionsRef.current.set(savedId, data.updated_at);
    }

    if (userIdRef.current !== userId) return savedId;
    const saved: JournalEntry = { ...entry, id: savedId, updatedAt: Date.now() };
    setDrafts(prev => [saved, ...prev.filter(d => d.id !== savedId)]);
    setLastAutoSave(new Date());
    setAutoSaveError(null);
    return savedId;
  }, [userId, findSavedId, updateDraftRow]);

  const saveDraft = useCallback((entry: JournalEntry): Promise<string | null> => {
    forgetPending(entry.id);
    return enqueue(async () => {
      try {
        return await writeDraft(entry);
      } catch (error) {
        if (!(error instanceof EntryChangedError) && userIdRef.current === userId) retryLater(entry);
        throw error;
      }
    });
  }, [userId, forgetPending, enqueue, writeDraft, retryLater]);

  // ── Auto-save (debounced 1s) ──

  const flushAutoSave = useCallback(async () => {
    cancelAutoSave();
    const batch = [...pendingRef.current];
    let hasFailed = false;

    for (const [key, entry] of batch) {
      // Skip it if something newer was typed or it was saved another way.
      if (pendingRef.current.get(key) !== entry) continue;
      pendingRef.current.delete(key);
      try {
        await enqueue(() => writeDraft(entry));
      } catch (error: unknown) {
        logger.error('DraftsContext', 'failed to auto-save draft:', error);
        if (userIdRef.current !== userId) return;
        if (error instanceof EntryChangedError) {
          setAutoSaveError(error.message);
          continue;
        }
        retryLater(entry);
        hasFailed = true;
        setAutoSaveError("Not saved. Check your connection. We'll keep trying.");
      }
    }

    if (!hasFailed) retryDelayRef.current = FIRST_RETRY_DELAY_MS;
  }, [userId, cancelAutoSave, enqueue, writeDraft, retryLater]);
  flushRef.current = flushAutoSave;

  const autoSaveDraft = useCallback((entry: JournalEntry) => {
    if (closedIdsRef.current.has(entry.id)) return;
    pendingRef.current.delete(entry.id); // From before it had a real id.
    pendingRef.current.set(keyOf(entry.id), entry);
    cancelAutoSave();
    autoSaveTimeoutRef.current = setTimeout(() => flushRef.current(), AUTO_SAVE_DELAY_MS);
  }, [cancelAutoSave]);

  // Save right away when the tab is hidden or closed, rather than losing
  // whatever was typed in the last second.
  useEffect(() => {
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') flushAutoSave();
    };
    document.addEventListener('visibilitychange', handleHidden);
    // Only stops the page closing if there's text that still isn't saved.
    const warn = (event: BeforeUnloadEvent) => {
      if (pendingRef.current.size === 0) return;
      flushAutoSave();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', flushAutoSave);
    window.addEventListener('online', flushAutoSave);
    const unregister = onBeforeSignOut(flushAutoSave);
    return () => {
      unregister();
      document.removeEventListener('visibilitychange', handleHidden);
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', flushAutoSave);
      window.removeEventListener('online', flushAutoSave);
    };
  }, [flushAutoSave]);

  useEffect(() => cancelAutoSave, [cancelAutoSave]);

  const resetAutoSaveStatus = useCallback(() => {
    setLastAutoSave(null);
    setAutoSaveError(null);
  }, []);

  // ── Open draft ──

  const refreshDraft = useCallback(async (draft: JournalEntry): Promise<JournalEntry | null> => {
    await flushAutoSave();
    // Still not saved, so what this tab has is the newest there is.
    const unsaved = pendingRef.current.get(draft.id);
    if (unsaved) return { ...unsaved, id: draft.id };

    return enqueue(async () => {
      const { data, error } = await supabase
        .from('journal_entries')
        .select('*')
        .eq('id', draft.id)
        .eq('user_id', userId!)
        .eq('status', 'draft')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
        return null;
      }
      const fresh = await decryptJournalEntry(mapDbRowToJournalEntry(data), userId!);
      versionsRef.current.set(draft.id, data.updated_at);
      setDrafts((prev) => prev.map((d) => (d.id === draft.id ? fresh : d)));
      return fresh;
    });
  }, [userId, enqueue, flushAutoSave]);

  // ── Delete draft ──

  const deleteDraft = useCallback((draft: Pick<JournalEntry, 'id' | 'timestamp'>): Promise<void> => {
    forgetPending(draft.id);
    return enqueue(async () => {
      if (!userId) return;
      const savedId = await findSavedId(draft);

      if (savedId) {
        const { error } = await supabase
          .from('journal_entries')
          .delete()
          .eq('id', savedId)
          .eq('user_id', userId)
          .eq('status', 'draft');
        if (error) throw error;
        closedIdsRef.current.add(savedId);
      }
      closedIdsRef.current.add(draft.id);
      const deleted = draftsRef.current.find((d) => d.id === savedId);
      setDrafts(prev => prev.filter(d => d.id !== savedId));
      if (deleted) void removeUnusedImages(deleted, userId);
    });
  }, [userId, forgetPending, enqueue, findSavedId]);

  // ── Publish draft ──
  // Make sure the row exists, then write the final text and the published
  // status together. Safe to repeat: a retry finds the same row.

  const publishDraft = useCallback((
    entry: JournalEntry,
    addToContext: (entry: JournalEntry) => Promise<void>,
  ): Promise<JournalEntry | null> => {
    forgetPending(entry.id);
    return enqueue(async () => {
      if (!userId || !hasBodyContent(entry.content)) return null;

      const savedId = (await findSavedId(entry)) ?? (await writeDraft(entry));
      if (!savedId) throw new Error("Couldn't publish your entry. Please try again.");

      const encrypted = await encryptJournalEntry(entry, userId);
      await updateDraftRow(savedId, { ...buildDbPayload(entry, encrypted.content), status: 'published' });

      closedIdsRef.current.add(entry.id).add(savedId);
      const published: JournalEntry = { ...entry, id: savedId };
      await addToContext(published);
      setDrafts(prev => prev.filter(d => d.id !== savedId));
      return published;
    });
  }, [userId, forgetPending, enqueue, findSavedId, writeDraft, updateDraftRow]);

  const value = useMemo<DraftsContextType>(() => ({
    drafts,
    saveDraft,
    deleteDraft,
    publishDraft,
    createNewDraft,
    autoSaveDraft,
    lastAutoSave,
    autoSaveError,
    refreshDraft,
    resetAutoSaveStatus,
  }), [drafts, saveDraft, deleteDraft, publishDraft, createNewDraft, autoSaveDraft, lastAutoSave, autoSaveError, refreshDraft, resetAutoSaveStatus]);

  return (
    <DraftsContext.Provider value={value}>
      {children}
    </DraftsContext.Provider>
  );
}
