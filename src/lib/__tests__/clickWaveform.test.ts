import { expect, it } from 'vitest';
import { renderClickWaveform } from '../clickWaveform';

it.each([44100, 48000])('is a clean click at %i samples a second', (sampleRate) => {
  const click = renderClickWaveform(sampleRate);
  const peak = Math.max(...click.map(Math.abs));
  expect(peak).toBeGreaterThan(0.9);
  expect(peak).toBeLessThan(1.1);
  // Ending anywhere but near silence would add a pop.
  expect(Math.abs(click[click.length - 1])).toBeLessThan(0.01);
});
