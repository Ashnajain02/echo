import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useJournal } from '@/contexts/JournalContext';
import { useForgetEntryLetters } from '@/features/letters/useLetters';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import type { JournalEntry } from '@/types';
import { formatTemperature } from '@/utils/temperature';
import { EntryChangedError, getErrorMessage } from '@/lib/errors';
import { isPlayableTrack } from '@/utils/track';
import { removeUnusedImages } from '@/utils/journalImages';
import { logger } from '@/lib/logger';
import { trackEvent } from '@/lib/analytics';

interface UseEntryStateOptions {
  entry: JournalEntry;
  isPreview: boolean;
  initialWeatherEnabled?: boolean;
}

/**
 * State and handlers for a published journal entry: edit mode, song click-to-play
 * (which drives the content blur), debounced saving of checklist changes, and
 * the delete, note and reflection actions.
 */
export function useEntryState({ entry, isPreview, initialWeatherEnabled }: UseEntryStateOptions) {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const { deleteEntry, addCommentToEntry, deleteCommentFromEntry, updateEntryContent, updateReflection } = useJournal();

  const [isEditing, setIsEditing] = useState(false);
  const [hasClickedToPlay, setHasClickedToPlay] = useState(false);
  const [hasBeenInView, setHasBeenInView] = useState(initialWeatherEnabled ?? true);
  const [localContent, setLocalContent] = useState(entry.content);

  const contentRef = useRef<HTMLDivElement>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Content changed on screen but not yet sent to be saved.
  const pendingContentRef = useRef<string | null>(null);
  // The saved text that what's on screen started from.
  const savedContentRef = useRef(entry.content);
  const savingContentRef = useRef<string | null>(null);

  // Latch weather on once the parent observer reports the entry is in view.
  // Intentionally one-way: scrolling out (or expanding the Notes section, which
  // shrinks the intersection ratio) MUST NOT un-latch it — whether it's
  // actually shown right now is still gated by the account-wide preference
  // below (see `weatherEnabled`) and, for which entry is focal, by
  // WeatherOverlayContext's own visibility tracking.
  useEffect(() => {
    if (initialWeatherEnabled === true) {
      setHasBeenInView(true);
    }
  }, [initialWeatherEnabled]);

  // Show the entry's new text when something other than a checkbox changed it.
  // A checkbox ticked on the old text is dropped: saving it would undo the change.
  useEffect(() => {
    if (entry.content === savedContentRef.current || entry.content === savingContentRef.current) return;
    savedContentRef.current = entry.content;
    pendingContentRef.current = null;
    setLocalContent(entry.content);
  }, [entry.content]);

  const saveRef = useRef(updateEntryContent);
  saveRef.current = updateEntryContent;

  const flushContent = useCallback(async () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    // One at a time: the loop below picks up anything ticked during a save.
    if (savingContentRef.current !== null) return;

    while (pendingContentRef.current !== null) {
      const content = pendingContentRef.current;
      pendingContentRef.current = null;
      if (content === savedContentRef.current) continue;

      savingContentRef.current = content;
      try {
        await saveRef.current(entry.id, content, savedContentRef.current);
        savedContentRef.current = content;
      } catch (error) {
        logger.error('useEntryState', 'failed to save inline content edit:', error);
        toast.error(getErrorMessage(error, "Couldn't save that change. Please try again."));
        if (error instanceof EntryChangedError) pendingContentRef.current = null;
        // Put back what's really saved, unless something newer is on screen.
        if (pendingContentRef.current === null) setLocalContent(savedContentRef.current);
      } finally {
        savingContentRef.current = null;
      }
    }
  }, [entry.id]);

  // Save a change made just before leaving, rather than dropping it.
  useEffect(() => () => { void flushContent(); }, [flushContent]);

  const handleContentChange = useCallback((newContent: string) => {
    setLocalContent(newContent);
    pendingContentRef.current = newContent;
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(flushContent, 300);
  }, [flushContent]);

  const { preferences } = useUserPreferences();

  const shouldBlurContent = useMemo(() => {
    if (preferences?.disable_song_blur) return false;
    // Only blur when the song can be played; otherwise nothing could unblur it.
    return isPlayableTrack(entry.track) && !hasClickedToPlay;
  }, [preferences?.disable_song_blur, entry.track, hasClickedToPlay]);

  // Weather is shown once the entry has been scrolled into view at least
  // once (see the latch above), gated by the account-wide "Show weather
  // effects" setting (in Settings) — there's no more per-entry
  // override. Which entry actually renders it, if any, is decided by
  // WeatherOverlayContext based on real-time visibility.
  const weatherEnabled = hasBeenInView && !preferences?.disable_weather_effects;

  const formatTemp = useCallback(
    (celsius: number) => formatTemperature(celsius, preferences?.temperature_unit ?? undefined),
    [preferences?.temperature_unit],
  );

  // Wire write operations to JournalContext.
  const forgetEntryLetters = useForgetEntryLetters();
  const handleDelete = useCallback(async () => {
    // Nothing left to save for an entry that's being deleted.
    pendingContentRef.current = null;
    await deleteEntry(entry.id);
    forgetEntryLetters(entry.id);
    trackEvent('entry_deleted');
    if (userId) void removeUnusedImages(entry, userId);
  }, [deleteEntry, forgetEntryLetters, entry, userId]);
  const handleAddComment = useCallback(
    (content: string) => addCommentToEntry(entry.id, content),
    [addCommentToEntry, entry.id],
  );
  const handleDeleteComment = useCallback(
    (commentId: string) => deleteCommentFromEntry(entry.id, commentId),
    [deleteCommentFromEntry, entry.id],
  );

  const handleSaveReflection = useCallback(
    (question: string | null, answer: string | null) => updateReflection(entry.id, question, answer),
    [updateReflection, entry.id],
  );

  // Track play state from the TrackClipPlayer; the first click unblurs content.
  const handleTrackPlayStateChange = useCallback((playing: boolean) => {
    if (playing) setHasClickedToPlay(true);
  }, []);

  return {
    // edit state
    isEditing,
    startEditing: () => setIsEditing(true),
    stopEditing: () => setIsEditing(false),

    // play state
    hasClickedToPlay,
    handleTrackPlayStateChange,

    // content
    localContent,
    handleContentChange: isPreview ? undefined : handleContentChange,
    contentRef,

    // weather
    weatherEnabled,

    // derived
    shouldBlurContent,
    formatTemp,

    // write handlers
    handleDelete,
    handleAddComment,
    handleDeleteComment,
    handleSaveReflection,
  };
}
