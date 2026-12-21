import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isAuthApiError } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, OPENED_FROM_RECOVERY_LINK } from '@/integrations/supabase/client';
import { AuthState, SignUpMetadata } from '@/types/auth';
import { useToast } from '@/hooks/use-toast';
import { getErrorMessage } from '@/lib/errors';
import { clearKeyCache } from '@/utils/encryption';
import { runBeforeSignOut } from '@/lib/beforeSignOut';
import { logger } from '@/lib/logger';
import { identifyUser, resetAnalyticsIdentity } from '@/lib/analytics';

const initialState: AuthState = {
  session: null,
  user: null,
  loading: true,
};

// Survives a page reload, so refreshing the form doesn't strand someone who
// can't change their password any other way.
const RECOVERY_STORAGE_KEY = 'echo:password-recovery';
const SIGN_OUT_STEP_TIMEOUT_MS = 3000;

function readRecoveryFlag(): boolean {
  try {
    return OPENED_FROM_RECOVERY_LINK || sessionStorage.getItem(RECOVERY_STORAGE_KEY) === '1';
  } catch {
    return OPENED_FROM_RECOVERY_LINK;
  }
}

function writeRecoveryFlag(active: boolean) {
  try {
    if (active) sessionStorage.setItem(RECOVERY_STORAGE_KEY, '1');
    else sessionStorage.removeItem(RECOVERY_STORAGE_KEY);
  } catch { /* private mode */ }
}

/** Waits for a promise, but not for longer than a sign-out step may take. */
const withTimeout = (promise: Promise<unknown>) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(resolve, SIGN_OUT_STEP_TIMEOUT_MS))]);

const SUPABASE_AUTH_STORAGE_PREFIX = (() => {
  // The Supabase auth storage key is `sb-<project_ref>-auth-token`.
  // Derive the project ref from the URL the client was created with so we
  // don't hardcode it. Falls back to a noop prefix if URL parsing fails.
  try {
    const host = new URL(SUPABASE_URL).hostname;
    const ref = host.split('.')[0];
    return ref ? `sb-${ref}-` : '';
  } catch {
    return '';
  }
})();

function forceClearSupabaseAuthStorage() {
  if (typeof window === 'undefined' || !SUPABASE_AUTH_STORAGE_PREFIX) return;

  const clearFrom = (storage: Storage) => {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(SUPABASE_AUTH_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => storage.removeItem(k));
  };

  try { clearFrom(window.localStorage); } catch { /* private mode */ }
  try { clearFrom(window.sessionStorage); } catch { /* private mode */ }
}

export const useAuthProvider = () => {
  const [authState, setAuthState] = useState<AuthState>(initialState);
  const [authReady, setAuthReady] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(readRecoveryFlag);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  /** Forgets everything that belongs to the signed-in user. */
  const clearUserData = useCallback(() => {
    clearKeyCache();
    queryClient.clear();
    writeRecoveryFlag(false);
    setIsPasswordRecovery(false);
  }, [queryClient]);

  const finishPasswordRecovery = useCallback(() => {
    writeRecoveryFlag(false);
    setIsPasswordRecovery(false);
  }, []);

  useEffect(() => {
    // onAuthStateChange handles all auth state updates including INITIAL_SESSION.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      setAuthState((prev) => ({
        session,
        // SIGNED_IN fires with a new but identical user object every time the
        // tab regains focus. Keep the old one so nothing reloads because of it.
        user: prev.user && nextUser && prev.user.id === nextUser.id && prev.user.updated_at === nextUser.updated_at
          ? prev.user
          : nextUser,
        loading: false,
      }));

      if (event === 'PASSWORD_RECOVERY') {
        writeRecoveryFlag(true);
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        clearUserData();
      }

      // authReady mirrors "has a usable session." Decoupled from `authState`
      // so listeners that key off readiness aren't notified on every token
      // refresh.
      if (session?.access_token) {
        setAuthReady(prev => prev || true);
      } else if (event === 'SIGNED_OUT') {
        setAuthReady(false);
      }

      // Single choke point for tying analytics events to a real user —
      // every sign-in path (password, OAuth, session restore on load) goes
      // through onAuthStateChange, so this is the one place that needs it.
      if (session?.user) {
        identifyUser(session.user.id);
      } else if (event === 'SIGNED_OUT') {
        resetAnalyticsIdentity();
      }
    });

    return () => subscription.unsubscribe();
  }, [clearUserData]);

  // A recovery link that failed (expired, already used) leaves no session.
  useEffect(() => {
    if (isPasswordRecovery && !authState.loading && !authState.user) finishPasswordRecovery();
    else if (isPasswordRecovery) writeRecoveryFlag(true);
  }, [isPasswordRecovery, authState.loading, authState.user, finishPasswordRecovery]);

  const toastFailure = (title: string, error: unknown, fallback: string) => {
    toast({
      title,
      description: getErrorMessage(error, fallback),
      variant: 'destructive',
    });
  };

  const signUp = async (email: string, password: string, metadata?: SignUpMetadata) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: metadata,
          emailRedirectTo: `${window.location.origin}/`,
        },
      });
      if (error) throw error;
      return { needsConfirmation: !data.session };
    } catch (error) {
      toastFailure('Error', error, 'Failed to sign up');
      throw error;
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (error) {
      toastFailure('Error', error, 'Failed to sign in');
      throw error;
    }
  };

  const signOut = async () => {
    await withTimeout(runBeforeSignOut());

    // Ask the server first: it needs the stored session to know which one to
    // end. Clearing storage before this left the session valid on the server.
    try {
      await withTimeout(
        supabase.auth.signOut({ scope: 'local' }).then(({ error }) => {
          if (error) logger.warn('useAuthProvider', 'supabase.signOut returned error (continuing):', error);
        }),
      );
    } catch (error) {
      logger.warn('useAuthProvider', 'supabase.signOut threw (continuing):', error);
    } finally {
      // Whatever the server said, this device is signed out.
      forceClearSupabaseAuthStorage();
      clearUserData();
      // The SIGNED_OUT event does this too, but it never comes if the server
      // didn't answer.
      resetAnalyticsIdentity();
      setAuthReady(false);
      setAuthState({ session: null, user: null, loading: false });
    }
  };

  const resetPassword = async (email: string, redirectTo?: string) => {
    try {
      const resetUrl = redirectTo || `${window.location.origin}/auth?tab=update-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetUrl });
      if (error) throw error;
    } catch (error) {
      toastFailure('Error', error, 'Failed to send reset password email');
      throw error;
    }
  };

  /** After a password change, a session someone else may hold shouldn't keep working. */
  const signOutOtherDevices = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    if (error) logger.warn('useAuthProvider', 'failed to sign out other devices:', error);
  };

  /** Sets a new password for the user a recovery link signed in. */
  const updatePassword = async (password: string) => {
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await signOutOtherDevices();
    } catch (error) {
      toastFailure('Error', error, 'Failed to update password');
      throw error;
    }
  };

  // For a logged-in user changing their password on purpose (as opposed to
  // the forgot-password recovery flow above). Supabase's client SDK has no
  // "verify this password without touching the session" call, so we confirm
  // the current password by re-authenticating with it before applying the
  // new one. That re-auth also refreshes the session, which conveniently
  // means Supabase won't reject the update as "stale" on a long-open tab.
  const changePassword = async (currentPassword: string, newPassword: string) => {
    try {
      const email = authState.user?.email;
      if (!email) throw new Error('You must be signed in to change your password');

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });
      if (verifyError) {
        // Only a rejected password means the password is wrong. A rate limit or
        // a dropped connection should say what it is.
        const wrongPassword = isAuthApiError(verifyError) && verifyError.code === 'invalid_credentials';
        throw wrongPassword ? new Error('Current password is incorrect') : verifyError;
      }

      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      await signOutOtherDevices();
    } catch (error) {
      toastFailure('Error', error, 'Failed to change password');
      throw error;
    }
  };

  return {
    authState,
    authReady,
    isPasswordRecovery,
    finishPasswordRecovery,
    signUp,
    signIn,
    signOut,
    resetPassword,
    updatePassword,
    changePassword,
  };
};
