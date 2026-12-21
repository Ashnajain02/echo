import React from 'react';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { Postage } from './Stamp';

const SALUTATION = 'Dear future me,';

interface LetterInEnvelopeProps {
  scene: WeatherScene | null;
  writtenAt: string | number;
  /** What's on the front of the envelope, under the note. */
  front: React.ReactNode;
  /** The note itself. */
  children: React.ReactNode;
}

/** A stamped note, standing in the small envelope it's sent in. */
export const LetterInEnvelope: React.FC<LetterInEnvelopeProps> = ({ scene, writtenAt, front, children }) => (
  <div className="letter-envelope">
    <div className="letter-note">
      <div className="flex items-end justify-between gap-3">
        <p className="whitespace-nowrap font-display text-xl leading-tight sm:text-2xl">{SALUTATION}</p>
        <Postage scene={scene} writtenAt={writtenAt} />
      </div>
      <div className="mt-3">{children}</div>
    </div>
    <div className="letter-pocket">
      {/* Stretched to the envelope's width, with lines that stay thin. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="letter-open-flap">
        <path d="M0 100L50 0L100 100" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="letter-pocket-edge">
        <path d="M0 0L50 92L100 0V101H0Z" stroke="none" />
        <path d="M0 101V0L50 92L100 0V101" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="letter-pocket-front">{front}</div>
    </div>
  </div>
);
