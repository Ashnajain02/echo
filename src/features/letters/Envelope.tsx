import React from 'react';
import { motion, useReducedMotion, type Transition } from 'framer-motion';

/** How long the envelope takes to open, in seconds. */
export const OPENING_SECONDS = 0.95;

const FLAP = 'M2,2 L62,2 L32,26 Z';
const FRONT = 'M2,2 L32,26 L62,2 V43 Q62,46 59,46 H5 Q2,46 2,43 Z';

interface EnvelopeProps {
  isOpen?: boolean;
  /** Plays the closing when it first appears, for a letter that was just sealed. */
  startsOpen?: boolean;
}

/**
 * The drawn envelope. Opening it lifts the flap and slides the paper out, and
 * closing it does the same backwards. Closed, it matches the plain one saved in
 * an entry's text (see letterNode.ts), which has to be changed along with it.
 *
 * An SVG can't turn the flap over in 3D, so there are two: one folds up to the
 * edge, then the other unfolds above it, behind the paper.
 */
export const Envelope: React.FC<EnvelopeProps> = ({ isOpen = false, startsOpen = false }) => {
  const isStill = useReducedMotion();
  const move = (whenOpening: number, whenClosing: number, duration: number): Transition =>
    isStill ? { duration: 0 } : { delay: isOpen ? whenOpening : whenClosing, duration, ease: 'easeInOut' };

  const state = isOpen ? 'open' : 'closed';
  const initial = startsOpen ? 'open' : false;

  return (
    <svg viewBox="0 0 64 48" className="future-letter-envelope-svg" aria-hidden="true">
      <rect x="2" y="2" width="60" height="44" rx="3" className="future-letter-envelope-flap" />
      <motion.path
        d={FLAP}
        className="future-letter-envelope-flap"
        style={{ originY: 0 }}
        initial={initial}
        animate={state}
        variants={{ open: { scaleY: -1 }, closed: { scaleY: 0 } }}
        transition={move(0.2, 0.35, 0.2)}
      />
      <motion.rect
        x="7" y="5" width="50" height="37" rx="1.5"
        className="future-letter-envelope-body"
        initial={initial}
        animate={state}
        variants={{ open: { y: -19 }, closed: { y: 0 } }}
        transition={move(0.4, 0, 0.45)}
      />
      <path d={FRONT} className="future-letter-envelope-body" />
      <motion.path
        d={FLAP}
        className="future-letter-envelope-flap"
        style={{ originY: 0 }}
        initial={initial}
        animate={state}
        variants={{ open: { scaleY: 0 }, closed: { scaleY: 1 } }}
        transition={move(0.05, 0.55, 0.18)}
      />
      <motion.circle
        cx="32" cy="24" r="3.5"
        className="future-letter-envelope-seal"
        initial={initial}
        animate={state}
        variants={{ open: { opacity: 0, scale: 1.6 }, closed: { opacity: 1, scale: 1 } }}
        transition={move(0, 0.75, 0.2)}
      />
    </svg>
  );
};
