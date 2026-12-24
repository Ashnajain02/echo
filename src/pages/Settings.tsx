import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { ReadingSettings } from '@/components/settings/ReadingSettings';
import { AccountSettings } from '@/components/settings/AccountSettings';
import { EmailSettings } from '@/components/settings/EmailSettings';
import { LettersSettings } from '@/components/settings/LettersSettings';
import { logger } from '@/lib/logger';

const Settings: React.FC = () => {
  const { authState, signOut } = useAuth();

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      logger.error('Settings', 'failed to sign out:', error);
    }
    // A fresh load, because ProtectedRoute has already sent them to sign in,
    // with this page remembered as the place to come back to.
    window.location.replace('/');
  };

  // ProtectedRoute only shows this page to someone signed in.
  if (!authState.user) return null;

  return (
    <Layout>
      <div className="page">
        <h1 className="page-title">Settings</h1>
        <ReadingSettings />
        <EmailSettings />
        <AccountSettings user={authState.user} />
        <LettersSettings />
        <Button variant="outline" className="mt-8" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </Layout>
  );
};

export default Settings;
