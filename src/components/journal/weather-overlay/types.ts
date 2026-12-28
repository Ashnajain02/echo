import type { WeatherData } from '@/types';

export type WeatherCategory =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'thunder'
  | 'sleet'
  | 'snow';
export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';

export type Intensity = 'light' | 'moderate' | 'heavy';

/** The page's colors behind the weather: day paper, or evening's lamplight. */
export type Palette = 'paper' | 'evening';

/** On day paper, clear and cloudy nights turn the whole page to night sky. */
export type NightPageCategory = Extract<WeatherCategory, 'clear' | 'partly-cloudy' | 'cloudy'>;
const NIGHT_PAGE_CATEGORIES: WeatherCategory[] = ['clear', 'partly-cloudy', 'cloudy'];

/** Everything that decides which weather is drawn behind an entry. */
export interface WeatherScene {
  category: WeatherCategory;
  timeOfDay: TimeOfDay;
  /** Always 'moderate' where strength doesn't change the picture. */
  intensity: Intensity;
  /** 0 = new, 15 = full, up to 29. Null when no moon is drawn. */
  moonDay: number | null;
}

// First match wins, so the more specific conditions come first: "Snow showers"
// must reach snow before "shower" sends it to rain.
const CATEGORY_PATTERNS: [RegExp, WeatherCategory][] = [
  [/thunder/, 'thunder'],
  [/freezing (rain|drizzle)|sleet|ice pellets|hail|rain and snow/, 'sleet'],
  [/snow|blizzard|flurr/, 'snow'],
  [/drizzle/, 'drizzle'],
  [/rain|shower/, 'rain'],
  [/fog|mist|haze|smoke/, 'fog'],
  [/partly|few clouds|scattered clouds/, 'partly-cloudy'],
  [/cloud|overcast/, 'cloudy'],
];

/**
 * Derives weather category from a saved description. New entries use the
 * descriptions in weatherUtils (Open-Meteo); older ones have OpenWeatherMap's.
 */
export function deriveWeatherCategory(description: string): WeatherCategory {
  const lower = description.toLowerCase();
  return CATEGORY_PATTERNS.find(([pattern]) => pattern.test(lower))?.[1] ?? 'clear';
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** The sky colors well before the sun is up, and stays golden for a while after. */
const TWILIGHT_MS = 30 * MINUTE_MS;
const GOLDEN_HOUR_MS = 60 * MINUTE_MS;

/** Past this, saved sun times belong to another part of the year. */
const MAX_DAYS_FROM_SUN_TIMES = 7;

function deriveTimeOfDayFromSun(time: number, sunrise: number, sunset: number): TimeOfDay {
  // Above the polar circles the sun can stay down, or up, all day.
  if (sunset <= sunrise) return 'night';
  if (sunset - sunrise >= DAY_MS) return 'day';

  // Weather fetched just after midnight has the next day's sun, so compare
  // against whichever day is nearest.
  const midday = (sunrise + sunset) / 2;
  const sameDayTime = time - Math.round((time - midday) / DAY_MS) * DAY_MS;

  if (sameDayTime < sunrise - TWILIGHT_MS || sameDayTime >= sunset + TWILIGHT_MS) return 'night';
  if (sameDayTime >= sunset - GOLDEN_HOUR_MS) return 'sunset';
  if (sameDayTime < sunrise + GOLDEN_HOUR_MS) return 'sunrise';
  return 'day';
}

/** For entries without sun times: fixed hours on the reader's clock. */
function deriveTimeOfDayFromClock(time: number): TimeOfDay {
  const hour = new Date(time).getHours();
  if (hour >= 5 && hour < 16) return 'day';
  if (hour >= 16 && hour < 20) return 'sunset';
  return 'night';
}

export function deriveTimeOfDay(time: number, { sunrise, sunset }: Pick<WeatherData, 'sunrise' | 'sunset'>): TimeOfDay {
  if (!sunrise || !sunset) return deriveTimeOfDayFromClock(time);
  const sunriseTime = Date.parse(sunrise);
  const isSameSeason = Math.abs(time - sunriseTime) <= MAX_DAYS_FROM_SUN_TIMES * DAY_MS;
  return isSameSeason
    ? deriveTimeOfDayFromSun(time, sunriseTime, Date.parse(sunset))
    : deriveTimeOfDayFromClock(time);
}

const VARIES_BY_INTENSITY: WeatherCategory[] = ['drizzle', 'rain', 'sleet', 'snow'];

function deriveIntensity(description: string, category: WeatherCategory): Intensity {
  if (!VARIES_BY_INTENSITY.includes(category)) return 'moderate';
  if (/heavy|extreme/i.test(description)) return 'heavy';
  if (/\blight\b/i.test(description)) return 'light';
  return 'moderate';
}

export const MOON_DAYS = 30;
const LUNAR_MONTH_MS = 29.530588853 * DAY_MS;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/**
 * How far through the moon's cycle a moment is: 0 = new, 15 = full, up to 29.
 * Uses the average cycle, which stays within about a day of the real moon.
 */
export function deriveMoonDay(time: number): number {
  const cycles = (time - KNOWN_NEW_MOON) / LUNAR_MONTH_MS;
  return Math.round((cycles - Math.floor(cycles)) * MOON_DAYS) % MOON_DAYS;
}

/** `date` is an ISO timestamp, or a bare YYYY-MM-DD for local midnight. */
const parseLocal = (date: string) => new Date(date.includes('T') ? date : `${date}T00:00:00`).getTime();

export function deriveWeatherScene(weather: WeatherData, date: string): WeatherScene {
  const time = parseLocal(date);
  const category = deriveWeatherCategory(weather.description);
  const timeOfDay = deriveTimeOfDay(time, weather);
  // Behind cloud the moon still shows, as a glow on the night page.
  const showsMoon = timeOfDay === 'night' && NIGHT_PAGE_CATEGORIES.includes(category);
  return {
    category,
    timeOfDay,
    intensity: deriveIntensity(weather.description, category),
    moonDay: showsMoon ? deriveMoonDay(time) : null,
  };
}

export const isNightPage = ({ category, timeOfDay }: WeatherScene, palette: Palette) =>
  palette === 'paper' && timeOfDay === 'night' && NIGHT_PAGE_CATEGORIES.includes(category);

/** Two scenes with the same key look identical. */
export const weatherSceneKey = ({ category, timeOfDay, intensity, moonDay }: WeatherScene) =>
  [category, timeOfDay, intensity, moonDay].join('/');
