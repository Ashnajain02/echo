import { describe, expect, it } from 'vitest';
import { deriveWeatherScene, isNightPage, weatherSceneKey } from '@/components/journal/weather-overlay';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { deriveMoonDay } from '@/components/journal/weather-overlay/types';
import { WEATHER_CODE_MAP } from '@/utils/weatherUtils';
import type { WeatherData } from '@/types';

const NOON = '2026-01-15T12:00:00';
const NIGHT = '2026-01-15T22:00:00';

const weather = (description: string, sun: Pick<WeatherData, 'sunrise' | 'sunset'> = {}): WeatherData =>
  ({ temperature: 10, description, icon: '', location: '', ...sun });

const look = (description: string) => {
  const { category, intensity } = deriveWeatherScene(weather(description), NOON);
  return `${category} ${intensity}`;
};

describe('deriveWeatherScene', () => {
  it.each([
    [0, 'clear moderate'],
    [1, 'clear moderate'],
    [2, 'partly-cloudy moderate'],
    [3, 'cloudy moderate'],
    [45, 'fog moderate'],
    [51, 'drizzle light'],
    [53, 'drizzle moderate'],
    [55, 'drizzle heavy'],
    [56, 'sleet light'],
    [57, 'sleet heavy'],
    [61, 'rain light'],
    [63, 'rain moderate'],
    [65, 'rain heavy'],
    [66, 'sleet light'],
    [67, 'sleet heavy'],
    [71, 'snow light'],
    [73, 'snow moderate'],
    [75, 'snow heavy'],
    [77, 'snow moderate'],
    [80, 'rain light'],
    [81, 'rain moderate'],
    [82, 'rain heavy'],
    [85, 'snow light'],
    [86, 'snow heavy'],
    [95, 'thunder moderate'],
    [96, 'thunder moderate'],
  ])('shows weather code %i as %s', (code, expected) => {
    expect(look(WEATHER_CODE_MAP[code].description)).toBe(expected);
  });

  it.each([
    // Saved on entries before strength was recorded
    ['Rain', 'rain moderate'],
    ['Snow showers', 'snow moderate'],
    ['Freezing Drizzle', 'sleet moderate'],
    // OpenWeatherMap wording, on the oldest entries
    ['few clouds', 'partly-cloudy moderate'],
    ['broken clouds', 'cloudy moderate'],
    ['light intensity drizzle', 'drizzle light'],
    ['heavy intensity rain', 'rain heavy'],
    ['light rain and snow', 'sleet light'],
    ['thunderstorm with light rain', 'thunder moderate'],
    ['mist', 'fog moderate'],
  ])('shows saved text "%s" as %s', (description, expected) => {
    expect(look(description)).toBe(expected);
  });

  it('has a moon on clear and cloudy nights, but not behind rain', () => {
    expect(deriveWeatherScene(weather('Clear sky'), NIGHT).moonDay).not.toBeNull();
    expect(deriveWeatherScene(weather('Partly cloudy'), NIGHT).moonDay).not.toBeNull();
    expect(deriveWeatherScene(weather('Clear sky'), NOON).moonDay).toBeNull();
    expect(deriveWeatherScene(weather('Overcast'), NIGHT).moonDay).not.toBeNull();
    expect(deriveWeatherScene(weather('Light rain'), NIGHT).moonDay).toBeNull();
  });

  it('gives different strengths different keys', () => {
    const key = (description: string) => weatherSceneKey(deriveWeatherScene(weather(description), NOON));
    expect(key('Light rain')).not.toBe(key('Heavy rain'));
    expect(key('Rain')).toBe(key('Rain showers'));
  });
});

describe('deriveMoonDay', () => {
  // Published dates of real moons (UTC).
  it.each([
    ['new, solar eclipse', '2017-08-21T18:30:00Z', 0],
    ['new, solar eclipse', '2024-04-08T18:21:00Z', 0],
    ['full, lunar eclipse', '2018-07-27T20:20:00Z', 15],
    ['full, lunar eclipse', '2022-11-08T11:02:00Z', 15],
    ['full, lunar eclipse', '2025-03-14T06:55:00Z', 15],
  ])('is within a day of a %s moon on %s', (_, date, expected) => {
    const off = Math.abs(deriveMoonDay(Date.parse(date)) - expected);
    expect(Math.min(off, 30 - off)).toBeLessThanOrEqual(1);
  });
});

describe('time of day', () => {
  const timeOfDay = (date: string, sun?: Pick<WeatherData, 'sunrise' | 'sunset'>) =>
    deriveWeatherScene(weather('Clear sky', sun), date).timeOfDay;

  // London in December: up at 08:03, down at 15:52.
  const winter = { sunrise: '2026-12-21T08:03:00Z', sunset: '2026-12-21T15:52:00Z' };

  it.each([
    ['2026-12-21T02:00:00Z', 'night'],
    ['2026-12-21T07:32:00Z', 'night'],
    ['2026-12-21T07:33:00Z', 'sunrise'],
    ['2026-12-21T09:02:00Z', 'sunrise'],
    ['2026-12-21T09:03:00Z', 'day'],
    ['2026-12-21T14:51:00Z', 'day'],
    ['2026-12-21T14:52:00Z', 'sunset'],
    ['2026-12-21T16:21:00Z', 'sunset'],
    ['2026-12-21T16:22:00Z', 'night'],
    ['2026-12-21T17:00:00Z', 'night'],
  ])('follows the winter sun at %s: %s', (date, expected) => {
    expect(timeOfDay(date, winter)).toBe(expected);
  });

  it('is still day on a summer evening', () => {
    const summer = { sunrise: '2026-06-21T03:43:00Z', sunset: '2026-06-21T20:21:00Z' };
    expect(timeOfDay('2026-06-21T18:30:00Z', summer)).toBe('day');
  });

  it("uses the next day's sun for an entry begun just before midnight", () => {
    expect(timeOfDay('2026-12-20T23:50:00Z', winter)).toBe('night');
    expect(timeOfDay('2026-12-20T12:00:00Z', winter)).toBe('day');
  });

  it('reads database timestamps with an offset', () => {
    const stored = { sunrise: '2026-12-21T08:03:00+00:00', sunset: '2026-12-21T15:52:00+00:00' };
    expect(timeOfDay('2026-12-21T17:00:00+00:00', stored)).toBe('night');
  });

  it('is night all day when the sun never rises', () => {
    const polarNight = { sunrise: '2026-12-20T23:00:00Z', sunset: '2026-12-20T23:00:00Z' };
    expect(timeOfDay('2026-12-21T11:00:00Z', polarNight)).toBe('night');
  });

  it('is day all night when the sun never sets', () => {
    const midnightSun = { sunrise: '2026-12-20T11:00:00Z', sunset: '2026-12-21T11:00:00Z' };
    expect(timeOfDay('2026-12-21T00:00:00Z', midnightSun)).toBe('day');
  });

  it.each([
    ['2026-01-15T04:59:00', 'night'],
    ['2026-01-15T05:00:00', 'day'],
    ['2026-01-15T16:00:00', 'sunset'],
    ['2026-01-15T20:00:00', 'night'],
  ])('uses fixed hours without sun times, at %s: %s', (date, expected) => {
    expect(timeOfDay(date)).toBe(expected);
  });

  it('ignores sun times from another part of the year', () => {
    expect(timeOfDay('2026-06-21T17:30:00', winter)).toBe('sunset');
  });
});

describe('isNightPage', () => {
  const night = (category: WeatherScene['category']): WeatherScene =>
    ({ category, timeOfDay: 'night', intensity: 'moderate', moonDay: 11 });

  it.each(['clear', 'partly-cloudy', 'cloudy'] as const)('turns a %s night on day paper to sky', category => {
    expect(isNightPage(night(category), 'paper')).toBe(true);
  });

  it.each(['rain', 'snow', 'fog', 'thunder'] as const)('keeps the paper for a %s night', category => {
    expect(isNightPage(night(category), 'paper')).toBe(false);
  });

  it('leaves evening colors as they are', () => {
    expect(isNightPage(night('clear'), 'evening')).toBe(false);
  });

  it.each(['sunrise', 'day', 'sunset'] as const)('stays off at %s', timeOfDay => {
    expect(isNightPage({ ...night('clear'), timeOfDay }, 'paper')).toBe(false);
  });
});
