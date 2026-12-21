import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { takeReturnPath } from '@/lib/returnPath';

/**
 * Google and the links in our emails open the home page. If signing in failed,
 * go to the page that can say why. If it worked, go back to where it started.
 */
const SignInReturn = () => {
  const { authState } = useAuth();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const userId = authState.user?.id;

  useEffect(() => {
    if (pathname === '/auth') return;
    const params = new URLSearchParams(search.slice(1) || hash.slice(1));
    if (params.has('error') && (params.has('error_code') || params.has('error_description'))) {
      navigate(`/auth?${params}`, { replace: true });
    }
  }, [pathname, search, hash, navigate]);

  useEffect(() => {
    if (!userId) return;
    const path = takeReturnPath();
    if (path) navigate(path, { replace: true });
  }, [userId, navigate]);

  return null;
};

export default SignInReturn;
