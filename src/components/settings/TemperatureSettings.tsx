
import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useUserPreferences } from '@/hooks/useUserPreferences';

export const TemperatureSettings: React.FC = () => {
  const { preferences, updatePreferences, isLocked } = useUserPreferences();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Temperature Units</CardTitle>
        <CardDescription>
          Choose your preferred temperature unit for weather displays
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between space-x-2">
          <Label htmlFor="temperature-unit" className="flex-1">
            Use Celsius (°C) instead of Fahrenheit (°F)
          </Label>
          <Switch
            id="temperature-unit"
            checked={preferences?.temperature_unit === 'celsius'}
            onCheckedChange={(checked) => updatePreferences({ temperature_unit: checked ? 'celsius' : 'fahrenheit' })}
            disabled={isLocked}
          />
        </div>
      </CardContent>
    </Card>
  );
};
