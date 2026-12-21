import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useJournal } from '@/contexts/JournalContext';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { useDrafts } from '@/contexts/DraftsContext';
import type { JournalEntry } from '@/types';
import { formatTemperature } from '@/utils/temperature';
import { getErrorMessage } from '@/lib/errors';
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
  const { entries, deleteEntry, addCommentToEntry, deleteCommentFromEntry, updateEntryContent, updateReflection } = useJournal();
  const { drafts } = useDrafts();

  const [isEditing, setIsEditing] = useState(false);
  const [hasClickedToPlay, setHasClickedToPlay] = useState(false);
  const [hasBeenInView, setHasBeenInView] = useState(initialWeatherEnabled ?? true);
  const [localContent, setLocalContent] = useState(entry.content);

  const contentRef = useRef<HTMLDivElement>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Content changed on screen but not yet sent to be saved.
  const pendingContentRef = useRef<string | null>(null);
  const lastSavedContentRef = useRef(entry.content);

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

  // Sync local content when entry.content changes externally (e.g. another
  // tab edits it). Compare against last-saved so we don't clobber in-flight
  // local edits.
  useEffect(() => {
    if (entry.content !== lastSavedContentRef.current) {
      lastSavedContentRef.current = entry.content;
      if (pendingContentRef.current === null) setLocalContent(entry.content);
    }
  }, [entry.content]);

  const saveRef = useRef(updateEntryContent);
  saveRef.current = updateEntryContent;

  const flushContent = useCallback(async () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    const content = pendingContentRef.current;
    if (content === null) return;
    pendingContentRef.current = null;
    if (content === lastSavedContentRef.current) return;

    const previous = lastSavedContentRef.current;
    lastSavedContentRef.current = content;
    try {
      await saveRef.current(entry.id, content);
    } catch (error) {
      logger.error('useEntryState', 'failed to save inline content edit:', error);
      toast.error(getErrorMessage(error, "Couldn't save that change. Please try again."));
      // Put back what's really saved, unless something newer is on screen.
      if (lastSavedContentRef.current === content) {
        lastSavedContentRef.current = previous;
        if (pendingContentRef.current === null) setLocalContent(previous);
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
  // effects" setting (Settings > Display) — there's no more per-entry
  // override. Which entry actually renders it, if any, is decided by
  // WeatherOverlayContext based on real-time visibility.
  const weatherEnabled = hasBeenInView && !preferences?.disable_weather_effects;

  const formatTemp = useCallback(
    (celsius: number) => formatTemperature(celsius, preferences?.temperature_unit ?? undefined),
    [preferences?.temperature_unit],
  );

  // Wire write operations to JournalContext.
  const handleDelete = useCallback(async () => {
    // Nothing left to save for an entry that's being deleted.
    pendingContentRef.current = null;
    await deleteEntry(entry.id);
    trackEvent('entry_deleted');
    if (userId) void removeUnusedImages(entry, [...entries, ...drafts], userId);
  }, [deleteEntry, entry, entries, drafts, userId]);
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
