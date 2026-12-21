import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JournalEntry, WeatherData } from '@/types';
import { buildDbPayload, mapDbRowToJournalEntry } from '@/utils/journalEntryMapper';
import { getWeatherForLocation } from '@/utils/weatherUtils';

const SUNRISE = '2026-12-21T08:03:00.000Z';
const SUNSET = '2026-12-21T15:52:00.000Z';

const entry = (weather?: WeatherData): JournalEntry => ({
  id: 'e1', content: '<p>hi</p>', date: '2026-12-21', timestamp: '2026-12-21T12:00:00Z',
  mood: 'happy', createdAt: 0, weather,
});

const saveAndLoad = (original: JournalEntry) =>
  mapDbRowToJournalEntry({
    ...buildDbPayload(original, 'encrypted'),
    id: original.id, user_id: 'u1', status: 'published', timezone: null,
    timestamp_started: original.timestamp, created_at: original.timestamp, updated_at: null,
    reflection_question: null, reflection_answer: null,
  });

describe('saving weather with an entry', () => {
  it('keeps the sun times', () => {
    const weather = { temperature: 7, description: 'Overcast', icon: 'cloud', location: 'London', sunrise: SUNRISE, sunset: SUNSET };
    expect(saveAndLoad(entry(weather)).weather).toEqual(weather);
  });

  it('keeps weather that has no sun times', () => {
    const weather = { temperature: 7, description: 'Overcast', icon: 'cloud', location: 'London' };
    expect(saveAndLoad(entry(weather)).weather).toEqual(weather);
  });
});

describe('getWeatherForLocation', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stubWeather = (daily?: object) => vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('open-meteo')
      ? { current: { temperature_2m: 7, weather_code: 61 }, daily }
      : { address: { city: 'London' } },
  })));

  it('returns sun times rounded to the minute', async () => {
    stubWeather({ sunrise: [Date.parse(SUNRISE) / 1000 + 12], sunset: [Date.parse(SUNSET) / 1000 - 9] });
    expect(await getWeatherForLocation(51.5, 0)).toMatchObject({ description: 'Light rain', sunrise: SUNRISE, sunset: SUNSET });
  });

  it('still returns the weather when sun times are missing', async () => {
    stubWeather();
    expect(await getWeatherForLocation(51.5, 0)).toMatchObject({ temperature: 7, sunrise: undefined });
  });
});
