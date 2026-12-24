import React from 'react';
import { format } from 'date-fns';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { Postmark, Stamp } from '@/features/letters/Stamp';
import { ease } from './sceneTiming';

const FLAP = 'M3 1H317L168 112Q160 118 152 112Z';
const POCKET = 'M1 3L152 108Q160 113 168 108L319 3V204Q319 211 312 211H8Q1 211 1 204Z';

/** How far the note stands out of the open envelope, as a share of its own height. */
const NOTE_RISE = 0.57;

const Drawing: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox="0 0 320 212" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
    {children}
  </svg>
);

interface BigEnvelopeProps {
  /** Each from 0 to 1. */
  noteOut: number;
  flapOpen: number;
  /** 0 shows the side with the flap, 1 the side with the address. */
  turned: number;
  postmarked: number;
  stampScene: WeatherScene;
  writtenOn: Date;
  arrivesOn: Date;
  children: React.ReactNode;
}

/** The envelope from the app, drawn large, with a note that slides in and out of it. */
const BigEnvelope: React.FC<BigEnvelopeProps> = ({
  noteOut, flapOpen, turned, postmarked, stampScene, writtenOn, arrivesOn, children,
}) => {
  // Each side is only drawn while it faces the reader, so neither shows through the other.
  const showsAddress = turned > 0.5;
  const angle = turned * 180 - (showsAddress ? 180 : 0);
  // The flap folds up to the edge, then unfolds above it, behind the note.
  const flapDown = Math.max(0, 1 - flapOpen * 2);
  const flapUp = Math.max(0, flapOpen * 2 - 1);

  return (
    <div
      className="relative aspect-[320/212] w-[min(22rem,calc(100vw-3rem))]"
      style={{ transform: `perspective(70rem) rotateY(${angle}deg)` }}
    >
      <div className={showsAddress ? 'invisible' : undefined}>
        <Drawing>
          <rect x="1" y="1" width="318" height="210" rx="7" className="future-letter-envelope-flap" />
          <path d={FLAP} className="future-letter-envelope-flap" style={{ transform: `scaleY(${-flapUp})` }} />
        </Drawing>
        {/* Longer than the envelope, so its end never shows. Cut off below the envelope. */}
        <div className="absolute inset-x-0 bottom-0.5 top-0 [clip-path:inset(-100vh_-2rem_0)]">
          <div
            className="landing-note"
            style={{ transform: `translateY(${ease(noteOut) * -NOTE_RISE * 100}%)`, visibility: noteOut === 0 ? 'hidden' : undefined }}
          >
            {children}
          </div>
        </div>
        <Drawing>
          <path d={POCKET} className="future-letter-envelope-body" />
          <path d={FLAP} className="future-letter-envelope-flap" style={{ transform: `scaleY(${flapDown})` }} />
          <circle
            cx="160" cy="108" r="12"
            className="future-letter-envelope-seal"
            style={{ opacity: flapDown === 1 ? 1 : 0, transition: 'opacity 0.2s' }}
          />
        </Drawing>
      </div>

      <div aria-hidden="true" className={showsAddress ? undefined : 'invisible'}>
        <Drawing>
          <rect x="1" y="1" width="318" height="210" rx="7" className="future-letter-envelope-body" />
        </Drawing>
        <Stamp scene={stampScene} className="absolute right-[6%] top-[9%] w-[19%] rotate-2" />
        <div
          className="landing-postmark"
          style={{ opacity: postmarked, transform: `scale(${1.9 - ease(postmarked) * 0.4})` }}
        >
          <Postmark writtenAt={writtenOn.getTime()} />
        </div>
        <div className="absolute bottom-[14%] left-[9%] text-left">
          <p className="font-display text-3xl leading-tight">Future me</p>
          <p className="mt-1 text-sm text-muted-foreground">Open on {format(arrivesOn, 'MMMM d, yyyy')}</p>
        </div>
      </div>
    </div>
  );
};

export default BigEnvelope;
