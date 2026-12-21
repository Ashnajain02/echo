import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { DEMO_WEATHER, type DemoWeather } from './demoWeather';

/** A handwritten nudge with an arrow down to the picker. */
const TryItHint: React.FC<{ isHidden: boolean }> = ({ isHidden }) => (
  <motion.p
    animate={{ opacity: isHidden ? 0 : 1, y: isHidden ? 0 : [0, 4, 0] }}
    transition={isHidden ? { duration: 0.3 } : { y: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } }}
    aria-hidden="true"
    className="pointer-events-none flex items-end justify-center gap-1.5 pb-1.5 font-script text-2xl leading-none text-primary"
  >
    try the weather
    <svg viewBox="0 0 24 26" className="-mb-2 h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 5c9-3 16 3 14 17" />
      <path d="M11 17.5l5 5 4-6" />
    </svg>
  </motion.p>
);

interface WeatherPickerProps {
  value: DemoWeather;
  onChange: (weather: DemoWeather) => void;
}

/** Changes the weather behind the page. */
const WeatherPicker: React.FC<WeatherPickerProps> = ({ value, onChange }) => {
  const [hasTried, setHasTried] = useState(false);

  return (
    <>
      <TryItHint isHidden={hasTried} />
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
