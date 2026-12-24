import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import TryItHint from './TryItHint';
import { DEMO_WEATHER, type DemoWeather } from './demoWeather';

interface WeatherPickerProps {
  value: DemoWeather;
  onChange: (weather: DemoWeather) => void;
}

/** Changes the weather behind the page. */
const WeatherPicker: React.FC<WeatherPickerProps> = ({ value, onChange }) => {
  const [hasTried, setHasTried] = useState(false);

  return (
    <>
      <TryItHint isHidden={hasTried}>try the weather</TryItHint>
      <div
        role="group"
        aria-label="Try the weather"
        className="mx-auto flex w-fit rounded-full border border-input bg-background/80 p-1 backdrop-blur-md"
      >
        {DEMO_WEATHER.map((weather) => {
          const Icon = weather.icon;
          return (
            <button
              key={weather.label}
              type="button"
              aria-label={weather.label}
              title={weather.label}
              aria-pressed={weather === value}
              onClick={() => {
                onChange(weather);
                setHasTried(true);
              }}
              className={cn(
                'flex h-10 w-[min(2.75rem,calc((100vw-3.5rem)/7))] items-center justify-center rounded-full transition-colors',
                weather === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-[1.125rem] w-[1.125rem]" strokeWidth={1.6} />
            </button>
          );
        })}
      </div>
    </>
  );
};

export default WeatherPicker;
