import React, { useEffect, useState, useCallback } from 'react';
import { JournalEntry } from '@/types';
import JournalEditorContainer from './journal/JournalEditorContainer';
import { useDrafts } from '@/contexts/DraftsContext';
import { useJournal } from '@/contexts/JournalContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSendPendingLetters } from '@/features/letters/useLetters';

interface JournalEditorProps {
  initialDraft?: JournalEntry;
  onComplete?: () => void;
}

const JournalEditor: React.FC<JournalEditorProps> = ({ initialDraft, onComplete }) => {
  const { addEntry } = useJournal();
  const sendPendingLetters = useSendPendingLetters();
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const {
    createNewDraft,
    saveDraft,
    deleteDraft,
    publishDraft,
    autoSaveDraft,
    lastAutoSave,
    autoSaveError,
    resetAutoSaveStatus,
  } = useDrafts();

  // A new entry keeps its temporary id while it's open. DraftsContext knows
  // which database row it belongs to.
  const [entry] = useState<JournalEntry>(() => initialDraft ?? createNewDraft());

  useEffect(() => {
    resetAutoSaveStatus();
  }, [resetAutoSaveStatus]);

  // These throw on failure. The container shows the error and stays open, so
  // nothing typed is lost.
  const handlePublish = useCallback(async (current: JournalEntry) => {
    const published = await publishDraft(current, addEntry);
    if (!published || !userId) {
      throw new Error("Couldn't publish your entry. Please try again.");
    }
    await sendPendingLetters(published, userId);
    onComplete?.();
  }, [publishDraft, addEntry, sendPendingLetters, userId, onComplete]);

  const handleDelete = useCallback(async () => {
    await deleteDraft(entry);
    onComplete?.();
  }, [entry, deleteDraft, onComplete]);

  const handleSaveAndClose = useCallback(async (current: JournalEntry) => {
    await saveDraft(current);
    onComplete?.();
  }, [saveDraft, onComplete]);

  return (
    <JournalEditorContainer
      entry={entry}
      onPublish={handlePublish}
      onDelete={handleDelete}
      onSaveAndClose={handleSaveAndClose}
      onClose={() => onComplete?.()}
      onAutoSave={autoSaveDraft}
      lastAutoSave={lastAutoSave}
      autoSaveError={autoSaveError}
    />
  );
};

export default JournalEditor;
