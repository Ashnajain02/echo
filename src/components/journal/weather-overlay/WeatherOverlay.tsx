import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { Palette, WeatherCategory, WeatherScene } from './types';
import { createFrame, createScene } from './scenes';

interface WeatherOverlayProps {
  /** Key the component by weatherSceneKey and palette, so a new scene fades in. */
  scene: WeatherScene;
  palette: Palette;
}

// Rain and snow need every frame; slow scenes look the same at half the work.
const SLOW_CATEGORIES: WeatherCategory[] = ['clear', 'partly-cloudy', 'cloudy', 'fog'];
const SLOW_FRAME_MS = 1000 / 30;

// Past 2x the extra pixels can't be seen, only paid for in battery.
const MAX_PIXEL_RATIO = 2;

/**
 * How strongly each scene shows in evening colors. The scenes are painted for
 * pale paper, so the bright ones would hide light text.
 */
const EVENING_STRENGTH: Record<WeatherCategory, number> = {
  clear: 0.15,
  'partly-cloudy': 0.16,
  cloudy: 0.35,
  fog: 0.35,
  drizzle: 0.6,
  rain: 0.6,
  thunder: 0.55,
  sleet: 0.5,
  snow: 0.5,
};
const CLEAR_NIGHT_STRENGTH = 0.38;

const eveningStrength = ({ category, timeOfDay }: WeatherScene) =>
  category === 'clear' && timeOfDay === 'night' ? CLEAR_NIGHT_STRENGTH : EVENING_STRENGTH[category];

const FULL_STRENGTH = 1;

/**
 * Fullscreen weather behind the page. Wrap in <AnimatePresence> so one scene
 * dissolves into the next.
 */
const WeatherOverlay: React.FC<WeatherOverlayProps> = ({ scene, palette }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const drawScene = createScene(scene, palette);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const minFrameMs = SLOW_CATEGORIES.includes(scene.category) ? SLOW_FRAME_MS : 0;
    let animationFrame = 0;
    let lastDrawn = 0;

    const draw = (now: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const pixelWidth = Math.round(w * ratio);
      const pixelHeight = Math.round(h * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Time 0 has no lightning or shooting star, so it makes a calm still.
      drawScene(createFrame(ctx, w, h, reducedMotion.matches ? 0 : now / 1000));
    };

    const animate = (now: number) => {
      animationFrame = requestAnimationFrame(animate);
      // Half a frame of slack, or timer jitter would drop every other draw.
      if (now - lastDrawn < minFrameMs - 4) return;
      lastDrawn = now;
      draw(now);
    };

    const start = () => {
      cancelAnimationFrame(animationFrame);
      if (reducedMotion.matches) draw(0);
      else animationFrame = requestAnimationFrame(animate);
    };
    // Redraw straight away: changing a canvas's size blanks it.
    const handleResize = () => draw(performance.now());

    start();
    window.addEventListener('resize', handleResize);
    reducedMotion.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(animationFrame);
      window.removeEventListener('resize', handleResize);
      reducedMotion.removeEventListener('change', start);
    };
  }, [scene, palette]);

  return (
    <motion.div
      aria-hidden="true"
      // h-screen, not inset-0: on phones 100vh stays put while the address bar
      // slides away, so the sun doesn't jump as you scroll.
      className="fixed inset-x-0 top-0 h-screen pointer-events-none overflow-hidden"
      style={{ zIndex: 0 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.8, ease: 'easeInOut' }}
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        style={{ opacity: palette === 'evening' ? eveningStrength(scene) : FULL_STRENGTH }}
      />
    </motion.div>
  );
};

export default WeatherOverlay;
