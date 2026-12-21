import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useUserPreferences } from '@/hooks/useUserPreferences';

export const BlurSettings: React.FC = () => {
  const { preferences, updatePreferences, isLocked } = useUserPreferences();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Content Display</CardTitle>
        <CardDescription>
          Control how journal entries with songs are displayed
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between rounded-md border p-4">
          <div className="space-y-0.5 flex-1 mr-4">
            <Label htmlFor="disable-blur" className="font-medium">
              Always show journal text
            </Label>
            <p className="text-sm text-muted-foreground">
              When enabled, journal entries will be visible without needing to play the attached song first
            </p>
          </div>
          <Switch
            id="disable-blur"
            checked={preferences?.disable_song_blur ?? false}
            onCheckedChange={(checked) => updatePreferences({ disable_song_blur: checked })}
            disabled={isLocked}
          />
        </div>
      </CardContent>
    </Card>
  );
};