import { prepareMoon } from './scenes';
import type { WeatherScene } from './types';

// Past 2x the extra pixels can't be seen, only paid for in battery.
const MAX_PIXEL_RATIO = 2;

export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

// Safari has no requestIdleCallback.
const whenIdle = (task: () => void) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task);
  else setTimeout(task, 200);
};

/** Gets a scene's slow parts ready while the page is idle, before it is shown. */
export function prepareScene({ moonDay }: WeatherScene) {
  if (moonDay === null) return;
  whenIdle(() => prepareMoon(moonDay, window.innerWidth, window.innerHeight, pixelRatio()));
}
