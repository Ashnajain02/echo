/** The year a letter waits on the landing page: its days, and the weather that passes behind it. */
import { addDays, addYears, differenceInCalendarDays } from 'date-fns';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { partOf } from './sceneTiming';

/** When each part of the scene plays, from 0 to 1. */
export const TIMING = {
  sample: [0.03, 0.13],
  tuckIn: [0.17, 0.25],
  closeFlap: [0.25, 0.29],
  turnOver: [0.31, 0.38],
  postmark: [0.39, 0.42],
  year: [0.44, 0.78],
  turnBack: [0.8, 0.86],
  openFlap: [0.87, 0.9],
  riseOut: [0.9, 0.97],
} as const satisfies Record<string, readonly [number, number]>;

export function during(progress: number, part: keyof typeof TIMING): number {
  const [start, end] = TIMING[part];
  return partOf(progress, start, end);
}

const scene = (category: WeatherScene['category'], timeOfDay: WeatherScene['timeOfDay'] = 'day'): WeatherScene => ({
  category,
  timeOfDay,
  intensity: category === 'snow' ? 'heavy' : 'moderate',
  moonDay: null,
});

const WINTER = scene('snow');
const SPRING = scene('rain');
const SUMMER = scene('clear');
const AUTUMN = scene('partly-cloudy', 'sunset');
/** Letters arrive early in the morning. */
const ARRIVAL = scene('clear', 'sunrise');

/** By month, from January. */
const SEASONS = [WINTER, WINTER, SPRING, SPRING, SPRING, SUMMER, SUMMER, SUMMER, AUTUMN, AUTUMN, AUTUMN, WINTER];

export const arrivalDate = (writtenOn: Date) => addYears(writtenOn, 1);

export function dayOfWait(writtenOn: Date, progress: number): { date: Date; daysLater: number } {
  const daysLater = Math.round(during(progress, 'year') * differenceInCalendarDays(arrivalDate(writtenOn), writtenOn));
  return { date: addDays(writtenOn, daysLater), daysLater };
}

/** The weather behind the letter: the day it's written, the seasons, then the morning it arrives. */
export function sceneBehindLetter(writtenIn: WeatherScene, writtenOn: Date, progress: number): WeatherScene {
  const yearPassed = during(progress, 'year');
  if (yearPassed === 0) return writtenIn;
  if (yearPassed === 1) return ARRIVAL;
  return SEASONS[dayOfWait(writtenOn, progress).date.getMonth()];
}
