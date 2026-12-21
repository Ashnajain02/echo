import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Music2, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { noteForIndex, playNote, unlockAudio } from '@/utils/noteSynth';
import PinnedScene from './PinnedScene';
import ShowcaseHeading from './ShowcaseHeading';
import { ease, partOf } from './sceneTiming';

const LINES = ['I remember exactly', 'how this felt'];
const LETTER_COUNT = LINES.join('').replace(/ /g, '').length;

/** The bars turn into letters from left to right, each over its own short stretch. */
const SWEEP = { start: 0.1, end: 0.88, perLetter: 0.14 };

const letterProgress = (progress: number, index: number) => {
  const start = SWEEP.start + (index / (LETTER_COUNT - 1)) * (SWEEP.end - SWEEP.start - SWEEP.perLetter);
  return ease(partOf(progress, start, start + SWEEP.perLetter));
};

/** Bar heights in pixels. Vowels are louder. */
const BAR_HEIGHTS = [...LINES.join('').replace(/ /g, '')].map((letter, index) =>
  (/[aeiou]/i.test(letter) ? 42 : 20) + ((index * 37) % 27));

/** Notes that drift up past the letters being written. */
const NOTES = [0, 1, 2, 3, 4, 5].map((index) => ({
  left: `${8 + index * 16.8}%`,
  top: index % 2 === 0 ? '-1.5rem' : '-0.5rem',
  start: SWEEP.start + index * 0.12,
  rotation: (index % 2 === 0 ? -1 : 1) * (8 + index * 2),
}));
const NOTE_LENGTH = 0.16;

const Sentence: React.FC<{ progress: number }> = ({ progress }) => {
  let index = -1;
  return (
    <div aria-hidden="true" className="font-display italic text-[2.75rem] leading-[1.75] md:text-7xl md:leading-[1.6]">
      {LINES.map((line) => (
        <div key={line} className="whitespace-nowrap text-center">
          {[...line].map((letter, position) => {
            if (letter === ' ') return ' ';
            index += 1;
            const written = letterProgress(progress, index);
            return (
              <span key={position} className="relative inline-block">
                <span className="inline-block" style={{ opacity: written, transform: `translateY(${(1 - written) * 6}px)` }}>
                  {letter}
                </span>
                <span
                  className="absolute left-1/2 top-1/2 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/50"
                  style={{ height: (1 - written) * BAR_HEIGHTS[index], opacity: 1 - written }}
                />
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

/** Scrolling far in one go writes many letters at once. All their notes together would be a blast. */
const MAX_NOTES_AT_ONCE = 3;

/** Plays a note for each letter as it's written. Scrolling back up is silent. */
const LetterNotes: React.FC<{ progress: number }> = ({ progress }) => {
  const previousRef = useRef(progress);
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = progress;
    const written: number[] = [];
    for (let index = 0; index < LETTER_COUNT; index++) {
      if (letterProgress(previous, index) < 0.5 && letterProgress(progress, index) >= 0.5) written.push(index);
    }
    written.slice(-MAX_NOTES_AT_ONCE).forEach((index) => playNote(noteForIndex(index)));
  }, [progress]);
  return null;
};

/** A song's waveform that turns into a sentence. */
const MusicWaveformShowcase: React.FC = () => {
  const [isSoundOn, setIsSoundOn] = useState(false);
  // The notes play as the letters move, so a still scene has none.
  const isStill = useReducedMotion();

  const toggleSound = () => {
    // Browsers only allow sound that starts from a click.
    if (!isSoundOn) unlockAudio();
    setIsSoundOn(!isSoundOn);
  };

  return (
    <PinnedScene length={1} lead={0.35} still={1}>
      {(progress) => (
        <>
          <ShowcaseHeading title="Sound becomes memory.">
            Find any song and keep 30 seconds of it with what you wrote.
          </ShowcaseHeading>

          <div className="relative my-14">
            {NOTES.map(({ left, top, start, rotation }) => {
              const visible = Math.sin(partOf(progress, start, start + NOTE_LENGTH) * Math.PI);
              return (
                <Music2
                  key={left}
                  aria-hidden="true"
                  className="absolute h-5 w-5 text-primary/60"
                  style={{ left, top, opacity: visible, transform: `translateY(${(1 - visible) * 10}px) rotate(${rotation}deg)` }}
                />
              );
            })}
            <p className="sr-only">{LINES.join(' ')}</p>
            <Sentence progress={progress} />
          </div>

          {!isStill && (
            <Button variant="outline" onClick={toggleSound} aria-pressed={isSoundOn}>
              {isSoundOn ? <Volume2 /> : <VolumeX />}
              {isSoundOn ? 'Sound is on' : 'Turn on sound'}
            </Button>
          )}
          {isSoundOn && <LetterNotes progress={progress} />}
        </>
      )}
    </PinnedScene>
  );
};

export default MusicWaveformShowcase;
