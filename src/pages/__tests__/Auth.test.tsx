import { beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Auth from '@/pages/Auth';
import PasswordRecoveryRedirect from '@/components/PasswordRecoveryRedirect';

const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.current }));
vi.mock('@/components/Layout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));

const signedIn = { session: {}, user: { id: 'u1' }, loading: false };
const visit = (entry: string | { pathname: string; state: unknown }) => render(
  <MemoryRouter initialEntries={[entry]}>
    <PasswordRecoveryRedirect />
    <Routes>
      <Route path="/" element={<p>HOME</p>} />
      <Route path="/habits" element={<p>HABITS</p>} />
      <Route path="/auth" element={<Auth />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  cleanup();
  auth.current = { authState: signedIn, isPasswordRecovery: false, finishPasswordRecovery: vi.fn() };
});

it('sends a signed-in user home', () => {
  visit('/auth');
  expect(screen.getByText('HOME')).toBeInTheDocument();
});

it('returns to the page that asked for sign-in', () => {
  visit({ pathname: '/auth', state: { from: { pathname: '/habits' } } });
  expect(screen.getByText('HABITS')).toBeInTheDocument();
});

it.each(['/', '/auth?tab=update-password'])('shows the new password form when a reset link opens %s', async (url) => {
  auth.current.isPasswordRecovery = true;
  visit(url);
  expect((await screen.findAllByText(/new password/i)).length).toBeGreaterThan(0);
  expect(screen.queryByText('HOME')).not.toBeInTheDocument();
});
