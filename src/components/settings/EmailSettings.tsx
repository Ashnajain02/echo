import React from 'react';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { SettingsGroup, SwitchRow } from './SettingsList';

export const EmailSettings: React.FC = () => {
  const { preferences, updatePreferences, isLocked } = useUserPreferences();

  return (
    <SettingsGroup title="Emails">
      <SwitchRow
        label="When a letter arrives"
        description="The email never shows what you wrote."
        checked={preferences?.email_letters ?? false}
        onChange={(checked) => updatePreferences({ email_letters: checked })}
        disabled={isLocked}
      />
      <SwitchRow
        label="A year ago today"
        description="On days you wrote an entry last year."
        checked={preferences?.email_year_ago ?? false}
        onChange={(checked) => updatePreferences({ email_year_ago: checked })}
        disabled={isLocked}
      />
    </SettingsGroup>
  );
};
