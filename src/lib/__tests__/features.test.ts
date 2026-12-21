import { afterEach, expect, it } from 'vitest';
import { planIncludes, REQUIRED_PLAN } from '@/lib/features';

const today = { ...REQUIRED_PLAN };
afterEach(() => { Object.assign(REQUIRED_PLAN, today); });

it('gives everyone letters while they are free', () => {
  expect(planIncludes('free', 'letters')).toBe(true);
});

it('keeps letters for paid users once they need a plan', () => {
  REQUIRED_PLAN.letters = 'paid';
  expect(planIncludes('free', 'letters')).toBe(false);
  expect(planIncludes('paid', 'letters')).toBe(true);
});
