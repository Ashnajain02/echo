import { CloudFog, CloudLightning, CloudRain, Moon, Snowflake, Sun, Sunset, type LucideIcon } from 'lucide-react';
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

const MORNING = landingEntry.timestamp;
const DUSK = onEntryDay(16, 50);
const NIGHT = onEntryDay(21, 30);

/** The weather visitors can try on the sample entry. It starts with the first. */
export const DEMO_WEATHER: DemoWeather[] = [
  { label: 'Rain', icon: CloudRain, temperature: 12, description: 'light rain', timestamp: MORNING },
  { label: 'Snow', icon: Snowflake, temperature: -1, description: 'light snow', timestamp: MORNING },
  { label: 'Thunderstorm', icon: CloudLightning, temperature: 14, description: 'thunderstorm', timestamp: MORNING },
  { label: 'Fog', icon: CloudFog, temperature: 9, description: 'fog', timestamp: MORNING },
  { label: 'Sun', icon: Sun, temperature: 21, description: 'clear sky', timestamp: MORNING },
  { label: 'Sunset', icon: Sunset, temperature: 17, description: 'clear sky', timestamp: DUSK },
  { label: 'Night', icon: Moon, temperature: 11, description: 'clear sky', timestamp: NIGHT },
];
