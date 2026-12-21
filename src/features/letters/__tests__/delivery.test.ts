import { beforeEach, expect, it, vi } from 'vitest';
import { arrivalLabel, deliveryDate } from '../delivery';

beforeEach(() => { vi.stubEnv('DEV', false); });

const EVENING = new Date(2026, 7, 31, 21, 30);

it.each([
  ['1d', new Date(2026, 8, 1, 6)],
  ['1m', new Date(2026, 8, 30, 6)], // September has no 31st.
  ['6m', new Date(2027, 1, 28, 6)],
  ['1y', new Date(2027, 7, 31, 6)],
])('delivers a letter in %s, in the morning', (delay, expected) => {
  expect(deliveryDate(delay, EVENING)).toBe(expected.toISOString());
});

it('says when a letter arrives', () => {
  const at = (...date: [number, number, number, number]) => new Date(...date).toISOString();
  expect(arrivalLabel(at(2026, 7, 28, 6), EVENING)).toBe('Arrived');
  expect(arrivalLabel(at(2026, 7, 31, 23), EVENING)).toBe('Arrives today');
  expect(arrivalLabel(at(2026, 8, 1, 6), EVENING)).toBe('Arrives tomorrow');
  expect(arrivalLabel(at(2027, 1, 28, 6), EVENING)).toBe('Arrives February 28, 2027');
});
