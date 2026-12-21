import React, { useState, useRef, useEffect, useCallback } from 'react';
import { JournalEntry as JournalEntryType, JournalComment } from '@/types';
import EntryPageLayout from '@/components/shared/EntryPageLayout';
import TrackClipPlayer from '@/components/music/TrackClipPlayer';
import InteractiveContent from '@/components/journal/InteractiveContent';
import ReflectionModule from '@/components/journal/ReflectionModule';
import CommentSection from '@/components/journal/CommentSection';
import { formatTemperature } from '@/utils/temperature';

interface LandingEntryProps {
  entry: JournalEntryType;
}

const LandingEntry: React.FC<LandingEntryProps> = ({ entry }) => {
  const [weatherEnabled, setWeatherEnabled] = useState(false);
  const [comments, setComments] = useState<JournalComment[]>(entry.comments || []);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-enable weather when entry scrolls into view.
  // Intentionally one-way: do NOT auto-disable when the entry shrinks below
  // the threshold (e.g. when the Notes section expands and pushes content out
  // of view). There's no per-entry toggle on the landing page (or anywhere
  // else — see Settings > Display for the account-wide switch in the real app).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setWeatherEnabled(true);
        }
      },
      // In view = touching the middle band of the screen. A share of the entry
      // (e.g. 40%) can never be reached by one much taller than the screen.
      { rootMargin: '-40% 0px -40% 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Local comment handlers (no DB)
  const handleAddComment = useCallback(async (content: string) => {
    const newComment: JournalComment = {
      id: `demo-comment-${Date.now()}`,
      content,
      createdAt: Date.now(),
    };
    setComments(prev => [...prev, newComment]);
  }, []);

  const handleDeleteComment = useCallback(async (commentId: string) => {
    setComments(prev => prev.filter(c => c.id !== commentId));
  }, []);

  // Nothing to store (demo mode)
  const handleSaveReflection = useCallback(async () => {}, []);

  const formatTemp = (celsius: number) => formatTemperature(celsius);

  return (
    <div ref={containerRef} className="min-h-screen flex items-center justify-center py-20">
      <div className="w-full max-w-3xl mx-auto px-6 md:px-16">
        <EntryPageLayout
          date={entry.date}
          timestamp={entry.timestamp}
          mood={entry.mood}
          weather={entry.weather}
          weatherEnabled={weatherEnabled}
          formatTemperature={formatTemp}
          footer={
            <div>
              <div className="pb-4">
                <ReflectionModule
                  entryContent={entry.content}
                  entryMood={entry.mood}
                  entryTrack={entry.track}
                  reflectionQuestion={entry.reflectionQuestion || null}
                  reflectionAnswer={entry.reflectionAnswer || null}
                  onSave={handleSaveReflection}
                />
              </div>
              <div className="pb-6 pt-2">
                <CommentSection
                  comments={comments}
                  onAddComment={handleAddComment}
                  onDeleteComment={handleDeleteComment}
                />
              </div>
            </div>
          }
        >
          {/* Song */}
          {entry.track && (
            <div className="mb-8">
              <TrackClipPlayer
                track={entry.track}
                clipStartSeconds={entry.track.clipStartSeconds}
                clipEndSeconds={entry.track.clipEndSeconds}
              />
            </div>
          )}

          {/* Content */}
          <InteractiveContent content={entry.content} disabled />
        </EntryPageLayout>
      </div>
    </div>
  );
};

export default LandingEntry;
