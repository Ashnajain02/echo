import { describe, expect, it, vi } from 'vitest';
import { createFrame, createScene } from '../scenes';
import type { WeatherScene } from '../types';

// jsdom has no canvas; sprites are simply left blank.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

/** A canvas that does nothing but remember every color it was handed. */
function recordingContext() {
  const colors: string[] = [];
  const context: object = new Proxy({}, {
    get: () => (...args: unknown[]) => {
      for (const arg of args) if (typeof arg === 'string') colors.push(arg);
      return context;
    },
    set: (_target, _key, value) => {
      if (typeof value === 'string') colors.push(value);
      return true;
    },
  });
  return { ctx: context as CanvasRenderingContext2D, colors };
}

function colorsDrawn(scene: WeatherScene, palette: 'paper' | 'evening') {
  const { ctx, colors } = recordingContext();
  createScene(scene, palette)(createFrame(ctx, 400, 800, 3));
  return colors;
}

const STORM: WeatherScene = { category: 'thunder', timeOfDay: 'day', intensity: 'moderate', moonDay: null };
const PALE_STORM_CLOUD = 'rgba(150, 160, 192';
const SLATE_STORM_CLOUD = 'rgba(92, 102, 128';
const MOONLIGHT = 'rgba(150, 165, 205';

describe('createScene', () => {
  it('draws pale storm clouds in evening colors, so they show on the dark page', () => {
    const colors = colorsDrawn(STORM, 'evening');
    expect(colors.some(color => color.startsWith(PALE_STORM_CLOUD))).toBe(true);
    expect(colors.some(color => color.startsWith(SLATE_STORM_CLOUD))).toBe(false);
  });

  it('keeps slate storm clouds on day paper', () => {
    const colors = colorsDrawn(STORM, 'paper');
    expect(colors.some(color => color.startsWith(SLATE_STORM_CLOUD))).toBe(true);
    expect(colors.some(color => color.startsWith(PALE_STORM_CLOUD))).toBe(false);
  });

  it('lets the moon glow through a cloudy night page', () => {
    const cloudyNight: WeatherScene = { category: 'cloudy', timeOfDay: 'night', intensity: 'moderate', moonDay: 15 };
    expect(colorsDrawn(cloudyNight, 'paper').some(color => color.startsWith(MOONLIGHT))).toBe(true);
  });
});
