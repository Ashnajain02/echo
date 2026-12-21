import React, { useState, useRef, useEffect } from 'react';
import { JournalEntry as JournalEntryType } from '@/types';
import JournalEntryFullView from '@/components/journal/JournalEntryFullView';

interface ScrollEntryProps {
  entry: JournalEntryType;
  /** Shown in place of the date, which moves to the line above it. */
  title?: string;
}

/**
 * One entry in a scrolling page. Tall enough that a single entry, and its
 * weather, has the screen mostly to itself. Weather starts once the entry
 * reaches the middle of the screen.
 */
const ScrollEntry: React.FC<ScrollEntryProps> = ({ entry, title }) => {
  const [isInView, setIsInView] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([e]) => setIsInView(e.isIntersecting),
      // In view = touching the middle band of the screen. A share of the entry
      // (e.g. 40%) can never be reached by one much taller than the screen.
      { rootMargin: '-40% 0px -40% 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      // Targeted by the letter-arrived banner (FutureLetterArrivalBanner) to
      // scroll a clicked notification to its source entry — this is a single
      // continuous scroll feed with every entry already mounted, so a plain
      // element id is all "jump to entry" needs; no route to navigate.
      id={`entry-${entry.id}`}
      className="min-h-[75vh] pb-24 md:pb-32 scroll-mt-10"
    >
      <JournalEntryFullView entry={entry} title={title} initialWeatherEnabled={isInView} />
    </div>
  );
};

export default ScrollEntry;
