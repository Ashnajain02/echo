import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

const LINK_CLASS = 'py-3 text-sm underline-offset-4 hover:underline';

/** The top bar of the pages anyone can read. */
const PublicHeader: React.FC = () => {
  const { authState } = useAuth();
  const { pathname } = useLocation();
  // The home page opens with the name written large.
  const isHome = pathname === '/';

  return (
    <header className="flex items-center gap-6 h-[3.625rem] md:h-[4.25rem] px-5 md:px-7">
      <Link to="/" className={cn('mr-auto font-display text-[1.65rem] leading-none tracking-tight', isHome && 'invisible')}>
        Echo
      </Link>
      {authState.user
        ? <Link to="/" className={LINK_CLASS}>Your journal</Link>
        : <Link to="/auth" className={LINK_CLASS}>Sign in</Link>}
    </header>
  );
};

export default PublicHeader;
