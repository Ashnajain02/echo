import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNightPageColors } from '@/hooks/useNightPageColors';

const root = document.documentElement;
const PAPER = '40 30% 96%';
const NAVY = '226 38% 12%';

let reducedMotion = false;
const style = document.createElement('style');
style.textContent = `:root { --background: ${PAPER}; } .night-page { --background: ${NAVY}; }`;

const background = () => getComputedStyle(root).getPropertyValue('--background').trim();
const isNightPage = () => root.classList.contains('night-page');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  window.matchMedia = (() => ({ matches: reducedMotion })) as unknown as typeof window.matchMedia;
  document.head.append(style);
});

afterEach(() => {
  vi.useRealTimers();
  reducedMotion = false;
  style.remove();
});

describe('useNightPageColors', () => {
  it('fades the page colors to night, then hands them back to the stylesheet', () => {
    const { unmount } = renderHook(() => useNightPageColors(true));
    expect(isNightPage()).toBe(true);
    expect(background()).toBe('40.0 30.0% 96.0%');

    act(() => vi.advanceTimersByTime(400));
    expect(background()).not.toBe('40.0 30.0% 96.0%');
    expect(root.classList.contains('page-colors-fading')).toBe(true);

    act(() => vi.advanceTimersByTime(500));
    expect(root.style.getPropertyValue('--background')).toBe('');
    expect(background()).toBe(NAVY);
    expect(root.classList.contains('page-colors-fading')).toBe(false);
    unmount();
  });

  it('keeps the night page until the fade back to day is done', () => {
    const { rerender, unmount } = renderHook(({ night }) => useNightPageColors(night), { initialProps: { night: true } });
    act(() => vi.advanceTimersByTime(900));

    rerender({ night: false });
    act(() => vi.advanceTimersByTime(400));
    expect(isNightPage()).toBe(true);

    act(() => vi.advanceTimersByTime(500));
    expect(isNightPage()).toBe(false);
    expect(background()).toBe(PAPER);
    unmount();
  });

  it('turns around from wherever an interrupted fade got to', () => {
    const { rerender, unmount } = renderHook(({ night }) => useNightPageColors(night), { initialProps: { night: true } });
    act(() => vi.advanceTimersByTime(400));
    const halfway = background();

    rerender({ night: false });
    expect(background()).toBe(halfway);
    unmount();
  });

  it('changes at once for people who prefer less motion', () => {
    reducedMotion = true;
    const { unmount } = renderHook(() => useNightPageColors(true));
    expect(background()).toBe(NAVY);
    unmount();
  });

  it('leaves the page as it was when unmounted', () => {
    const { unmount } = renderHook(() => useNightPageColors(true));
    act(() => vi.advanceTimersByTime(400));
    unmount();
    expect(isNightPage()).toBe(false);
    expect(root.getAttribute('style') ?? '').not.toContain('--background');
  });
});
