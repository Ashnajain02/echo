
import React, { useState, useEffect } from 'react';
import { createPath, useLocation, useNavigate, useSearchParams, type Path } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import Layout from '@/components/Layout';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { SignInForm } from '@/components/auth/SignInForm';
import { SignUpForm } from '@/components/auth/SignUpForm';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';
import { UpdatePasswordForm } from '@/components/auth/UpdatePasswordForm';

type AuthView = 'signin' | 'signup' | 'reset' | 'update-password';

const TITLES: Record<AuthView, string> = {
  signin: 'Welcome back',
  signup: 'Start your journal',
  reset: 'Reset your password',
  'update-password': 'Choose a new password',
};

const SwitchView: React.FC<{ question: string; action: string; onClick: () => void }> = ({ question, action, onClick }) => (
  <p className="mt-6 text-center text-sm text-muted-foreground">
    {question}
    <Button variant="link" className="px-1.5" onClick={onClick}>{action}</Button>
  </p>
);

const Auth = () => {
  const [view, setView] = useState<AuthView>('signin');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const { authState, isPasswordRecovery, finishPasswordRecovery } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Where a protected page sent the user here from (see ProtectedRoute).
  const from = (location.state as { from?: Partial<Path> } | null)?.from;
  const destination = from?.pathname ? createPath(from) : '/';

  // Redirect if already authenticated. A recovery link signs the user in too,
  // but they still need this page to choose a new password.
  useEffect(() => {
    if (authState.user && !authState.loading && !isPasswordRecovery) {
      navigate(destination, { replace: true });
    }
  }, [authState.user, authState.loading, isPasswordRecovery, navigate, destination]);

  // Process the URL only on initial load
  useEffect(() => {
    if (initialLoadComplete) return;

    const tab = searchParams.get('tab');
    // An expired or used link reports its error in the hash or the query.
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const error = searchParams.get('error') ?? hashParams.get('error');
    const errorCode = searchParams.get('error_code') ?? hashParams.get('error_code');
    
    if (errorCode === 'otp_expired') {
      setLinkError('That link has expired or was already used. If you were resetting your password, ask for a new link with Forgot password. If you were confirming your email, try signing in.');
      if (tab === 'update-password') setView('reset');
    } else if (error) {
      setLinkError("Signing in didn't finish. Please try again.");
    } else if (tab === 'update-password' || tab === 'reset') {
      // Choosing a new password only works from a reset link, which is handled above.
      setView('reset');
    } else if (tab === 'signup') {
      setView('signup');
    }
    
    setInitialLoadComplete(true);
  }, [searchParams, initialLoadComplete]);

  useEffect(() => {
    if (isPasswordRecovery) {
      setView('update-password');
    }
  }, [isPasswordRecovery]);

  const showView = (next: AuthView) => {
    setView(next);
    // Update URL without causing a page refresh
    const newSearchParams = new URLSearchParams(searchParams);
    if (next === 'signin') {
      newSearchParams.delete('tab');
    } else {
      newSearchParams.set('tab', next);
    }
    setSearchParams(newSearchParams, { replace: true });
  };

  const handleBackToSignIn = () => {
    finishPasswordRecovery();
    showView('signin');
  };

  return (
    <Layout>
      <div className="mx-auto w-full max-w-[26rem] px-6 pt-10 md:pt-16 pb-16">
        <h1 className="page-title text-center mb-8">{TITLES[view]}</h1>

        {linkError && (
          <Alert variant="warning" className="mb-6">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{linkError}</AlertDescription>
          </Alert>
        )}

        {view === 'signin' && (
          <>
            <SignInForm onForgotPassword={() => showView('reset')} destination={destination} />
            <SwitchView question="New here?" action="Create an account" onClick={() => showView('signup')} />
          </>
        )}
        {view === 'signup' && (
          <>
            <SignUpForm />
            <SwitchView question="Already have an account?" action="Sign in" onClick={() => showView('signin')} />
          </>
        )}
        {view === 'reset' && <ResetPasswordForm onBackToSignIn={handleBackToSignIn} />}
        {view === 'update-password' && <UpdatePasswordForm onBackToSignIn={handleBackToSignIn} />}
      </div>
    </Layout>
  );
};

export default Auth;
