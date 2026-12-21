import React from 'react';
import { User } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ChangePasswordForm } from './ChangePasswordForm';
import { RecentVisits } from './RecentVisits';
import { ApiSettings } from './ApiSettings';
import { ExpandableRow, SettingsGroup, SettingsRow, SettingsValue } from './SettingsList';

interface AccountSettingsProps {
  user: User;
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({ user }) => {
  // OAuth-only accounts (e.g. signed up via Google) have no password on file,
  // so only offer the change-password form to accounts that have one.
  const hasPassword = user.app_metadata?.provider === 'email'
    || (user.app_metadata?.providers as string[] | undefined)?.includes('email');

  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ['profile', user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('first_name, last_name')
        .eq('id', user.id)
        .single();

      if (error) throw error;
      return data;
    }
  });
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');

  return (
    <SettingsGroup title="Account">
      <SettingsRow label="Name">
        <SettingsValue>{isLoading ? 'Loading...' : isError ? "Couldn't load" : fullName || 'Not set'}</SettingsValue>
      </SettingsRow>
      <SettingsRow label="Email">
        <SettingsValue>{user.email}</SettingsValue>
      </SettingsRow>
      {hasPassword && (
        <ExpandableRow label="Password" action="Change">
          <ChangePasswordForm />
        </ExpandableRow>
      )}
      <ExpandableRow label="Recent visits" action="View">
        <RecentVisits userId={user.id} />
      </ExpandableRow>
      <ExpandableRow label="API key" description="Share your journal stats with other sites." action="Manage">
        <ApiSettings />
      </ExpandableRow>
    </SettingsGroup>
  );
};
