import { WeatherData } from "@/types";
import { logger } from "@/lib/logger";

/**
 * Gets the current user location using the Geolocation API
 * @returns A promise resolving to the user's coordinates
 */
export const getUserLocation = (): Promise<GeolocationCoordinates> => {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported by your browser"));
      return;
    }
    
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve(position.coords);
      },
      (error) => {
        let errorMsg = "Location access denied";
        
        switch(error.code) {
          case error.PERMISSION_DENIED:
            errorMsg = "You denied permission to access your location";
            break;
          case error.POSITION_UNAVAILABLE:
            errorMsg = "Location information is unavailable";
            break;
          case error.TIMEOUT:
            errorMsg = "The request to get your location timed out";
            break;
          default:
            errorMsg = "An unknown error occurred";
        }
        reject(new Error(errorMsg));
      },
      {
        // City-level is enough for weather, and is quicker and less likely to time out.
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  });
};

/**
 * Get the location name from coordinates using OpenStreetMap's Nominatim API
 * @param lat Latitude
 * @param lon Longitude
 * @returns A string representing the location name
 */
export const getLocationNameFromCoordinates = async (lat: number, lon: number): Promise<string | null> => {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,
    );
    
    if (!response.ok) {
      throw new Error(`Failed to get location: ${response.status}`);
    }
    
    const data = await response.json();
    
    // Extract the most relevant location name
    // Prioritize city/town name, fall back to other address components
    const address = data.address;
    const locationName = 
      address.city || 
      address.town || 
      address.village || 
      address.suburb || 
      address.county ||
      address.state;
    
    if (locationName) {
      const region = address.state || address.country_code?.toUpperCase();
      return region && region !== locationName ? `${locationName}, ${region}` : locationName;
    } else {
      return data.display_name.split(',').slice(0, 2).join(',');
    }
  } catch (error) {
    logger.warn('weatherUtils', 'failed to get location name:', error);
    return null;
  }
};

/**
 * Rounded to the minute: precise sun times would give away where someone was
 * more closely than the city name saved beside them.
 */
const toIsoMinute = (unixSeconds: number | undefined): string | undefined =>
  unixSeconds === undefined ? undefined : new Date(Math.round(unixSeconds / 60) * 60_000).toISOString();

/**
 * Fetch weather data for the given coordinates
 * Fetches weather and location name in parallel for better performance
 */
export const getWeatherForLocation = async (latitude: number, longitude: number): Promise<WeatherData> => {
  // About a kilometre. Enough for weather, and other services don't need to know
  // exactly where someone is.
  const lat = Number(latitude.toFixed(2));
  const lon = Number(longitude.toFixed(2));

  // Fetch weather and location name in parallel
  const [weatherResult, locationName] = await Promise.all([
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&temperature_unit=celsius` +
      '&daily=sunrise,sunset&forecast_days=1&timezone=auto&timeformat=unixtime'
    ).then(async (res) => {
      if (!res.ok) throw new Error("Couldn't get the weather. Please try again.");
      return res.json();
    }),
    // Location fetch is non-critical — gracefully return null on failure
    getLocationNameFromCoordinates(lat, lon).catch((err) => {
      logger.warn('weatherUtils', 'continuing without a location name:', err);
      return null;
    })
  ]);

  const { description, icon } = mapWeatherCode(weatherResult.current.weather_code);

  return {
    temperature: weatherResult.current.temperature_2m,
    description,
    icon,
    location: locationName || '',
    sunrise: toIsoMinute(weatherResult.daily?.sunrise?.[0]),
    sunset: toIsoMinute(weatherResult.daily?.sunset?.[0]),
  };
};

/**
 * Maps Open-Meteo weather codes to descriptions and icons.
 * https://open-meteo.com/en/docs
 */
export const WEATHER_CODE_MAP: Record<number, { description: string; icon: string }> = {
  0:  { description: 'Clear sky',              icon: 'cloud-sun' },
  1:  { description: 'Mainly clear',           icon: 'cloud-sun' },
  2:  { description: 'Partly cloudy',          icon: 'cloud' },
  3:  { description: 'Overcast',               icon: 'cloud' },
  45: { description: 'Fog',                    icon: 'cloud' },
  48: { description: 'Fog',                    icon: 'cloud' },
  51: { description: 'Light drizzle',          icon: 'droplet' },
  53: { description: 'Drizzle',                icon: 'droplet' },
  55: { description: 'Heavy drizzle',          icon: 'droplet' },
  56: { description: 'Light freezing drizzle', icon: 'thermometer-snowflake' },
  57: { description: 'Heavy freezing drizzle', icon: 'thermometer-snowflake' },
  61: { description: 'Light rain',             icon: 'cloud-rain' },
  63: { description: 'Rain',                   icon: 'cloud-rain' },
  65: { description: 'Heavy rain',             icon: 'cloud-rain' },
  66: { description: 'Light freezing rain',    icon: 'cloud-rain' },
  67: { description: 'Heavy freezing rain',    icon: 'cloud-rain' },
  71: { description: 'Light snow',             icon: 'thermometer-snowflake' },
  73: { description: 'Snow',                   icon: 'thermometer-snowflake' },
  75: { description: 'Heavy snow',             icon: 'thermometer-snowflake' },
  77: { description: 'Snow grains',            icon: 'thermometer-snowflake' },
  80: { description: 'Light rain showers',     icon: 'cloud-rain' },
  81: { description: 'Rain showers',           icon: 'cloud-rain' },
  82: { description: 'Heavy rain showers',     icon: 'cloud-rain' },
  85: { description: 'Light snow showers',     icon: 'thermometer-snowflake' },
  86: { description: 'Heavy snow showers',     icon: 'thermometer-snowflake' },
  95: { description: 'Thunderstorm',           icon: 'cloud-lightning' },
  96: { description: 'Thunderstorm with hail', icon: 'cloud-lightning' },
  99: { description: 'Thunderstorm with hail', icon: 'cloud-lightning' },
};

const mapWeatherCode = (weatherCode: number): { description: string; icon: string } => {
  return WEATHER_CODE_MAP[weatherCode] ?? { description: 'Unknown', icon: 'cloud' };
};
