import { beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';

vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));

let audio: HTMLAudioElement;
const play = vi.fn(async () => {});
beforeEach(() => {
  play.mockClear();
  audio = document.createElement('audio');
  audio.play = play;
  audio.pause = vi.fn();
  audio.load = vi.fn();
  vi.stubGlobal('Audio', function Audio() { return audio; });
});

it('does not start by itself after being paused while loading', () => {
  const { result } = renderHook(() => useAudioPlayer());
  act(() => { result.current.playClip('https://x.test/a.m4a', 0, 10); });
  act(() => result.current.pause());
  act(() => { audio.dispatchEvent(new Event('canplay')); });
  expect(play).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ isPlaying: false, isLoading: false });
});

it('reports no error when it goes away', () => {
  const { result, unmount } = renderHook(() => useAudioPlayer());
  act(() => { result.current.playClip('https://x.test/a.m4a', 0, 10); });
  unmount();
  expect(() => audio.dispatchEvent(new Event('error'))).not.toThrow();
  expect(audio.hasAttribute('src')).toBe(false);
});
