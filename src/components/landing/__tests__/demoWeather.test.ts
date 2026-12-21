import { expect, it } from 'vitest';
import { deriveTimeOfDay } from '@/components/journal/weather-overlay/types';
import { landingEntry } from '@/data/landingEntry';
import { extractLocalDate } from '@/utils/dateUtils';
import { DEMO_WEATHER } from '../demoWeather';

it.each(DEMO_WEATHER)('$label stays on the day of the sample entry', ({ timestamp }) => {
  expect(extractLocalDate(timestamp)).toBe(landingEntry.date);
});

it.each([['Rain', 'day'], ['Sun', 'day'], ['Sunset', 'sunset'], ['Night', 'night']])('%s has the light of %s', (label, light) => {
  const { timestamp } = DEMO_WEATHER.find((weather) => weather.label === label)!;
  expect(deriveTimeOfDay(Date.parse(timestamp), landingEntry.weather)).toBe(light);
});
