import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence } from 'framer-motion';
import { useTheme } from 'next-themes';
import { WeatherOverlay, isNightPage, weatherSceneKey } from '@/components/journal/weather-overlay';
import type { Palette, WeatherScene } from '@/components/journal/weather-overlay';

/**
 * Fullscreen weather overlay portal.
 *
 * Model:
 *   - Each journal entry on screen registers its DOM element and its weather
 *     with this provider via `useFullscreenWeather().setEntry(id, payload)`.
 *   - A single shared IntersectionObserver tracks every registered element.
 *     On every visibility change, we pick the entry with the largest visible
 *     viewport area and render its weather.
 *   - When no registered entry is in view (e.g. the landing-page hero, the
 *     email/contact section), the overlay fades out.
 *
 * Why a single context rather than per-entry overlays:
 *   The overlay is `position: fixed`, so multiple instances would stack and
 *   read incorrectly. Centralizing the decision also makes "what's focused?"
 *   a single, testable question.
 */

interface EntryRegistration {
  element: HTMLElement;
  weather: WeatherScene;
}

interface WeatherOverlayValue {
  setEntry: (id: string, registration: EntryRegistration | null) => void;
}

const WeatherOverlayContext = createContext<WeatherOverlayValue | null>(null);

// IntersectionObserver granularity. More thresholds = smoother handoff between
// entries during scroll, at minor CPU cost. Six steps is plenty.
const OBSERVER_THRESHOLDS = [0, 0.1, 0.25, 0.5, 0.75, 1];

function sameWeather(a: WeatherScene | null, b: WeatherScene | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return weatherSceneKey(a) === weatherSceneKey(b);
}

const NIGHT_PAGE_CLASS = 'night-page';
const COLORS_CHANGING_CLASS = 'colors-changing';
// A little longer than the overlay's own fade, so the colors finish with it.
const COLOR_CHANGE_MS = 900;

/** Turns the page's colors to night, fading them with the sky. */
function useNightPageColors(nightPage: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    if (root.classList.contains(NIGHT_PAGE_CLASS) === nightPage) return;
    root.classList.add(COLORS_CHANGING_CLASS);
    root.classList.toggle(NIGHT_PAGE_CLASS, nightPage);
    const timer = window.setTimeout(() => root.classList.remove(COLORS_CHANGING_CLASS), COLOR_CHANGE_MS);
    return () => {
      window.clearTimeout(timer);
      root.classList.remove(COLORS_CHANGING_CLASS);
    };
  }, [nightPage]);

  useEffect(() => () => document.documentElement.classList.remove(NIGHT_PAGE_CLASS), []);
}

function visibleArea(rect: DOMRect): number {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const h = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
  const w = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
  return h * w;
}

export const WeatherOverlayProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // What the observer thinks is currently focused.
  const [focused, setFocused] = useState<WeatherScene | null>(null);

  const registryRef = useRef<Map<string, EntryRegistration>>(new Map());

  const { forcedTheme, resolvedTheme } = useTheme();
  const palette: Palette = (forcedTheme ?? resolvedTheme) === 'dark' ? 'evening' : 'paper';
  useNightPageColors(focused !== null && isNightPage(focused, palette));

  // Recompute which entry is the most-visible focal entry. Called from the
  // observer callback. Kept stable so it can be safely referenced from a ref.
  const recompute = useCallback(() => {
    let best: WeatherScene | null = null;
    let bestArea = 0;
    for (const { element, weather } of registryRef.current.values()) {
      const area = visibleArea(element.getBoundingClientRect());
      if (area > bestArea) {
        bestArea = area;
        best = weather;
      }
    }
    setFocused(prev => (sameWeather(prev, best) ? prev : best));
  }, []);

  // Single observer, lazy-initialized so it exists synchronously by the time
  // consumers call `setEntry` from their own effects.
  const observerRef = useRef<IntersectionObserver | null>(null);
  if (observerRef.current === null && typeof IntersectionObserver !== 'undefined') {
    observerRef.current = new IntersectionObserver(() => recompute(), {
      threshold: OBSERVER_THRESHOLDS,
    });
  }

  // Tear down observer on unmount.
  useEffect(() => () => observerRef.current?.disconnect(), []);

  const setEntry = useCallback(
    (id: string, registration: EntryRegistration | null) => {
      const registry = registryRef.current;
      const observer = observerRef.current;
      const existing = registry.get(id);

      if (!registration) {
        if (!existing) return;
        observer?.unobserve(existing.element);
        registry.delete(id);
        recompute();
        return;
      }

      if (existing && existing.element !== registration.element) {
        observer?.unobserve(existing.element);
      }
      if (!existing || existing.element !== registration.element) {
        observer?.observe(registration.element);
      }
      registry.set(id, registration);
      recompute();
    },
    [recompute],
  );

  const value = useMemo<WeatherOverlayValue>(() => ({ setEntry }), [setEntry]);

  return (
    <WeatherOverlayContext.Provider value={value}>
      {/*
        Render the overlay BEFORE children so that, when both the overlay and
        a page-level fixed container (e.g. DayNavigator's `fixed inset-0` wrapper)
        end up as siblings in the root stacking context at the same z-level,
        DOM order makes the page win the tie-break and paint over the overlay.
        Reordering here costs nothing and avoids negative-z-index hacks.
      */}
      <AnimatePresence>
        {focused && (
          <WeatherOverlay key={`${weatherSceneKey(focused)}-${palette}`} scene={focused} palette={palette} />
        )}
      </AnimatePresence>
      {children}
    </WeatherOverlayContext.Provider>
  );
};

const NOOP: WeatherOverlayValue = { setEntry: () => {} };

export const useFullscreenWeather = (): WeatherOverlayValue => {
  return useContext(WeatherOverlayContext) ?? NOOP;
};
