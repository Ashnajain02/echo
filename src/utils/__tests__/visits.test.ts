import { expect, it } from 'vitest';
import { mergeVisits } from '@/utils/visits';

const log = (time: string, city: string | null = 'Oakland') => ({
  id: time, visited_at: `2026-12-20T${time}:00Z`, city, region: city && 'California', country: city && 'United States',
});

it('shows repeated logs of one visit once, dated when it started', () => {
  const visits = mergeVisits([log('18:00'), log('10:40'), log('10:20', null), log('10:05'), log('10:00', null)]);
  expect(visits.map((v) => [v.visited_at.slice(11, 16), v.city])).toEqual([['18:00', 'Oakland'], ['10:00', 'Oakland']]);
});

it('never hides a visit from another place', () => {
  expect(mergeVisits([log('10:05', 'Paris'), log('10:00')])).toHaveLength(2);
});

it('handles no visits', () => {
  expect(mergeVisits([])).toEqual([]);
});
