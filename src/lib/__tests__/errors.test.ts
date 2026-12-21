import { expect, it } from 'vitest';
import { getErrorMessage } from '@/lib/errors';

it('shows messages written for people', () => {
  expect(getErrorMessage(new Error('Current password is incorrect'), 'Failed')).toBe('Current password is incorrect');
  expect(getErrorMessage('Nope', 'Failed')).toBe('Nope');
});

it('hides technical ones', () => {
  expect(getErrorMessage({ message: 'violates constraint "x"', code: '23514', details: null, hint: null }, 'Failed')).toBe('Failed');
  expect(getErrorMessage(new TypeError('Failed to fetch'), 'Failed')).toBe('Failed');
  expect(getErrorMessage(undefined, 'Failed')).toBe('Failed');
});
