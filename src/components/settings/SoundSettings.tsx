import React, { useState } from 'react';
import { areClickSoundsEnabled, playClickSound, setClickSoundsEnabled } from '@/lib/clickSound';
import { SettingsGroup, SwitchRow } from './SettingsList';

export const SoundSettings: React.FC = () => {
  const [isEnabled, setIsEnabled] = useState(areClickSoundsEnabled);

  const handleChange = (enabled: boolean) => {
    setIsEnabled(enabled);
    setClickSoundsEnabled(enabled);
    // The press itself was silent, so let them hear what they turned on.
    if (enabled) playClickSound();
  };

  return (
    <SettingsGroup title="Sound">
      <SwitchRow
        label="Click sounds"
        description="An old computer mouse, whenever you press something on this device."
        checked={isEnabled}
        onChange={handleChange}
        disabled={false}
      />
    </SettingsGroup>
  );
};
