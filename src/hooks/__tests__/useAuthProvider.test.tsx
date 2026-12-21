import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthProvider } from '@/hooks/useAuthProvider';
import { onBeforeSignOut } from '@/lib/beforeSignOut';

type Listener = (event: string, session: unknown) => void;
const fake = vi.hoisted(() => ({
  listener: (() => {}) as Listener,
  steps: [] as string[],
  signOut: () => Promise.resolve({ error: null as unknown }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  SUPABASE_URL: 'https://fake.supabase.co',
  OPENED_FROM_RECOVERY_LINK: false,
  supabase: {
    auth: {
      onAuthStateChange: (listener: Listener) => {
        fake.listener = listener;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signOut: () => { fake.steps.push(`server, session stored: ${localStorage.getItem('sb-fake-auth-token')}`); return fake.signOut(); },
    },
  },
}));
vi.mock('@/lib/analytics', () => ({ identifyUser: vi.fn(), resetAnalyticsIdentity: vi.fn(), reportError: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

const session = () => ({ access_token: 't', user: { id: 'u1', updated_at: 'x' } });
const emit = (event: string, value: unknown) => act(() => fake.listener(event, value));

let queryClient: QueryClient;
const start = () => renderHook(() => useAuthProvider(), {
  wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
}).result;

// jsdom's storage isn't available under every Node version, so use a simple one.
function stubStorage(name: 'localStorage' | 'sessionStorage') {
  const items = new Map<string, string>();
  vi.stubGlobal(name, {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
    key: (index: number) => [...items.keys()][index] ?? null,
    get length() { return items.size; },
  });
}

beforeEach(() => {
  cleanup();
  vi.useRealTimers();
  stubStorage('localStorage');
  stubStorage('sessionStorage');
  queryClient = new QueryClient();
  fake.steps = [];
  fake.signOut = () => Promise.resolve({ error: null });
});

it('keeps the same user object when the tab regains focus', () => {
  const result = start();
  emit('INITIAL_SESSION', session());
  const { user } = result.current.authState;
  emit('SIGNED_IN', session());
  expect(result.current.authState.user).toBe(user);
});

it('remembers a password recovery until it is finished', () => {
  const result = start();
  emit('PASSWORD_RECOVERY', session());
  expect(result.current.isPasswordRecovery).toBe(true);
  expect(start().current.isPasswordRecovery).toBe(true);
  act(() => result.current.finishPasswordRecovery());
  expect(start().current.isPasswordRecovery).toBe(false);
});

it('saves work, ends the session on the server, then clears this device', async () => {
  const unregister = onBeforeSignOut(async () => { fake.steps.push('save'); });
  localStorage.setItem('sb-fake-auth-token', 'yes');
  queryClient.setQueryData(['habits'], ['private']);
  const result = start();
  emit('INITIAL_SESSION', session());
  await act(() => result.current.signOut());
  unregister();
  expect(fake.steps).toEqual(['save', 'server, session stored: yes']);
  expect(localStorage.getItem('sb-fake-auth-token')).toBeNull();
  expect(queryClient.getQueryData(['habits'])).toBeUndefined();
  expect(result.current.authState.user).toBeNull();
});

it('signs this device out even if the server never answers', async () => {
  vi.useFakeTimers();
  fake.signOut = () => new Promise(() => {});
  const result = start();
  emit('INITIAL_SESSION', session());
  const done = result.current.signOut();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  await done;
  expect(result.current.authState.user).toBeNull();
});
