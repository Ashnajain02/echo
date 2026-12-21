import { expect, it } from 'vitest';
import { deriveWeatherScene } from '@/components/journal/weather-overlay/types';
import { landingEntry } from '@/data/landingEntry';
import { extractLocalDate } from '@/utils/dateUtils';
import { DEMO_WEATHER } from '../demoWeather';

it.each(DEMO_WEATHER)('$label stays on the day of the sample entry', ({ timestamp }) => {
  expect(extractLocalDate(timestamp)).toBe(landingEntry.date);
});

it.each([
  ['Rain and clouds', 'thunder', 'day'],
  ['Sunrise', 'clear', 'sunrise'],
  ['Sun', 'clear', 'day'],
  ['Snow', 'snow', 'day'],
  ['Heavy clouds', 'cloudy', 'day'],
  ['Sunset with clouds', 'partly-cloudy', 'sunset'],
  ['Night', 'clear', 'night'],
])('%s draws the %s scene in the light of %s', (label, category, timeOfDay) => {
  const { description, timestamp } = DEMO_WEATHER.find((weather) => weather.label === label)!;
  expect(deriveWeatherScene({ ...landingEntry.weather, description }, timestamp)).toMatchObject({ category, timeOfDay });
});
