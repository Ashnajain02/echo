import { useState, useEffect, useCallback, useRef } from 'react';
import { WeatherData } from '@/types';
import { getUserLocation, getWeatherForLocation } from '@/utils/weatherUtils';
import { getErrorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger';

interface UseWeatherDataOptions {
  /** Off when editing an old entry: today's weather doesn't belong on it. */
  autoFetch?: boolean;
}

export function useWeatherData(
  initialWeather: WeatherData | null = null,
  { autoFetch = true }: UseWeatherDataOptions = {},
) {
  const [weatherData, setWeatherData] = useState<WeatherData | null>(initialWeather);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Guards against overlapping fetches when handleGetWeather is called
  // both by the auto-fetch effect and manually by the consumer.
  const fetchInProgress = useRef(false);
  // Tracks whether we've already kicked off the initial auto-fetch.
  // Prevents the dep-driven effect from re-firing when its own state updates.
  const didAutoFetch = useRef(false);

  const handleGetWeather = useCallback(async () => {
    if (fetchInProgress.current) return;
    fetchInProgress.current = true;

    setIsLoadingWeather(true);
    setLocationError(null);

    try {
      const coords = await getUserLocation();
      const data = await getWeatherForLocation(coords.latitude, coords.longitude);
      setWeatherData(data);
    } catch (error) {
      // Leave the weather empty. Another city's weather would be wrong, and it
      // would be saved with the entry.
      logger.warn('useWeatherData', 'failed to fetch weather:', error);
      setLocationError(getErrorMessage(error, "Couldn't get the weather."));
    } finally {
      setIsLoadingWeather(false);
      fetchInProgress.current = false;
    }
  }, []);

  // Auto-fetch on mount when no initial data was provided.
  // Runs exactly once thanks to the didAutoFetch ref — including state we
  // ourselves set in dependencies (weatherData / isLoadingWeather) would
  // otherwise re-trigger this effect on every transition.
  useEffect(() => {
    if (!autoFetch || didAutoFetch.current || weatherData) return;
    didAutoFetch.current = true;
    handleGetWeather();
  }, [autoFetch, weatherData, handleGetWeather]);

  return {
    weatherData,
    setWeatherData,
    isLoadingWeather,
    locationError,
    handleGetWeather,
  };
}
