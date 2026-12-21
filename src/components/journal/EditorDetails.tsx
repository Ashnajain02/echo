import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Mood, MusicTrack, WeatherData } from '@/types';
import { moodLabels } from '@/constants/moods';
import { formatEntryTime } from '@/utils/dateUtils';
import { formatTemperature } from '@/utils/temperature';
import { useTemperatureUnit } from '@/hooks/useTemperatureUnit';
import MoodSelector from '@/components/MoodSelector';
import MusicSection from '@/components/music/MusicSection';

interface EditorDetailsProps {
  timestamp: string;
  weather: WeatherData | null;
  isLoadingWeather: boolean;
  /** Why the weather couldn't be found. Shown only after someone asks for it. */
  weatherError: string | null;
  onGetWeather: () => void;
  mood: Mood;
  onMoodChange: (mood: Mood) => void;
  track: MusicTrack | undefined;
  onTrackChange: (track: MusicTrack | undefined) => void;
}

const LINK_CLASS = 'min-h-8 underline-offset-4 transition-colors hover:text-foreground hover:underline';

/** The line of details under the date while writing, with each part editable. */
const EditorDetails: React.FC<EditorDetailsProps> = ({
  timestamp,
  weather,
  isLoadingWeather,
  weatherError,
  onGetWeather,
  mood,
  onMoodChange,
  track,
  onTrackChange,
}) => {
  const temperatureUnit = useTemperatureUnit();
  const [isMoodOpen, setIsMoodOpen] = useState(false);
  const [isSongSearchOpen, setIsSongSearchOpen] = useState(false);
  const [askedForWeather, setAskedForWeather] = useState(false);

  const getWeather = () => {
    setAskedForWeather(true);
    onGetWeather();
  };

  return (
    <>
      <div className="detail-line items-center">
        <span>{formatEntryTime(timestamp)}</span>
        {weather?.location?.trim() && <span>{weather.location}</span>}
        <span className="inline-flex items-center">
          {isLoadingWeather ? 'Getting the weather...' : weather ? (
            <>
              {formatTemperature(weather.temperature, temperatureUnit)} {weather.description?.toLowerCase()}
              <button type="button" onClick={getWeather} aria-label="Update the weather" className="-my-2 -mr-2 p-2 hover:text-foreground">
                <RefreshCw className="h-3 w-3" />
              </button>
            </>
          ) : (
            <button type="button" onClick={getWeather} className={LINK_CLASS}>Add weather</button>
          )}
        </span>
        <span>
          <button
            type="button"
            onClick={() => setIsMoodOpen(!isMoodOpen)}
            aria-expanded={isMoodOpen}
            className={LINK_CLASS}
          >
            Mood: {moodLabels[mood]}
          </button>
        </span>
        {!track && (
          <span>
            <button type="button" onClick={() => setIsSongSearchOpen(true)} className={LINK_CLASS}>Add a song</button>
          </span>
        )}
      </div>

      {weatherError && askedForWeather && !isLoadingWeather && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">{weatherError}</p>
      )}

      {isMoodOpen && (
        <MoodSelector
          className="mt-4"
          selectedMood={mood}
          onChange={(next) => {
            onMoodChange(next);
            setIsMoodOpen(false);
          }}
        />
      )}

      <MusicSection
        selectedTrack={track}
        onTrackSelect={onTrackChange}
        isSearchOpen={isSongSearchOpen}
        onSearchClose={() => setIsSongSearchOpen(false)}
      />
    </>
  );
};

export default EditorDetails;
