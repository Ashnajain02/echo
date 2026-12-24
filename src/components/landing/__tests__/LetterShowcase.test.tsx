import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { DEMO_WEATHER, demoScene } from '../demoWeather';
import LetterShowcase from '../LetterShowcase';

const SAMPLE = /I hope you took that trip/;
const SCREENS_LONG = 3.2;

/** Scrolls to a moment of the scene, from 0 to 1. */
const scrollTo = (progress: number) => {
  const top = -progress * SCREENS_LONG * window.innerHeight;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  fireEvent.scroll(window);
};
const letter = () => screen.getByLabelText<HTMLTextAreaElement>('Try a letter to your future self');

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  render(<MemoryRouter><LetterShowcase writtenIn={demoScene(DEMO_WEATHER[0])} /></MemoryRouter>);
  scrollTo(0.01);
});

it('gives back what the visitor wrote', () => {
  fireEvent.change(letter(), { target: { value: 'Call Mom' } });
  scrollTo(1);
  expect(letter().value).toBe('Call Mom');
});

it('steps aside for the visitor to write their own', () => {
  scrollTo(0.15);
  expect(letter().value).toMatch(SAMPLE);
  act(() => letter().focus());
  expect(letter().value).toBe('');
});

it('keeps the sample letter when it is tapped after coming back', () => {
  scrollTo(1);
  act(() => letter().focus());
  expect(letter().value).toMatch(SAMPLE);
});

it('sends the sample letter when only spaces were written', () => {
  fireEvent.change(letter(), { target: { value: '   ' } });
  scrollTo(1);
  expect(letter().value).toMatch(SAMPLE);
});
