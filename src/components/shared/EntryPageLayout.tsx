import React, { useEffect, useId, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { WeatherData, Mood } from '@/types';
import { deriveWeatherScene } from '@/components/journal/weather-overlay';
import { useFullscreenWeather } from '@/contexts/WeatherOverlayContext';
import { moodLabels } from '@/constants/moods';
import { formatEntryDayName, formatEntryDateWithYear, formatEntryTime, formatFullDate } from '@/utils/dateUtils';
import { formatTemperature } from '@/utils/temperature';

interface EntryPageLayoutProps {
  date: string;         // YYYY-MM-DD
  timestamp?: string;   // ISO string
  /** Shown in place of the date, which then moves to the line above it. */
  title?: string;
  mood?: Mood;
  weather?: WeatherData;
  // Weather overlay — whether it's shown for this entry right now (gated by
  // the account-wide "Weather effects" setting upstream; see Settings).
  // There's no per-entry toggle.
  weatherEnabled?: boolean;
  formatTemperature?: (celsius: number) => string;
  /** Replaces the line of details under the title, for editing them. */
  details?: React.ReactNode;
  children: React.ReactNode;
  /** Reflection, notes and the entry's menu. */
  footer?: React.ReactNode;
  className?: string;
}

const EntryPageLayout: React.FC<EntryPageLayoutProps> = ({
  date,
  timestamp,
  title,
  mood,
  weather,
  weatherEnabled = true,
  formatTemperature: formatTemp = (celsius) => formatTemperature(celsius),
  details,
  children,
  footer,
  className,
}) => {
  const dateSource = timestamp || date;

  const weatherScene = useMemo(
    () => (weather?.description ? deriveWeatherScene(weather, dateSource) : null),
    [weather, dateSource],
  );

  // Register this entry with the fullscreen overlay portal. The portal owns
  // a single shared IntersectionObserver and picks whichever registered
  // entry has the most visible area as the focal one. We just declare
  // "here's my surface and here's my weather" — visibility tracking and
  // tie-breaking live in the context, not here.
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayOwnerId = useId();
  const { setEntry } = useFullscreenWeather();
  useEffect(() => {
    const element = containerRef.current;
    if (!element || !weatherScene || !weatherEnabled) {
      setEntry(overlayOwnerId, null);
      return;
    }
    setEntry(overlayOwnerId, { element, weather: weatherScene });
    return () => setEntry(overlayOwnerId, null);
  }, [overlayOwnerId, setEntry, weatherScene, weatherEnabled]);

  const facts = [
    timestamp && formatEntryTime(timestamp),
    weather?.location?.trim(),
    weather && [formatTemp(weather.temperature), weather.description?.toLowerCase()].filter(Boolean).join(' '),
    mood && (moodLabels[mood] || mood),
  ].filter(Boolean);

  return (
    <motion.article
      ref={containerRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      className={cn("relative z-10", className)}
    >
      <p className="text-sm text-muted-foreground mb-2">
        {title ? formatFullDate(dateSource) : formatEntryDayName(dateSource)}
      </p>
      <h1 className="page-title">{title ?? formatEntryDateWithYear(dateSource)}</h1>
      <div className="mt-3.5">
        {details ?? (
          <p className="detail-line">
            {facts.map((fact) => <span key={fact}>{fact}</span>)}
          </p>
        )}
      </div>

      <div className="mt-8">{children}</div>

      {footer && <div className="mt-9 border-t border-border pt-2">{footer}</div>}
    </motion.article>
  );
};

export default EntryPageLayout;
