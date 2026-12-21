import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { toast } from 'sonner';
import { JournalEntry } from '@/types';
import { getPlainTextContent, hasBodyContent, hasMeaningfulContent } from '@/utils/journalEntryMapper';
import { trackEvent } from '@/lib/analytics';
import { EntryChangedError, getErrorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger';

import { Button } from '@/components/ui/button';
import { formatEntryTime, getLocalDate } from '@/utils/dateUtils';
import { useWeatherData } from '@/hooks/useWeatherData';
import { useKeyboardSafeArea } from '@/hooks/useKeyboardSafeArea';

import { askToSealLetters } from '@/features/letters/useLetters';
import EditorDetails from './EditorDetails';
import { LetterSceneProvider, sceneOf } from '@/features/letters/letterScene';
import RichTextEditor from './RichTextEditor';
import EntryPageLayout from '@/components/shared/EntryPageLayout';
import { X } from 'lucide-react';

interface JournalEditorContainerProps {
  entry: JournalEntry;
  onPublish: (entry: JournalEntry) => Promise<void>;
  onDelete: () => Promise<void>;
  onSaveAndClose: (entry: JournalEntry) => Promise<void>;
  /** Leaves without saving, when there is nothing to save. */
  onClose: () => void;
  onAutoSave: (entry: JournalEntry) => void;
  lastAutoSave: Date | null;
  autoSaveError: string | null;
}

const JournalEditorContainer: React.FC<JournalEditorContainerProps> = ({
  entry,
  onPublish,
  onDelete,
  onSaveAndClose,
  onClose,
  onAutoSave,
  lastAutoSave,
  autoSaveError,
}) => {
  const {
    weatherData,
    isLoadingWeather,
    locationError,
    handleGetWeather
  } = useWeatherData(entry.weather, {
    // Today's weather doesn't belong on a draft from another day.
    autoFetch: entry.date === getLocalDate(),
  });

  const letterScene = useMemo(() => sceneOf({ ...entry, weather: weatherData ?? undefined }), [weatherData, entry]);
  const [content, setContent] = useState(entry.content || '');
  const [selectedMood, setSelectedMood] = useState(entry.mood || 'neutral');
  const [selectedTrack, setSelectedTrack] = useState(entry.track);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const isBusy = isPublishing || isDeleting || isSaving;
  const [toolbarContainer, setToolbarContainer] = useState<HTMLDivElement | null>(null);
  const keyboardSafeArea = useKeyboardSafeArea();

  const getCurrentEntry = useCallback((): JournalEntry => {
    return {
      ...entry,
      content,
      mood: selectedMood,
      track: selectedTrack,
      weather: weatherData || undefined,
    };
  }, [entry, content, selectedMood, selectedTrack, weatherData]);

  // Only opening a draft saves nothing. Once something has changed every later
  // state counts, including changing it back.
  const hasChanged = useRef(false);
  const hadContent = useRef(false);
  useEffect(() => {
    const current = getCurrentEntry();
    hasChanged.current ||= current.content !== (entry.content || '') || current.mood !== entry.mood
      || current.track !== entry.track || current.weather !== entry.weather;
    hadContent.current ||= hasMeaningfulContent(current);
    if (hasChanged.current) onAutoSave(current);
  }, [getCurrentEntry, onAutoSave, entry]);

  const handlePublish = async () => {
    if (isBusy) return;
    if (!hasBodyContent(content)) {
      toast.info('Write something before publishing.');
      return;
    }
    if (askToSealLetters(content)) return;
    const plainText = getPlainTextContent(content);
    setIsPublishing(true);
    try {
      // Must be awaited: this button's own disabled={isBusy} guard —
      // the app's only defense against a double-click firing two publishes
      // — is worthless if `finally` below runs before the actual network
      // work finishes. It previously didn't: onPublish() was fired without
      // awaiting, so `isPublishing` reset to false (re-enabling the button)
      // almost immediately, well before publishDraft's write actually
      // completed, and any failure became a silent unhandled rejection —
      // the button just went back to "Publish" with zero explanation.
      await onPublish(getCurrentEntry());
      // mood/weather/track are the app's existing plaintext metadata (never
      // the encrypted entry text) — same fields already shown in the UI, so
      // no new privacy surface here. content_length_bucket avoids sending
      // the actual text while still being useful for "are people writing
      // more over time."
      trackEvent('entry_published', {
        has_track: Boolean(selectedTrack),
        has_weather: Boolean(weatherData),
        mood: selectedMood,
        content_length_bucket: plainText.length < 200 ? 'short' : plainText.length < 800 ? 'medium' : 'long',
      });
    } catch (error) {
      logger.error('JournalEditorContainer', 'failed to publish entry:', error);
      toast.error(getErrorMessage(error, "Couldn't publish your entry. Please try again."));
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDelete = async () => {
    if (isBusy) return;
    const hasContent = hasBodyContent(content) || selectedTrack || selectedMood !== 'neutral';
    if (hasContent) {
      const confirmDelete = window.confirm("Are you sure you want to delete this entry? This cannot be undone.");
      if (!confirmDelete) return;
    }
    setIsDeleting(true);
    try {
      // Same fix as handlePublish above, and same previous bug: unawaited,
      // so the button re-enabled and any failure vanished silently.
      await onDelete();
    } catch (error) {
      logger.error('JournalEditorContainer', 'failed to delete draft:', error);
      toast.error(getErrorMessage(error, "Couldn't delete this entry. Please try again."));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleClose = async () => {
    if (isBusy) return;
    // A new entry nobody wrote in, or a draft nobody changed.
    if (!hasChanged.current || !hadContent.current) {
      onClose();
      return;
    }
    setIsSaving(true);
    try {
      await onSaveAndClose(getCurrentEntry());
    } catch (error) {
      logger.error('JournalEditorContainer', 'failed to save draft:', error);
      // This screen has no other way out, so a failed save mustn't lock it.
      const question = error instanceof EntryChangedError
        ? `${error.message}\n\nLeave without saving what's here?`
        : "Your draft isn't saved yet. If you leave, Echo keeps trying for as long as it stays open.\n\nLeave anyway?";
      if (window.confirm(question)) onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const status = isSaving
    ? 'Saving...'
    : lastAutoSave && !autoSaveError
    ? `Saved ${formatEntryTime(lastAutoSave.getTime())}`
    : null;

  return (
    <div className="fixed inset-x-0 flex flex-col" style={keyboardSafeArea}>
      <header className="shrink-0 flex items-center gap-2 h-[3.625rem] md:h-[4.25rem] px-3 md:px-5">
        <Button
          variant="ghost"
          size="icon"
          onClick={handleClose}
          disabled={isBusy || isUploading}
          title="Save draft and close"
          className="shrink-0 text-muted-foreground"
        >
          <X />
          <span className="sr-only">Save Draft</span>
        </Button>
        <p role="status" className="min-w-0 flex-1 text-sm leading-tight text-muted-foreground">{status}</p>
        <Button variant="ghost" onClick={handleDelete} disabled={isBusy} className="text-muted-foreground hover:text-destructive">
          {isDeleting ? 'Deleting...' : 'Delete'}
        </Button>
        <Button onClick={handlePublish} disabled={isBusy || isUploading}>
          {isPublishing ? 'Publishing...' : 'Publish'}
        </Button>
      </header>

      {/* On its own line: these are too long to fit between the buttons on a phone. */}
      <p role="status" className="shrink-0 px-6 text-center text-sm text-destructive">{autoSaveError}</p>

      <main className="fade-under-bar flex-1 min-h-0 overflow-y-auto">
        <div className="page">
          <EntryPageLayout
            date={entry.date}
            timestamp={entry.timestamp}
            weather={weatherData || undefined}
            details={
              <EditorDetails
                timestamp={entry.timestamp}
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
                disabled={isBusy}
                toolbarContainer={toolbarContainer}
              />
            </LetterSceneProvider>
          </EntryPageLayout>
        </div>
      </main>

      <div
        ref={setToolbarContainer}
        className="shrink-0 border-t border-border bg-background px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      />
    </div>
  );
};

export default JournalEditorContainer;
