import React, { useState } from 'react';
import { ThemeProvider } from 'next-themes';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

/** Also read by the script in index.html, which runs before this does. */
export const THEME_STORAGE_KEY = 'echo:theme';

/**
 * Day and evening colors. The public pages are always in day colors: they're
 * drawn for paper.
 */
export const AppTheme: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authState } = useAuth();
  const { pathname } = useLocation();
  // Until the session is restored, keep what index.html chose, so nothing flashes.
  const [startedDark] = useState(() => document.documentElement.classList.contains('dark'));

  const isPublicPage = pathname === '/about' || (!authState.user && pathname !== '/auth');
  const forcedTheme = !isPublicPage ? undefined : authState.loading && startedDark ? 'dark' : 'light';

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      storageKey={THEME_STORAGE_KEY}
      forcedTheme={forcedTheme}
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
};
