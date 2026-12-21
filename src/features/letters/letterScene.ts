import { createContext, useContext } from 'react';
import type { JournalEntry } from '@/types';
import { deriveWeatherScene, type WeatherScene } from '@/components/journal/weather-overlay';

/** The weather an entry was written in, or null if it has none. */
export const sceneOf = (entry: Pick<JournalEntry, 'weather' | 'timestamp' | 'date'> | undefined): WeatherScene | null =>
  entry?.weather?.description ? deriveWeatherScene(entry.weather, entry.timestamp || entry.date) : null;

/** The weather of the entry being written, for the stamp on a letter inside its editor. */
const LetterSceneContext = createContext<WeatherScene | null>(null);

export const LetterSceneProvider = LetterSceneContext.Provider;
export const useLetterScene = () => useContext(LetterSceneContext);
