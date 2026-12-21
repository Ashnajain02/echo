import { CloudRain, CloudSun, Cloudy, MoonStar, Snowflake, Sun, Sunrise, type LucideIcon } from 'lucide-react';
import { landingEntry, onEntryDay } from '@/data/landingEntry';

export interface DemoWeather {
  label: string;
  icon: LucideIcon;
  /** Celsius. */
  temperature: number;
  description: string;
  /** When the sample entry was written: the hour decides the light. */
  timestamp: string;
}

const DAWN = onEntryDay(6, 55);
const MORNING = landingEntry.timestamp;
const DUSK = onEntryDay(16, 50);
const NIGHT = onEntryDay(21, 30);

/** The weather visitors can try on the sample entry. It starts with the first. */
export const DEMO_WEATHER: DemoWeather[] = [
  { label: 'Rain and clouds', icon: CloudRain, temperature: 14, description: 'thunderstorm', timestamp: MORNING },
  { label: 'Sunrise', icon: Sunrise, temperature: 10, description: 'clear sky', timestamp: DAWN },
  { label: 'Sun', icon: Sun, temperature: 21, description: 'clear sky', timestamp: MORNING },
  { label: 'Snow', icon: Snowflake, temperature: -1, description: 'heavy snow', timestamp: MORNING },
  { label: 'Heavy clouds', icon: Cloudy, temperature: 13, description: 'overcast', timestamp: MORNING },
  { label: 'Sunset with clouds', icon: CloudSun, temperature: 17, description: 'partly cloudy', timestamp: DUSK },
  { label: 'Night', icon: MoonStar, temperature: 11, description: 'clear sky', timestamp: NIGHT },
];
