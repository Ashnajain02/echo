import React, { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { JournalEntry } from '@/types';
import { getPlainTextContent, hasBodyContent } from '@/utils/journalEntryMapper';
import { trackEvent } from '@/lib/analytics';
import { getErrorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatEntryTime, getLocalDate } from '@/utils/dateUtils';
import MusicSection from '@/components/music/MusicSection';
import { useWeatherData } from '@/hooks/useWeatherData';
import MoodSelector from '@/components/MoodSelector';

import RichTextEditor from './RichTextEditor';
import EntryPageLayout from '@/components/shared/EntryPageLayout';
import { Trash2, Save, Send } from 'lucide-react';

interface JournalEditorContainerProps {
  entry: JournalEntry;
  onPublish: (entry: JournalEntry) => Promise<void>;
  onDelete: () => Promise<void>;
  onSaveAndClose: (entry: JournalEntry) => Promise<void>;
  onAutoSave: (entry: JournalEntry) => void;
  lastAutoSave: Date | null;
  autoSaveError: string | null;
}

const JournalEditorContainer: React.FC<JournalEditorContainerProps> = ({
  entry,
  onPublish,
  onDelete,
  onSaveAndClose,
  onAutoSave,
  lastAutoSave,
  autoSaveError,
}) => {
  const {
    weatherData,
    locationError,
    handleGetWeather
  } = useWeatherData(entry.weather, {
    // Today's weather doesn't belong on a draft from another day.
    autoFetch: entry.date === getLocalDate(),
  });

  const [content, setContent] = useState(entry.content || '');
  const [selectedMood, setSelectedMood] = useState(entry.mood || 'neutral');
  const [selectedTrack, setSelectedTrack] = useState(entry.track);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const isBusy = isPublishing || isDeleting || isSaving;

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
  useEffect(() => {
    const current = getCurrentEntry();
    hasChanged.current ||= current.content !== (entry.content || '') || current.mood !== entry.mood
      || current.track !== entry.track || current.weather !== entry.weather;
    if (hasChanged.current) onAutoSave(current);
  }, [getCurrentEntry, onAutoSave, entry]);

  const handlePublish = async () => {
    if (isBusy) return;
    if (!hasBodyContent(content)) {
      toast.info('Write something before publishing.');
      return;
    }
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

  const handleSaveAndClose = async () => {
    if (isBusy) return;
    setIsSaving(true);
    try {
      await onSaveAndClose(getCurrentEntry());
    } catch (error) {
      logger.error('JournalEditorContainer', 'failed to save draft:', error);
      toast.error(getErrorMessage(error, "Couldn't save your draft. Please try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const autoSaveText = autoSaveError
    ? <span role="status" className="text-destructive">{autoSaveError}</span>
    : lastAutoSave
    ? <>Auto-saved {formatEntryTime(lastAutoSave.getTime())}</>
    : null;

  return (
    <EntryPageLayout
      date={entry.date}
      timestamp={entry.timestamp}
      mood={selectedMood}
      weather={weatherData || undefined}
      metadataExtra={autoSaveText}
    >
      {locationError && (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>
            {locationError}{' '}
            <Button variant="link" className="p-0 h-auto text-destructive" onClick={handleGetWeather}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Music */}
      <div className="mb-6">
        <MusicSection
          selectedTrack={selectedTrack}
          onTrackSelect={setSelectedTrack}
        />
      </div>

      {/* Mood */}
      <div className="mb-6">
        <MoodSelector selectedMood={selectedMood} onChange={setSelectedMood} />
      </div>

      {/* Content - Rich Text Editor */}
      <div className="mb-8">
        <RichTextEditor
          content={content}
          onChange={setContent}
          onUploadingChange={setIsUploading}
          placeholder="What's on your mind today..."
          disabled={isBusy}
        />
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-6">
        <Button
          variant="ghost"
          onClick={handleDelete}
          disabled={isBusy}
          className="px-3 sm:px-4 text-destructive hover:text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="h-4 w-4" />
          {isDeleting ? "Deleting..." : "Delete"}
        </Button>

        <div className="flex items-center gap-2 sm:gap-3">
          <Button
            variant="outline"
            onClick={handleSaveAndClose}
            disabled={isBusy || isUploading}
            className="px-3 sm:px-4 text-muted-foreground"
          >
            <Save className="h-4 w-4" />
            {isSaving ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button
            onClick={handlePublish}
            disabled={isBusy || isUploading}
            className="px-3 sm:px-4 bg-foreground text-background hover:bg-foreground/90"
          >
            <Send className="h-4 w-4" />
            {isPublishing ? "Publishing..." : "Publish"}
          </Button>
        </div>
      </div>
    </EntryPageLayout>
  );
};

export default JournalEditorContainer;
