import React from 'react';
import { cn } from '@/lib/utils';
import PinnedScene from './PinnedScene';
import ShowcaseHeading from './ShowcaseHeading';
import { partOf } from './sceneTiming';

/** Oldest first, so scrolling down moves forward in time. */
const MOMENTS = [
  {
    year: '2023',
    mood: 'Frustrated',
    text: 'Started another ‘Monday reset.’ Same goal I’ve written a hundred times before.',
    start: 0,
    end: 0.25,
  },
  {
    year: '2024',
    mood: 'Determined',
    text: 'Down 18 pounds. Slower than I hoped, but I haven’t quit this time — and that’s new for me.',
    start: 0.32,
    end: 0.52,
  },
  {
    year: '2025',
    mood: 'Proud',
    text: 'Ran my first 5K this morning. Didn’t think about the scale once.',
    start: 0.6,
    end: 0.8,
  },
];

const OUTRO = { start: 0.84, end: 0.94 };

/** The same date in three different years, as the Memories page shows it. */
const OnThisDayShowcase: React.FC = () => (
  <PinnedScene length={1} lead={0.5} still={1}>
    {(progress) => (
      <>
        <ShowcaseHeading title="Same day. Every year.">See how far you’ve come.</ShowcaseHeading>

        <ol className="mt-12 w-full max-w-lg">
          {MOMENTS.map(({ year, mood, text, start, end }, index) => {
            const shown = partOf(progress, start, end);
            const next = MOMENTS[index + 1];
            return (
              <li
                key={year}
                className="relative pb-9 pl-9 last:pb-0"
                style={{ opacity: shown, transform: `translateY(${(1 - shown) * 10}px)` }}
              >
                {next && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-2.5 left-[5px] top-[1.3125rem] w-px origin-top bg-border"
                    style={{ transform: `scaleY(${partOf(progress, end, next.start)})` }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute left-0 top-2.5 h-[11px] w-[11px] rounded-full border',
                    next ? 'border-input bg-background' : 'border-primary bg-primary',
                  )}
                />
                <p className="flex items-baseline gap-3">
                  <span className="font-display text-3xl">{year}</span>
                  <span className="text-sm text-muted-foreground">{mood}</span>
                </p>
                <p className="mt-1 text-[1.0625rem] leading-[1.7]">{text}</p>
              </li>
            );
          })}
        </ol>

        <p className="mt-10 text-center text-muted-foreground" style={{ opacity: partOf(progress, OUTRO.start, OUTRO.end) }}>
          Same date. Three completely different people. All still you.
        </p>
      </>
    )}
  </PinnedScene>
);

export default OnThisDayShowcase;
