import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { JournalEntry } from '@/types';

import { useAuth } from '@/contexts/AuthContext';
import { useJournal } from '@/contexts/JournalContext';
import { useSerialQueue } from '@/hooks/useSerialQueue';
import { supabase } from '@/integrations/supabase/client';
import { encryptJournalEntry, decryptJournalEntry } from '@/utils/encryption';
import { mapDbRowToJournalEntry, buildDbPayload, hasMeaningfulContent, hasBodyContent } from '@/utils/journalEntryMapper';
import { assertRowUpdated, fetchAllRows } from '@/utils/supabaseRows';
import { removeUnusedImages } from '@/utils/journalImages';
import { getLocalDate, getUtcTimestamp, getUserTimezone } from '@/utils/dateUtils';
import { onBeforeSignOut } from '@/lib/beforeSignOut';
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
  autoSaveFailed: boolean;
  /** Forgets the last auto-save's status, for when an editor opens. */
  resetAutoSaveStatus: () => void;
}

const AUTO_SAVE_DELAY_MS = 1000;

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
  const { entries } = useJournal();

  const [drafts, setDrafts] = useState<JournalEntry[]>([]);
  const [lastAutoSave, setLastAutoSave] = useState<Date | null>(null);
  const [autoSaveFailed, setAutoSaveFailed] = useState(false);

  const autoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAutoSaveRef = useRef<JournalEntry | null>(null);
  // Saves, publishes and deletes run strictly one after another. A save checks
  // for an existing row and then inserts, so two running together could both
  // insert; a save landing after a delete or publish would undo it.
  const enqueue = useSerialQueue();
  // Temp id -> real database id, for new entries that have been saved.
  const savedIdsRef = useRef(new Map<string, string>());
  // Drafts that were published or deleted here. Late saves to them are dropped.
  const closedIdsRef = useRef(new Set<string>());

  const contentsRef = useRef<JournalEntry[]>([]);
  contentsRef.current = [...entries, ...drafts];

  const cancelAutoSave = useCallback(() => {
    if (autoSaveTimeoutRef.current) clearTimeout(autoSaveTimeoutRef.current);
    autoSaveTimeoutRef.current = null;
    pendingAutoSaveRef.current = null;
  }, []);

  // ── Load drafts from DB ──

  useEffect(() => {
    savedIdsRef.current.clear();
    closedIdsRef.current.clear();
    cancelAutoSave();
    setDrafts([]);
    setLastAutoSave(null);
    setAutoSaveFailed(false);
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
      .select('id')
      .eq('user_id', userId!)
      .eq('timestamp_started', draft.timestamp)
      .eq('status', 'draft')
      .maybeSingle();
    if (error) throw error;
    if (data) savedIdsRef.current.set(draft.id, data.id);
    return data?.id ?? null;
  }, [userId]);

  // ── Save draft to DB (insert or update). Only ever called from the queue. ──

  const writeDraft = useCallback(async (entry: JournalEntry): Promise<string | null> => {
    if (!userId || !hasMeaningfulContent(entry)) return null;
    if (closedIdsRef.current.has(entry.id)) return null;

    const encrypted = await encryptJournalEntry(entry, userId);
    const payload = buildDbPayload(entry, encrypted.content);
    const updatedAt = new Date().toISOString();

    let savedId = await findSavedId(entry);
    if (savedId) {
      const { data, error } = await supabase
        .from('journal_entries')
        .update({ ...payload, updated_at: updatedAt })
        .eq('id', savedId)
        .eq('user_id', userId)
        .eq('status', 'draft')
        .select('id');
      if (error) throw error;
      assertRowUpdated(data, 'This draft was published or deleted somewhere else. Copy your text before closing.');
    } else {
      const { data, error } = await supabase
        .from('journal_entries')
        .insert({
          user_id: userId,
          ...payload,
          status: 'draft',
          timestamp_started: entry.timestamp,
          timezone: entry.timezone || getUserTimezone(),
          updated_at: updatedAt,
        })
        .select('id')
        .single();
      if (error) throw error;
      savedId = data.id;
      savedIdsRef.current.set(entry.id, savedId);
    }

    const saved: JournalEntry = { ...entry, id: savedId, updatedAt: Date.now() };
    setDrafts(prev => [saved, ...prev.filter(d => d.id !== savedId)]);
    setLastAutoSave(new Date());
    setAutoSaveFailed(false);
    return savedId;
  }, [userId, findSavedId]);

  const saveDraft = useCallback((entry: JournalEntry): Promise<string | null> => {
    cancelAutoSave();
    return enqueue(() => writeDraft(entry));
  }, [cancelAutoSave, enqueue, writeDraft]);

  // ── Auto-save (debounced 1s) ──

  const flushAutoSave = useCallback(async () => {
    const entry = pendingAutoSaveRef.current;
    if (!entry) return;
    try {
      await saveDraft(entry);
    } catch (error: unknown) {
      logger.error('DraftsContext', 'failed to auto-save draft:', error);
      setAutoSaveFailed(true);
    }
  }, [saveDraft]);

  const autoSaveDraft = useCallback((entry: JournalEntry) => {
    cancelAutoSave();
    if (closedIdsRef.current.has(entry.id) || !hasMeaningfulContent(entry)) return;
    pendingAutoSaveRef.current = entry;
    autoSaveTimeoutRef.current = setTimeout(flushAutoSave, AUTO_SAVE_DELAY_MS);
  }, [cancelAutoSave, flushAutoSave]);

  // Save right away when the tab is hidden or closed, rather than losing
  // whatever was typed in the last second.
  useEffect(() => {
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') flushAutoSave();
    };
    document.addEventListener('visibilitychange', handleHidden);
    window.addEventListener('pagehide', flushAutoSave);
    const unregister = onBeforeSignOut(flushAutoSave);
    return () => {
      unregister();
      document.removeEventListener('visibilitychange', handleHidden);
      window.removeEventListener('pagehide', flushAutoSave);
    };
  }, [flushAutoSave]);

  useEffect(() => cancelAutoSave, [cancelAutoSave]);

  const resetAutoSaveStatus = useCallback(() => {
    setLastAutoSave(null);
    setAutoSaveFailed(false);
  }, []);

  // ── Delete draft ──

  const deleteDraft = useCallback((draft: Pick<JournalEntry, 'id' | 'timestamp'>): Promise<void> => {
    cancelAutoSave();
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
      setDrafts(prev => prev.filter(d => d.id !== savedId));

      const deleted = contentsRef.current.find((d) => d.id === savedId);
      if (deleted) void removeUnusedImages(deleted, contentsRef.current, userId);
    });
  }, [userId, cancelAutoSave, enqueue, findSavedId]);

  // ── Publish draft ──
  // Make sure the row exists, then write the final text and the published
  // status together. Safe to repeat: a retry finds the same row.

  const publishDraft = useCallback((
    entry: JournalEntry,
    addToContext: (entry: JournalEntry) => Promise<void>,
  ): Promise<JournalEntry | null> => {
    cancelAutoSave();
    return enqueue(async () => {
      if (!userId || !hasBodyContent(entry.content)) return null;

      const savedId = (await findSavedId(entry)) ?? (await writeDraft(entry));
      if (!savedId) throw new Error("Couldn't publish your entry. Please try again.");

      const encrypted = await encryptJournalEntry(entry, userId);
      const { data, error } = await supabase
        .from('journal_entries')
        .update({
          ...buildDbPayload(entry, encrypted.content),
          status: 'published',
          updated_at: new Date().toISOString(),
        })
        .eq('id', savedId)
        .eq('user_id', userId)
        .select('id');
      if (error) throw error;
      assertRowUpdated(data, 'This draft was deleted somewhere else. Copy your text before closing.');

      closedIdsRef.current.add(entry.id).add(savedId);
      const published: JournalEntry = { ...entry, id: savedId };
      await addToContext(published);
      setDrafts(prev => prev.filter(d => d.id !== savedId));
      return published;
    });
  }, [userId, cancelAutoSave, enqueue, findSavedId, writeDraft]);

  const value = useMemo<DraftsContextType>(() => ({
    drafts,
    saveDraft,
    deleteDraft,
    publishDraft,
    createNewDraft,
    autoSaveDraft,
    lastAutoSave,
    autoSaveFailed,
    resetAutoSaveStatus,
  }), [drafts, saveDraft, deleteDraft, publishDraft, createNewDraft, autoSaveDraft, lastAutoSave, autoSaveFailed, resetAutoSaveStatus]);

  return (
    <DraftsContext.Provider value={value}>
      {children}
    </DraftsContext.Provider>
  );
}
