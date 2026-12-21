import React, { useState } from 'react';
import type { JournalComment } from '@/types';
import EntryPageLayout from '@/components/shared/EntryPageLayout';
import TrackClipPlayer from '@/components/music/TrackClipPlayer';
import InteractiveContent from '@/components/journal/InteractiveContent';
import ReflectionModule from '@/components/journal/ReflectionModule';
import CommentSection from '@/components/journal/CommentSection';
import { landingEntry } from '@/data/landingEntry';
import type { DemoWeather } from './demoWeather';

/** A journal entry to try out, exactly as the app shows one. Nothing here is saved. */
const LandingEntry: React.FC<{ demoWeather: DemoWeather }> = ({ demoWeather }) => {
  const [comments, setComments] = useState<JournalComment[]>([]);
  const { date, mood, content, track, weather } = landingEntry;

  const addComment = async (text: string) => {
    const createdAt = Date.now();
    setComments((previous) => [...previous, { id: `demo-comment-${createdAt}`, content: text, createdAt }]);
  };

  const deleteComment = async (id: string) => {
    setComments((previous) => previous.filter((comment) => comment.id !== id));
  };

  return (
    <section className="mx-auto w-full max-w-[42rem] px-6 pb-28 md:px-8">
      <EntryPageLayout
        date={date}
        timestamp={demoWeather.timestamp}
        mood={mood}
        // LandingOpening draws it, so it also shows above the entry.
        weatherEnabled={false}
        weather={{ ...weather, temperature: demoWeather.temperature, description: demoWeather.description }}
        footer={
          <div className="entry-actions">
            <ReflectionModule
              entryContent={content}
              entryMood={mood}
              entryTrack={track}
              reflectionQuestion={null}
              reflectionAnswer={null}
              onSave={async () => {}}
            />
            <CommentSection comments={comments} onAddComment={addComment} onDeleteComment={deleteComment} />
          </div>
        }
      >
        <div className="mb-8">
          <TrackClipPlayer
            track={track}
            clipStartSeconds={track.clipStartSeconds}
            clipEndSeconds={track.clipEndSeconds}
          />
        </div>
        <InteractiveContent content={content} disabled />
      </EntryPageLayout>
    </section>
  );
};

export default LandingEntry;
