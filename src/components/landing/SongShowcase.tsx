import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { landingSong, SONG_MESSAGE } from '@/data/landingSong';
import { useTrackClip } from '@/hooks/useTrackClip';
import { cn } from '@/lib/utils';
import PinnedScene from './PinnedScene';
import ShowcaseHeading from './ShowcaseHeading';
import TryItHint from './TryItHint';
import { partOf } from './sceneTiming';

const WORDS = SONG_MESSAGE.split(' ');

/** The part of the scroll that brings the words back. The rest leaves time to read the last ones. */
const REMEMBERING = { start: 0.08, end: 0.85 };

type Song = ReturnType<typeof useTrackClip>;

const Cover: React.FC<{ song: Song }> = ({ song: { isPlaying, isLoading, isActive, toggle } }) => (
  <button
    type="button"
    onClick={toggle}
    aria-label={`${isActive ? 'Pause' : 'Play'} ${landingSong.name} by ${landingSong.artist}`}
    className="group relative h-36 w-36 rounded-md md:h-44 md:w-44"
  >
    <img src={landingSong.albumArt} alt="" className={cn('song-glow', isPlaying && 'song-glow--playing')} />
    <img src={landingSong.albumArt} alt="" className="relative h-full w-full rounded-md object-cover shadow-lg" />
    <span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-background/90 text-foreground shadow-md transition-transform group-hover:scale-105">
      {isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : isPlaying ? (
        <Pause className="h-5 w-5 fill-current" strokeWidth={0} />
      ) : (
        <Play className="ml-0.5 h-5 w-5 fill-current" strokeWidth={0} />
      )}
    </span>
  </button>
);

/** The message, from a blur to every word, as `remembered` goes from 0 to 1. */
const Memory: React.FC<{ remembered: number }> = ({ remembered }) => {
  const wordsBack = Math.ceil(remembered * WORDS.length);
  return (
    <p className="max-w-md text-balance text-center text-lg leading-[1.7]">
      {WORDS.map((word, index) => (
        <React.Fragment key={index}>
          <span className={cn('memory-word', index < wordsBack && 'memory-word--back')}>{word}</span>{' '}
        </React.Fragment>
      ))}
    </p>
  );
};

/** A song to play, and half-forgotten words that come back as the page scrolls. */
const SongShowcase: React.FC = () => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const song = useTrackClip(landingSong);
  const [hasPlayed, setHasPlayed] = useState(false);
  if (song.isPlaying && !hasPlayed) setHasPlayed(true);

  // The song stays in its section: it stops once that has left the screen.
  const stopRef = useRef(song.stop);
  useEffect(() => { stopRef.current = song.stop; });
  const { isActive } = song;
  useEffect(() => {
    const element = sectionRef.current;
    if (!element || !isActive) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) stopRef.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isActive]);

  return (
    <div ref={sectionRef}>
      <PinnedScene length={2} still={1}>
        {(progress) => (
          <>
            <ShowcaseHeading title="One song and you’re back." />
            <div className="mb-8 mt-6 flex flex-col items-center">
              <div className="mb-2">
                <TryItHint isHidden={song.isActive || hasPlayed}>press play</TryItHint>
              </div>
              <Cover song={song} />
              <p className="mt-3 text-sm font-medium">{landingSong.name}</p>
              <p className="text-xs text-muted-foreground">{landingSong.artist}</p>
            </div>
            <Memory remembered={partOf(progress, REMEMBERING.start, REMEMBERING.end)} />
          </>
        )}
      </PinnedScene>
    </div>
  );
};

export default SongShowcase;
