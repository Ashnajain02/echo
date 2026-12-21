import React from 'react';
import { useTheme } from 'next-themes';
import type { TemperatureUnit } from '@/types';
import { Segmented } from '@/components/ui/segmented';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { trackEvent } from '@/lib/analytics';
import { SettingsGroup, SettingsRow, SwitchRow } from './SettingsList';

const THEMES = [
  { value: 'light', label: 'Day' },
  { value: 'dark', label: 'Evening' },
  { value: 'system', label: 'Auto' },
];

const TEMPERATURE_UNITS: { value: TemperatureUnit; label: string }[] = [
  { value: 'celsius', label: '°C' },
  { value: 'fahrenheit', label: '°F' },
];

export const ReadingSettings: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { preferences, updatePreferences, isLocked } = useUserPreferences();

  return (
    <SettingsGroup title="Reading">
      <SettingsRow label="Colors" description="Auto follows this device.">
        <Segmented label="Colors" value={theme} options={THEMES} onChange={setTheme} />
      </SettingsRow>
      <SwitchRow
        label="Weather effects"
        description="Show the snow, rain or sun behind each entry."
        checked={!preferences?.disable_weather_effects}
        onChange={(checked) => {
          updatePreferences({ disable_weather_effects: !checked });
          trackEvent('weather_effects_setting_changed', { enabled: checked });
        }}
        disabled={isLocked}
      />
      <SwitchRow
        label="Hide the text until the song plays"
        description="For entries with a song attached."
        checked={!preferences?.disable_song_blur}
        onChange={(checked) => updatePreferences({ disable_song_blur: !checked })}
        disabled={isLocked}
      />
      <SettingsRow label="Temperature">
        <Segmented
          label="Temperature"
          value={preferences?.temperature_unit === 'celsius' ? 'celsius' : 'fahrenheit'}
          options={TEMPERATURE_UNITS}
          onChange={(unit) => updatePreferences({ temperature_unit: unit })}
          disabled={isLocked}
        />
      </SettingsRow>
    </SettingsGroup>
  );
};
