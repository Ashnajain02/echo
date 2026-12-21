import React, { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Notebook, Sparkles, SlidersHorizontal, Check, Plus } from 'lucide-react';
import { scrollBehavior } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useOnThisDayIndicator } from '@/hooks/useOnThisDayIndicator';

interface LayoutProps {
  children: React.ReactNode;
  /** Extra controls in the top bar, next to Write. */
  actions?: React.ReactNode;
  /** Stays put between the top bar and the page while the page scrolls. */
  toolbar?: React.ReactNode;
}

const NAV_LINKS = [
  { to: '/', icon: Notebook, label: 'Journal' },
  { to: '/habits', icon: Check, label: 'Habits' },
  { to: '/memories', icon: Sparkles, label: 'Memories' },
  { to: '/settings', icon: SlidersHorizontal, label: 'Settings' },
];

/** The journal page opens a new entry when it's visited with this state. */
const WRITE_LINK = { to: '/', state: { write: true } };

const NewMemoryDot: React.FC<{ className?: string }> = ({ className }) => (
  <span
    role="img"
    aria-label="New memory from a past year"
    className={cn('absolute h-1.5 w-1.5 rounded-full bg-primary', className)}
  />
);

/**
 * The frame around every page: a clear top bar, one scrolling column and, on
 * phones, a tab bar. It has no background of its own, so the weather behind it
 * reaches every edge of the screen.
 */
const Layout: React.FC<LayoutProps> = ({ children, actions, toolbar }) => {
  const { pathname } = useLocation();
  const { showDot } = useOnThisDayIndicator();
  const showNav = pathname !== '/auth';

  // Like tapping a phone's current tab: back to the top of the page.
  const mainRef = useRef<HTMLElement>(null);
  const goToTop = (to: string) => () => {
    if (pathname === to) mainRef.current?.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const hasDot = (to: string) => to === '/memories' && showDot;
  const currentPage = (to: string) => (pathname === to ? 'page' : undefined);

  return (
    <div className="fixed inset-0 flex flex-col">
      <header className="shrink-0 flex items-center gap-7 h-[3.625rem] md:h-[4.25rem] px-5 md:px-7">
        <Link to="/" className="mr-auto md:mr-0 font-display text-[1.65rem] leading-none tracking-tight">
          Echo
        </Link>

        {showNav && (
          <>
            <nav aria-label="Main" className="hidden md:flex gap-6 mr-auto">
              {NAV_LINKS.map(({ to, label }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={goToTop(to)}
                  aria-current={currentPage(to)}
                  className={cn(
                    'relative py-3 text-sm text-muted-foreground transition-colors hover:text-foreground',
                    'after:absolute after:inset-x-0 after:bottom-2 after:h-px',
                    'aria-[current=page]:text-foreground aria-[current=page]:after:bg-primary',
                  )}
                >
                  {label}
                  {hasDot(to) && <NewMemoryDot className="top-2.5 -right-2.5" />}
                </Link>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              {actions}
              <Button asChild className="hidden md:inline-flex">
                <Link {...WRITE_LINK}>Write</Link>
              </Button>
            </div>
          </>
        )}
      </header>

      {toolbar}

      <main ref={mainRef} className="fade-under-bar flex-1 min-h-0 overflow-y-auto">{children}</main>

      {showNav && (
        <nav
          aria-label="Main"
          className="md:hidden shrink-0 grid grid-cols-5 border-t border-border bg-background px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          {NAV_LINKS.map(({ to, icon: Icon, label }, index) => (
            <React.Fragment key={to}>
              {index === 2 && (
                <Link
                  {...WRITE_LINK}
                  aria-label="Write"
                  className="m-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground"
                >
                  <Plus className="h-5 w-5" />
                </Link>
              )}
              <Link
                to={to}
                onClick={goToTop(to)}
                aria-current={currentPage(to)}
                className="flex min-h-[3.25rem] flex-col items-center justify-center gap-1 text-xs text-muted-foreground aria-[current=page]:text-foreground"
              >
                <span className="relative">
                  <Icon className="h-5 w-5" strokeWidth={1.5} />
                  {hasDot(to) && <NewMemoryDot className="-top-0.5 -right-1" />}
                </span>
                {label}
              </Link>
            </React.Fragment>
          ))}
        </nav>
      )}
    </div>
  );
};

export default Layout;
