import { beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import SignInReturn from '@/components/SignInReturn';
import { rememberReturnPath } from '@/lib/returnPath';

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ authState: auth }) }));

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
};
const openAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><SignInReturn /><Where /></MemoryRouter>);
const expectAt = (text: string) => waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(text));

beforeEach(() => {
  cleanup();
  sessionStorage.clear();
  auth.user = null;
});

it('takes a failed sign-in link to the page that explains it', async () => {
  openAt('/#error=access_denied&error_code=otp_expired&error_description=expired');
  await expectAt('/auth?error=access_denied&error_code=otp_expired');
});

it('goes back to the page that asked for a sign-in, once', async () => {
  auth.user = { id: 'u1' };
  rememberReturnPath('/settings');
  openAt('/');
  await expectAt('/settings');
  cleanup();
  openAt('/');
  await expectAt('/');
  expect(screen.getByTestId('where').textContent).toBe('/');
});

it('never leaves the site', async () => {
  auth.user = { id: 'u1' };
  rememberReturnPath('//evil.example');
  openAt('/');
  expect(screen.getByTestId('where').textContent).toBe('/');
});
