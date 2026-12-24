import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Unsubscribe from '@/pages/Unsubscribe';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/lib/invokeFunction', () => ({ invokeFunctionWithTimeout: invoke }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

const open = (hash: string) =>
  render(<MemoryRouter initialEntries={[`/unsubscribe${hash}`]}><Unsubscribe /></MemoryRouter>);

beforeEach(() => invoke.mockReset());
afterEach(cleanup);

it('asks first, then turns off only the emails the link is for', async () => {
  invoke.mockResolvedValue({ data: { ok: true }, error: null });
  open('#kind=letter&token=abc');
  expect(invoke).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
  expect(await screen.findByText('Emails turned off')).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledWith('unsubscribe', { body: { kind: 'letter', token: 'abc' } });
});

it('says so when it fails, and can be tried again', async () => {
  invoke.mockResolvedValue({ data: null, error: new Error('nope') });
  open('#kind=year_ago&token=abc');
  fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Turn off' })).toBeEnabled();
});

it.each(['', '#kind=letter', '#kind=constructor&token=abc'])('points to Settings when the link is broken (%s)', (hash) => {
  open(hash);
  expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute('href', '/settings');
});
