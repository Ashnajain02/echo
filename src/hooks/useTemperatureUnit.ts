import { useUserPreferences } from '@/hooks/useUserPreferences';

/**
 * The user's temperature unit, or null if they're signed out or haven't
 * chosen one.
 */
export function useTemperatureUnit() {
  return useUserPreferences().preferences?.temperature_unit ?? null;
}
