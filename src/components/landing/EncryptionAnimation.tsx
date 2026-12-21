import React, { useLayoutEffect, useRef, useState } from 'react';
import PinnedScene from './PinnedScene';
import { ease, partOf } from './sceneTiming';

const SENTENCE = 'Your thoughts are always protected';
const WORDS = SENTENCE.split(' ');
const LETTER_COUNT = WORDS.join('').length;

interface Point {
  x: number;
  y: number;
}

/** The lock, in units of the letters' size, around its center. */
const BODY = { width: 5.4, height: 4, top: -1 };
const SHACKLE = { letters: 9, radius: 1.75, gap: 0.75 };

/** A place on the lock for every letter: over the shackle, then down, along and back up the body. */
const LOCK: Point[] = Array.from({ length: LETTER_COUNT }, (_, index) => {
  if (index < SHACKLE.letters) {
    const angle = Math.PI * (1 + index / (SHACKLE.letters - 1));
    return { x: Math.cos(angle) * SHACKLE.radius, y: BODY.top - SHACKLE.gap + Math.sin(angle) * SHACKLE.radius };
  }
  const { width, height, top } = BODY;
  const right = width / 2;
  let along = ((index - SHACKLE.letters) / (LETTER_COUNT - SHACKLE.letters)) * 2 * (width + height);
  if (along < height) return { x: -right, y: top + along };
  along -= height;
  if (along < width) return { x: -right + along, y: top + height };
  along -= width;
  if (along < height) return { x: right, y: top + height - along };
  along -= height;
  return { x: right - along, y: top };
});

/** How far each letter of the sentence is from its place on the lock, in pixels. */
function measureMoves(sentence: HTMLElement): Point[] {
  const size = parseFloat(getComputedStyle(sentence).fontSize);
  const center = { x: sentence.offsetWidth / 2, y: sentence.offsetHeight / 2 };
  return Array.from(sentence.querySelectorAll<HTMLElement>('[data-letter]'), (letter, index) => ({
    x: center.x + LOCK[index].x * size - (letter.offsetLeft + letter.offsetWidth / 2),
    y: center.y + LOCK[index].y * size - (letter.offsetTop + letter.offsetHeight / 2),
  }));
}

const Sentence: React.FC<{ progress: number }> = ({ progress }) => {
  const sentenceRef = useRef<HTMLParagraphElement>(null);
  const [moves, setMoves] = useState<Point[]>([]);

  useLayoutEffect(() => {
    const sentence = sentenceRef.current;
    if (!sentence) return;
    const measure = () => setMoves(measureMoves(sentence));
    measure();
    // The letters move when the font arrives or the screen changes size.
    const observer = new ResizeObserver(measure);
    observer.observe(sentence);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, []);

  let index = -1;
  return (
    <p ref={sentenceRef} aria-hidden="true" className="relative max-w-3xl text-balance text-center font-display text-[2.3rem] leading-tight md:text-[3.4rem]">
      {WORDS.map((word) => (
        <React.Fragment key={word}>
          <span className="whitespace-nowrap">
            {[...word].map((letter, position) => {
              index += 1;
              const move = moves[index] ?? { x: 0, y: 0 };
              return (
                <span
                  key={position}
                  data-letter
                  className="inline-block"
                  style={{ transform: `translate(${move.x * progress}px, ${move.y * progress}px)` }}
                >
                  {letter}
                </span>
              );
            })}
          </span>{' '}
        </React.Fragment>
      ))}
    </p>
  );
};

/** A sentence about privacy whose letters gather into a lock. */
const EncryptionAnimation: React.FC = () => (
  <PinnedScene length={0.8} still={0}>
    {(progress) => (
      <>
        <h2 className="sr-only">{SENTENCE}</h2>
        <Sentence progress={ease(partOf(progress, 0.1, 0.8))} />
      </>
    )}
  </PinnedScene>
);

export default EncryptionAnimation;
