import React, { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export const SettingsGroup: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-11">
    <h2 className="section-title border-b border-border pb-2.5">{title}</h2>
    {children}
  </section>
);

interface SettingsRowProps {
  label: string;
  description?: string;
  /** The value or control, on the right. */
  children: React.ReactNode;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({ label, description, children }) => (
  <div className="list-row">
    <div className="min-w-0 flex-1">
      <p>{label}</p>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
    </div>
    {children}
  </div>
);

export const SettingsValue: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="min-w-0 break-words text-right text-muted-foreground ph-no-capture">{children}</span>
);

interface SwitchRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}

export const SwitchRow: React.FC<SwitchRowProps> = ({ label, description, checked, onChange, disabled }) => {
  const id = useId();
  return (
    <div className="list-row">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        {label}
        <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
};

interface ExpandableRowProps {
  label: string;
  description?: string;
  /** What the button says while closed. */
  action: string;
  children: React.ReactNode;
}

/**
 * A row whose button opens more under it. The rest loads once opened, and is
 * only hidden after that: a new API key can't be shown a second time.
 */
export const ExpandableRow: React.FC<ExpandableRowProps> = ({ label, description, action, children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const toggle = () => {
    setIsOpen(!isOpen);
    setHasOpened(true);
  };
  const contentId = useId();
  return (
    <>
      <SettingsRow label={label} description={description}>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={isOpen}
          aria-controls={contentId}
          aria-label={`${isOpen ? 'Close' : action}: ${label}`}
          onClick={toggle}
        >
          {isOpen ? 'Close' : action}
        </Button>
      </SettingsRow>
      <div id={contentId} hidden={!isOpen}>
        {hasOpened && <div className="border-b border-border py-6">{children}</div>}
      </div>
    </>
  );
};
