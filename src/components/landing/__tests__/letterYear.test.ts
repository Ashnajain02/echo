import { expect, it } from 'vitest';
import { demoScene, DEMO_WEATHER } from '../demoWeather';
import { arrivalDate, dayOfWait, sceneBehindLetter, TIMING } from '../letterYear';

const WRITTEN_ON = new Date(2026, 11, 23, 15);
const WRITTEN_IN = demoScene(DEMO_WEATHER[0]);
const YEAR_START = TIMING.year[0];
const YEAR_END = TIMING.year[1];

const sceneAt = (progress: number) => sceneBehindLetter(WRITTEN_IN, WRITTEN_ON, progress);

it('keeps the chosen weather until the letter is sent', () => {
  expect(sceneAt(YEAR_START)).toBe(WRITTEN_IN);
});

it('passes through all four seasons in order, starting from the season it is written in', () => {
  const steps = Array.from({ length: 99 }, (_, index) => YEAR_START + ((index + 1) / 100) * (YEAR_END - YEAR_START));
  const seasons = steps.map((progress) => sceneAt(progress).category)
    .filter((category, index, all) => category !== all[index - 1]);
  expect(seasons).toEqual(['snow', 'rain', 'clear', 'partly-cloudy', 'snow']);
});

it('arrives at sunrise', () => {
  expect(sceneAt(YEAR_END)).toMatchObject({ category: 'clear', timeOfDay: 'sunrise' });
});

it.each([
  ['a normal year', WRITTEN_ON, 365],
  ['a year with a leap day', new Date(2027, 11, 23), 366],
  ['a leap day', new Date(2028, 1, 29), 365],
])('ends on the arrival date after %s', (_, writtenOn, days) => {
  const { date, daysLater } = dayOfWait(writtenOn, 1);
  expect(daysLater).toBe(days);
  expect(date.toDateString()).toBe(arrivalDate(writtenOn).toDateString());
});
