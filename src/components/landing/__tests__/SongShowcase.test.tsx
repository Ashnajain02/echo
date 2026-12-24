import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { landingSong } from '@/data/landingSong';
import SongShowcase from '../SongShowcase';

const player = vi.hoisted(() => ({
  isPlaying: false, isLoading: false, position: 0, duration: 30, error: null,
  playClip: vi.fn(), pause: vi.fn(), clearError: vi.fn(),
}));
vi.mock('@/hooks/useAudioPlayer', () => ({ useAudioPlayer: () => ({ ...player }) }));

const wordsBack = (container: HTMLElement) => container.querySelectorAll('.memory-word--back').length;

/** Moves the section's top to a distance from the top of the screen. */
const scrollSectionTo = (top: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  fireEvent.scroll(window);
};

beforeEach(() => {
  Object.assign(player, { isPlaying: false, position: 0 });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  // Far below the screen, so scrolling hasn't brought anything back.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 5000 } as DOMRect);
});

it('plays the song when its cover is pressed', () => {
  render(<SongShowcase />);
  fireEvent.click(screen.getByRole('button', { name: /^Play Sparks/ }));
  expect(player.playClip).toHaveBeenCalledWith(landingSong.uri, 0, 30);
});

it('brings the words back with scrolling, and blurs them again on the way up', () => {
  const { container } = render(<SongShowcase />);
  expect(wordsBack(container)).toBe(0);

  scrollSectionTo(-0.6 * window.innerHeight);
  const halfway = wordsBack(container);
  expect(halfway).toBeGreaterThan(0);
  expect(halfway).toBeLessThan(container.querySelectorAll('.memory-word').length);

  scrollSectionTo(0);
  expect(wordsBack(container)).toBe(0);
});

it('leaves the words alone while the song plays', () => {
  const { container, rerender } = render(<SongShowcase />);
  Object.assign(player, { isPlaying: true, position: 20 });
  rerender(<SongShowcase />);
  expect(wordsBack(container)).toBe(0);
});
