import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { prepareScene } from '@/components/journal/weather-overlay';
import { useFullscreenWeather } from '@/contexts/WeatherOverlayContext';
import { landingEntry } from '@/data/landingEntry';
import { DEMO_WEATHER, demoScene, type DemoWeather } from './demoWeather';
import LandingEntry from './LandingEntry';
import PublicHeader from './PublicHeader';
import StartWriting from './StartWriting';
import WeatherPicker from './WeatherPicker';

/** The name, with each letter drifting up and down at its own pace. */
const FloatingName: React.FC = () => (
  <h1 aria-label="Echo" className="flex justify-center text-[7rem] leading-none tracking-tight md:text-[10rem] lg:text-[10rem]">
    {[...'Echo'].map((letter, index) => (
      <motion.span
        key={letter}
        aria-hidden="true"
        animate={{ y: [0, -8, 0, 6, 0] }}
        transition={{ duration: 4 + index * 0.6, delay: 1.2 + index * 0.3, repeat: Infinity, ease: 'easeInOut' }}
      >
        {letter}
      </motion.span>
    ))}
  </h1>
);

interface LandingOpeningProps {
  demoWeather: DemoWeather;
  onWeatherChange: (weather: DemoWeather) => void;
}

/** The first screen and the sample entry under it, with the same weather behind both. */
const LandingOpening: React.FC<LandingOpeningProps> = ({ demoWeather, onWeatherChange }) => {
  const openingRef = useRef<HTMLDivElement>(null);
  const { setEntry } = useFullscreenWeather();

  useEffect(() => {
    const element = openingRef.current;
    if (!element) return;
    setEntry(landingEntry.id, { element, weather: demoScene(demoWeather) });
  }, [demoWeather, setEntry]);

  useEffect(() => () => setEntry(landingEntry.id, null), [setEntry]);

  // So picking Night doesn't stall while its moon is painted.
  useEffect(() => DEMO_WEATHER.forEach(weather => prepareScene(demoScene(weather))), []);

  return (
    <div ref={openingRef}>
      {/* Shorter than the screen, so the entry shows below it. */}
      <div className="flex min-h-[86svh] flex-col pb-14">
        <PublicHeader />
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="flex flex-1 flex-col items-center justify-center px-6 pb-10 text-center"
        >
          <FloatingName />
          <p className="mb-9 mt-5 max-w-[21rem] text-balance text-lg leading-relaxed md:max-w-md md:text-xl md:leading-relaxed">
            a journaling experience
          </p>
          <StartWriting />
        </motion.section>
        <WeatherPicker value={demoWeather} onChange={onWeatherChange} />
      </div>

      <LandingEntry demoWeather={demoWeather} />
    </div>
  );
};

export default LandingOpening;
