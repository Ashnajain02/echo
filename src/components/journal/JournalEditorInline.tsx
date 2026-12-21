import React, { useEffect, useRef, useState, useMemo } from 'react';
import { toast } from 'sonner';
import { JournalEntry } from '@/types';
import { hasBodyContent } from '@/utils/journalEntryMapper';
import { useJournal } from '@/contexts/JournalContext';
import { useAuth } from '@/contexts/AuthContext';
import { askToSealLetters, useSendPendingLetters } from '@/features/letters/useLetters';
import { logger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';

import { Button } from '@/components/ui/button';
import { useWeatherData } from '@/hooks/useWeatherData';
import EditorDetails from './EditorDetails';
import { LetterSceneProvider, sceneOf } from '@/features/letters/letterScene';
import RichTextEditor from './RichTextEditor';
import EntryPageLayout from '@/components/shared/EntryPageLayout';

interface JournalEditorInlineProps {
  entry: JournalEntry;
  onSave: () => void;
  onCancel: () => void;
}

const JournalEditorInline: React.FC<JournalEditorInlineProps> = ({
  entry,
  onSave,
  onCancel
}) => {
  const { updateEntry, unsavedEdits } = useJournal();
  const { authState } = useAuth();
  const sendPendingLetters = useSendPendingLetters();

  // Edits left behind when this editor last went off screen, if any. Fixed for
  // as long as it's open: a save has to be compared with what editing started from.
  const [restored] = useState(() => unsavedEdits.get(entry.id));
  const [initialEntry] = useState(() => restored?.startedFrom ?? entry);

  const {
    weatherData,
    isLoadingWeather,
    locationError,
    handleGetWeather
  } = useWeatherData((restored ?? initialEntry).weather, { autoFetch: false });

  const letterScene = useMemo(() => sceneOf({ ...initialEntry, weather: weatherData || initialEntry.weather }), [weatherData, initialEntry]);
  const [content, setContent] = useState((restored ?? initialEntry).content || '');
  const [selectedMood, setSelectedMood] = useState((restored ?? initialEntry).mood || 'neutral');
  const [selectedTrack, setSelectedTrack] = useState((restored ?? initialEntry).track);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const hasChanges =
    content !== (initialEntry.content || '') ||
    selectedMood !== initialEntry.mood ||
    selectedTrack !== initialEntry.track ||
    (weatherData ?? undefined) !== initialEntry.weather;

  useEffect(() => {
    if (hasChanges) {
      unsavedEdits.set(initialEntry.id, {
        content, mood: selectedMood, track: selectedTrack, weather: weatherData ?? undefined, startedFrom: initialEntry,
      });
    } else {
      unsavedEdits.delete(initialEntry.id);
    }
  }, [hasChanges, unsavedEdits, initialEntry, content, selectedMood, selectedTrack, weatherData]);

  // Closing on purpose forgets the edits first, so this is only for leaving
  // the page, or a search hiding the entry.
  const isClosing = useRef(false);
  useEffect(() => () => {
    if (!isClosing.current && unsavedEdits.has(initialEntry.id)) {
      toast.info("Your changes to that entry aren't saved yet. Edit it again before closing Echo to keep them.");
    }
  }, [unsavedEdits, initialEntry.id]);

  const close = (onClose: () => void) => {
    isClosing.current = true;
    unsavedEdits.delete(initialEntry.id);
    onClose();
  };

  const handleSave = async () => {
    if (!hasBodyContent(content)) {
      toast.info("An entry can't be empty.");
      return;
    }
    if (askToSealLetters(content)) return;

    setIsSaving(true);
    try {
      const updatedEntry: JournalEntry = {
        ...initialEntry,
        content,
        mood: selectedMood,
        weather: weatherData || initialEntry.weather,
        track: selectedTrack,
      };
      await updateEntry(updatedEntry, initialEntry);
      if (authState.user) {
        await sendPendingLetters(updatedEntry, authState.user.id);
      }
      close(onSave);
    } catch (error) {
      // The editor stays open, so nothing typed is lost.
      logger.error('JournalEditorInline', 'failed to save entry:', error);
      toast.error(getErrorMessage(error, "Couldn't save your changes. Please try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    if (hasChanges) {
      const confirmCancel = window.confirm("You have unsaved changes. Discard them?");
      if (!confirmCancel) return;
    }
    close(onCancel);
  };

  return (
    <EntryPageLayout
      date={initialEntry.date}
      timestamp={initialEntry.timestamp}
      weather={weatherData || initialEntry.weather}
      details={
        <EditorDetails
          timestamp={initialEntry.timestamp}
          weather={weatherData}
          isLoadingWeather={isLoadingWeather}
          weatherError={locationError}
          onGetWeather={handleGetWeather}
          mood={selectedMood}
          onMoodChange={setSelectedMood}
          track={selectedTrack}
          onTrackChange={setSelectedTrack}
        />
      }
    >
      <LetterSceneProvider value={letterScene}>
        <RichTextEditor
          content={content}
          onChange={setContent}
          onUploadingChange={setIsUploading}
          placeholder="What's on your mind today..."
          disabled={isSaving}
        />
      </LetterSceneProvider>

      <div className="flex items-center justify-end gap-2 pt-6">
        <Button variant="ghost" onClick={handleCancel} disabled={isSaving} className="text-muted-foreground">
          Cancel
        </Button>
        <Button onClick={handleSave} disabled={isSaving || isUploading}>
          {isSaving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </EntryPageLayout>
  );
};

export default JournalEditorInline;
