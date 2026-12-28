import React, { useEffect, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { WeatherOverlayProvider, useFullscreenWeather } from '@/contexts/WeatherOverlayContext';
import type { WeatherScene } from '@/components/journal/weather-overlay';

// jsdom has no canvas; sprites are simply left blank.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
window.matchMedia = (() => ({ matches: false, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;

const theme = vi.hoisted(() => ({ resolvedTheme: 'light' as string, forcedTheme: undefined as string | undefined }));
vi.mock('next-themes', () => ({ useTheme: () => theme }));

const CLEAR_NIGHT: WeatherScene = { category: 'clear', timeOfDay: 'night', intensity: 'moderate', moonDay: 15 };
const RAINY_NIGHT: WeatherScene = { ...CLEAR_NIGHT, category: 'rain', moonDay: null };

/** An entry filling the screen, as jsdom lays nothing out. */
const Entry: React.FC<{ weather: WeatherScene }> = ({ weather }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { setEntry } = useFullscreenWeather();
  useEffect(() => {
    const element = ref.current!;
    element.getBoundingClientRect = () => ({ top: 0, left: 0, bottom: 600, right: 600 }) as DOMRect;
    setEntry('entry', { element, weather });
    return () => setEntry('entry', null);
  }, [setEntry, weather]);
  return <div ref={ref} />;
};

const showEntry = (weather: WeatherScene) =>
  render(<WeatherOverlayProvider><Entry weather={weather} /></WeatherOverlayProvider>);

const isNightPage = () => document.documentElement.classList.contains('night-page');

afterEach(() => {
  cleanup();
  theme.resolvedTheme = 'light';
});

describe('night page colors', () => {
  it('turns the page to night for a clear night on day paper', () => {
    showEntry(CLEAR_NIGHT);
    expect(isNightPage()).toBe(true);
  });

  it('leaves a rainy night on paper', () => {
    showEntry(RAINY_NIGHT);
    expect(isNightPage()).toBe(false);
  });

  it('leaves evening colors alone', () => {
    theme.resolvedTheme = 'dark';
    showEntry(CLEAR_NIGHT);
    expect(isNightPage()).toBe(false);
  });

  it('turns back when the entry goes', () => {
    const { rerender } = showEntry(CLEAR_NIGHT);
    rerender(<WeatherOverlayProvider>{null}</WeatherOverlayProvider>);
    expect(isNightPage()).toBe(false);
  });

  it('cleans up when the app unmounts', () => {
    const { unmount } = showEntry(CLEAR_NIGHT);
    unmount();
    expect(isNightPage()).toBe(false);
  });
});
