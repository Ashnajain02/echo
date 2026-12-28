import { useEffect } from 'react';

const NIGHT_PAGE_CLASS = 'night-page';
// Set while the colors fade. See index.css.
const FADING_CLASS = 'page-colors-fading';

/** Every color the night page changes. See `.night-page` in index.css. */
const PAGE_COLORS = [
  'background', 'foreground',
  'card', 'card-foreground', 'popover', 'popover-foreground',
  'primary', 'primary-foreground', 'secondary', 'secondary-foreground',
  'muted', 'muted-foreground', 'accent', 'accent-foreground',
  'destructive', 'destructive-foreground', 'success', 'success-foreground',
  'warning', 'warning-foreground', 'info', 'info-foreground',
  'border', 'input', 'ring',
].map(name => `--${name}`);

// The same length as the weather overlay's own fade, so sky and page move together.
const FADE_MS = 800;

type Rgb = [number, number, number];
type Palette = Map<string, Rgb>;

/** "226 38% 12%", as the colors are written in index.css, to red, green and blue. */
function hslToRgb(value: string): Rgb | null {
  const [h, s, l] = value.trim().split(/\s+/).map(parseFloat);
  if ([h, s, l].some(Number.isNaN)) return null;
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function rgbToHsl([r, g, b]: Rgb): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const chroma = max - min;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (chroma !== 0) {
    if (max === r) hue = ((g - b) / chroma + 6) % 6;
    else if (max === g) hue = (b - r) / chroma + 2;
    else hue = (r - g) / chroma + 4;
  }
  return `${(hue * 60).toFixed(1)} ${(saturation * 100).toFixed(1)}% ${(lightness * 100).toFixed(1)}%`;
}

function readPalette(root: HTMLElement): Palette {
  const style = getComputedStyle(root);
  const palette: Palette = new Map();
  for (const name of PAGE_COLORS) {
    const rgb = hslToRgb(style.getPropertyValue(name));
    if (rgb) palette.set(name, rgb);
  }
  return palette;
}

/** Mixed in red, green and blue: mixing hues would pass through green on the way from cream to navy. */
function writePalette(root: HTMLElement, from: Palette, to: Palette, progress: number) {
  for (const [name, start] of from) {
    const end = to.get(name) ?? start;
    const mixed = start.map((value, i) => value + (end[i] - value) * progress) as Rgb;
    root.style.setProperty(name, rgbToHsl(mixed));
  }
}

const samePalette = (a: Palette, b: Palette) =>
  [...a].every(([name, rgb]) => b.get(name)?.every((value, i) => Math.abs(value - rgb[i]) < 0.001));

function clearPalette(root: HTMLElement) {
  for (const name of PAGE_COLORS) root.style.removeProperty(name);
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Turns the page's colors to night and back, fading every color at once.
 *
 * The colors themselves are faded, rather than each element's: elements
 * fading on their own drift apart, and flash when their fades end.
 */
export function useNightPageColors(nightPage: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    // Mid-fade, this is wherever the last fade got to.
    const from = readPalette(root);
    clearPalette(root);
    root.classList.toggle(NIGHT_PAGE_CLASS, nightPage);
    const to = readPalette(root);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || samePalette(from, to)) return;

    // Leaving, the night page's haze and dark scrollbars stay until the fade ends.
    root.classList.add(NIGHT_PAGE_CLASS, FADING_CLASS);
    writePalette(root, from, to, 0);

    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / FADE_MS);
      writePalette(root, from, to, easeInOut(progress));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
        return;
      }
      clearPalette(root);
      root.classList.remove(FADING_CLASS);
      root.classList.toggle(NIGHT_PAGE_CLASS, nightPage);
    };
    frame = requestAnimationFrame(step);
    // The colors stay where they are, for the next fade to start from.
    return () => {
      cancelAnimationFrame(frame);
      root.classList.remove(FADING_CLASS);
    };
  }, [nightPage]);

  useEffect(
    () => () => {
      clearPalette(document.documentElement);
      document.documentElement.classList.remove(NIGHT_PAGE_CLASS);
    },
    [],
  );
}
