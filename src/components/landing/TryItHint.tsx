import React from 'react';
import { motion } from 'framer-motion';

/** A nudge with an arrow down to something to try. */
const TryItHint: React.FC<{ isHidden: boolean; children: string }> = ({ isHidden, children }) => (
  <motion.p
    animate={{ opacity: isHidden ? 0 : 1, y: isHidden ? 0 : [0, 4, 0] }}
    transition={isHidden ? { duration: 0.3 } : { y: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } }}
    aria-hidden="true"
    className="pointer-events-none flex items-end justify-center gap-1.5 pb-1.5 font-display italic text-2xl leading-none text-primary"
  >
    {children}
    <svg viewBox="0 0 24 26" className="-mb-2 h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 5c9-3 16 3 14 17" />
      <path d="M11 17.5l5 5 4-6" />
    </svg>
  </motion.p>
);

export default TryItHint;
