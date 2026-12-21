import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { trackEvent } from '@/lib/analytics';

export const WeatherEffectsSettings: React.FC = () => {
  const { preferences, updatePreferences, isLocked } = useUserPreferences();

  const handleToggle = (checked: boolean) => {
    // Switch reads as "Weather effects" (on = show), setting is the inverse.
    updatePreferences({ disable_weather_effects: !checked });
    trackEvent('weather_effects_setting_changed', { enabled: checked });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Weather Effects</CardTitle>
        <CardDescription>
          Control the animated weather (rain, snow, clouds, sun, stars) shown behind your entries
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between rounded-md border p-4">
          <div className="space-y-0.5 flex-1 mr-4">
            <Label htmlFor="weather-effects" className="font-medium">
              Show weather effects
            </Label>
            <p className="text-sm text-muted-foreground">
              When enabled, entries display an animated weather overlay matching the recorded
              weather as you scroll through them
            </p>
          </div>
          <Switch
            id="weather-effects"
            checked={!(preferences?.disable_weather_effects ?? false)}
            onCheckedChange={handleToggle}
            disabled={isLocked}
          />
        </div>
      </CardContent>
    </Card>
  );
};
