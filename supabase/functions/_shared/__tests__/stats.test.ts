import { describe, expect, it } from 'vitest';
import { getStreaks, toLocalTime } from '../localTime';
import { parseQuestions } from '../reflection';
import { computeStats, type StatsEntry } from '../stats';

const entry = (timestamp_started: string, values: Partial<StatsEntry> = {}): StatsEntry => ({
  timestamp_started, timezone: 'America/New_York', mood: 'happy',
  weather_temperature: null, weather_description: null, weather_location: null,
  spotify_track_name: null, spotify_track_artist: null, spotify_track_album: null, spotify_track_image: null,
  reflection_question: null, reflection_answer: null, ...values,
});

describe('local time', () => {
  it('uses the timezone the entry was written in', () => {
    expect(toLocalTime('2026-03-24T02:30:00Z', 'America/New_York')).toMatchObject({ date: '2026-03-23', hour: 22, weekday: 1 });
    expect(toLocalTime('2026-03-24T04:30:00Z', 'America/New_York').hour).toBe(0);
    expect(toLocalTime('2026-03-24T02:30:00Z', 'Not/AZone').date).toBe('2026-03-24');
    expect(toLocalTime('2026-03-24T02:30:00Z', null).date).toBe('2026-03-24');
  });

  it('counts streaks', () => {
    const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-07', '2026-03-08', '2026-03-08'];
    expect(getStreaks(days, '2026-03-08')).toEqual({ current: 2, longest: 3 });
    expect(getStreaks(days, '2026-03-09').current).toBe(2);
    expect(getStreaks(days, '2026-03-10').current).toBe(0);
    expect(getStreaks([], '2026-03-10')).toEqual({ current: 0, longest: 0 });
  });
});

describe('computeStats', () => {
  const now = Date.parse('2026-03-24T03:00:00Z'); // 11 PM on the 23rd in New York

  it('counts days where the user was, not in UTC', () => {
    const stats = computeStats([entry('2026-03-24T02:30:00Z'), entry('2026-03-23T02:30:00Z')], [], [], now);
    expect(stats.streaks).toEqual({ current: 2, longest: 2 });
    expect(stats.timePatterns.favoriteHour).toEqual({ hour: '10 PM', count: 2 });
    expect(stats.activity).toMatchObject({ entriesThisMonth: 2, totalDaysJournaled: 2, avgEntriesPerWeek: 2 });
    expect(stats.writing.totalWords).toBeNull();
    expect(stats.habits).toBeNull();
  });

  it('includes a freezing zero in the average temperature', () => {
    const at = (weather_temperature: number) => entry('2026-03-24T02:30:00Z', { weather_temperature, weather_description: 'Snow' });
    expect(computeStats([at(0), at(10)], [], [], now).weather.averageTemperatureCelsius).toBe(5);
  });

  it('counts an artist named like a built-in property', () => {
    const song = entry('2026-03-24T02:30:00Z', { spotify_track_name: 'x', spotify_track_artist: 'constructor' });
    expect(computeStats([song], [], [], now).music.topArtist).toEqual({ artist: 'constructor', count: 1 });
  });

  it('finds the best habit streak', () => {
    const completions = ['2026-03-22', '2026-03-23'].map((completed_date) => ({ habit_id: 'h1', completed_date }));
    const habits = [{ id: 'h2', name: 'Run' }, { id: 'h1', name: 'Read' }];
    expect(computeStats([entry('2026-03-24T02:30:00Z')], habits, completions, now).habits)
      .toEqual({ activeHabits: 2, bestHabitStreak: { name: 'Read', streak: 2 } });
  });
});

describe('parseQuestions', () => {
  it('reads a list, with or without a code block', () => {
    expect(parseQuestions('["Who was there?"]')).toEqual(['Who was there?']);
    expect(parseQuestions('```json\n["Who was there?"]\n```')).toEqual(['Who was there?']);
  });

  it('rejects a reply it cannot use', () => {
    expect(() => parseQuestions('')).toThrow();
    expect(() => parseQuestions('[]')).toThrow();
    expect(() => parseQuestions('["Who was there?", "What did')).toThrow();
    expect(() => parseQuestions("I can't help with that.")).toThrow();
    expect(parseQuestions('Who was there?')).toEqual(['Who was there?']);
  });
});
