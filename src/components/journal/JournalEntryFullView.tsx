import React, { lazy, Suspense, useEffect, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { FutureLetter, JournalEntry } from '@/types';
import CommentSection from './CommentSection';
import TrackClipPlayer from '@/components/music/TrackClipPlayer';
import EntryPageLayout from '@/components/shared/EntryPageLayout';
import InteractiveContent from './InteractiveContent';
import ReflectionModule from './ReflectionModule';
import EntryActions from './EntryActions';
import { useEntryState } from './useEntryState';
import { useEntryLetters } from '@/features/letters/useLetters';
import LetterCard from '@/features/letters/LetterCard';
import { sceneOf } from '@/features/letters/letterScene';
import { useReplyDrafts } from '@/features/letters/useReplyDrafts';
import { useLetterPortals } from '@/features/letters/useLetterPortals';

// Lazy: this component is reachable from LandingPage (via LandingEntry),
// which every logged-out visitor sees, and `isPreview` there means the edit
// path below can never actually trigger — but a *static* import still
// bundles JournalEditorInline's full TipTap dependency graph into that same
// eager chunk regardless of whether it's reachable. Splitting it out means
// LandingPage's demo entry, and every read-only entry in the main feed,
// stops paying for an editor it isn't using.
const JournalEditorInline = lazy(() => import('./JournalEditorInline'));

interface JournalEntryFullViewProps {
  entry: JournalEntry;
  /** Shown in place of the date. */
  title?: string;
  className?: string;
  isPreview?: boolean;
  initialWeatherEnabled?: boolean;
}

const BLUR_STYLE_VISIBLE = {
  filter: 'blur(4px)',
  opacity: 0.6,
  transition: 'filter 0.8s ease, opacity 0.8s ease',
};
const BLUR_STYLE_HIDDEN = {
  filter: 'blur(0px)',
  opacity: 1,
  transition: 'filter 0.8s ease, opacity 0.8s ease',
};

/**
 * Editorial full-page layout for an entry. Used by ScrollEntry (Memories
 * full-view) and LandingEntry. Mounts a fullscreen weather overlay via the
 * global WeatherOverlayContext rather than its own particle canvas.
 */
const JournalEntryFullView: React.FC<JournalEntryFullViewProps> = ({
  entry,
  title,
  className,
  isPreview = false,
  initialWeatherEnabled,
}) => {
  const state = useEntryState({ entry, isPreview, initialWeatherEnabled });
  const { letters, openLetter, saveReply } = useEntryLetters(isPreview ? undefined : entry.id);
  const letterPortals = useLetterPortals(state.contentRef, state.localContent, letters);

  const letterScene = useMemo(() => sceneOf(entry), [entry]);
  const { replyDrafts, onReplyDraftChange } = useReplyDrafts();

  // An envelope can be deleted from the text after its letter was sent. Once
  // that letter has been read, this is the only place left to find it.
  const lettersWithoutEnvelope = letters.filter(({ id, openedAt }) =>
    openedAt !== undefined && !state.localContent.includes(`data-letter-id="${id}"`));

  const renderLetter = (letter: FutureLetter) => (
    <LetterCard
      key={letter.id}
      letter={letter}
      scene={letterScene}
      onOpen={openLetter}
      onSaveReply={saveReply}
      replyDraft={replyDrafts[letter.id]}
      onReplyDraftChange={onReplyDraftChange}
    />
  );

  // Blurred text can't be read, so its checkboxes shouldn't work either.
  const { contentRef, shouldBlurContent, isEditing } = state;
  useEffect(() => {
    if (contentRef.current) contentRef.current.inert = shouldBlurContent;
  }, [contentRef, shouldBlurContent, isEditing]);

  if (state.isEditing) {
    return (
      <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto my-20" />}>
        <JournalEditorInline
          entry={{ ...entry, content: state.localContent }}
          onSave={state.stopEditing}
          onCancel={state.stopEditing}
        />
      </Suspense>
    );
  }

  const blurStyle = state.shouldBlurContent ? BLUR_STYLE_VISIBLE : BLUR_STYLE_HIDDEN;

  return (
    <EntryPageLayout
      date={entry.date}
      timestamp={entry.timestamp}
      title={title}
      mood={entry.mood}
      weather={entry.weather}
      weatherEnabled={state.weatherEnabled}
      formatTemperature={state.formatTemp}
      footer={!isPreview ? (
        <div className="relative">
          <div className="entry-actions [--menu-width:3rem]" style={blurStyle}>
            <ReflectionModule
              entryContent={entry.content}
              entryMood={entry.mood}
              entryTrack={entry.track}
              reflectionQuestion={entry.reflectionQuestion || null}
              reflectionAnswer={entry.reflectionAnswer || null}
              onSave={state.handleSaveReflection}
            />
            <CommentSection
              comments={entry.comments || []}
              onAddComment={state.handleAddComment}
              onDeleteComment={state.handleDeleteComment}
            />
          </div>
          <div className="absolute right-0 top-0">
            <EntryActions onEdit={state.startEditing} onDelete={state.handleDelete} />
          </div>
        </div>
      ) : undefined}
      className={className}
    >
      {entry.track && (
        <div className="mb-8">
          <TrackClipPlayer
            track={entry.track}
            clipStartSeconds={entry.track.clipStartSeconds}
            clipEndSeconds={entry.track.clipEndSeconds}
            onPlayStateChange={state.handleTrackPlayStateChange}
          />
        </div>
      )}

      <div className="relative">
        <div
          ref={state.contentRef}
          data-entry-content
          style={blurStyle}
        >
          <InteractiveContent
            content={state.localContent}
            onContentChange={state.handleContentChange}
            disabled={isPreview}
          />
          {/* Each letter takes the place of its envelope in the text above. */}
          {letterPortals.map(({ letter, mountEl }) => createPortal(renderLetter(letter), mountEl, letter.id))}
          {lettersWithoutEnvelope.map(renderLetter)}
        </div>
        {state.shouldBlurContent && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-card border border-border px-5 py-2.5 rounded-full text-sm">
              Play the song to read
            </div>
          </div>
        )}
      </div>
    </EntryPageLayout>
  );
};

export default JournalEntryFullView;
