import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { clamp } from './sceneTiming';

interface PinnedSceneProps {
  /** How far the page scrolls while the scene stays put, in screen heights. */
  length: number;
  /**
   * How far below its resting place the scene starts to play, in screen
   * heights, so it's under way by the time it stops moving.
   */
  lead?: number;
  /** The moment to show, from 0 to 1, to people who asked for less motion. */
  still: number;
  /** Draws the scene at a moment from 0 to 1. */
  children: (progress: number) => React.ReactNode;
}

/**
 * Holds a scene in place and plays it as the page scrolls: forwards on the way
 * down, backwards on the way up.
 */
const PinnedScene: React.FC<PinnedSceneProps> = ({ length, lead = 0, still, children }) => {
  const outerRef = useRef<HTMLElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  // Where the scene holds. Above the screen's top if it's taller than the screen.
  const [top, setTop] = useState(0);
  const prefersStill = useReducedMotion();

  useEffect(() => {
    const outer = outerRef.current;
    const scene = sceneRef.current;
    if (!outer || !scene) return;
    const update = () => {
      const screen = window.innerHeight;
      const holdsAt = Math.min(0, screen - scene.offsetHeight);
      setTop(holdsAt);
      const screensHeld = (holdsAt - outer.getBoundingClientRect().top) / screen;
      setProgress(clamp((screensHeld + lead) / (length + lead)));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    observer.observe(scene);
    return () => {
      window.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [length, lead, prefersStill]);

  if (prefersStill) {
    return <section className="flex flex-col items-center px-6 py-24">{children(still)}</section>;
  }

  return (
    <section ref={outerRef}>
      <div ref={sceneRef} className="sticky flex min-h-[100svh] flex-col items-center justify-center px-6 py-10" style={{ top }}>
        {children(progress)}
      </div>
      <div style={{ height: `${length * 100}vh` }} />
    </section>
  );
};

export default PinnedScene;
