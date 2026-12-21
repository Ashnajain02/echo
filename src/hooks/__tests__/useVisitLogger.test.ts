import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { db, resetFake } from '@/test/fakeSupabase';
import { useVisitLogger } from '@/hooks/useVisitLogger';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));
const auth = vi.hoisted(() => ({ user: { id: 'u0' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ authState: auth }) }));

const MINUTE = 60_000;
let visibility: DocumentVisibilityState;
let testNumber = 0;
const stored = new Map<string, string>();

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function openPage() {
  const page = renderHook(() => useVisitLogger());
  await wait(100);
  return page;
}
const show = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};
const visitCount = () => db.visit_logs?.length ?? 0;

beforeEach(() => {
  resetFake();
  stored.clear();
  visibility = 'visible';
  auth.user = { id: `u${++testNumber}` };
  vi.useFakeTimers({ now: new Date('2026-12-20T10:00:00Z') });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('logs one visit for reloads and extra tabs', async () => {
  const page = await openPage();
  await openPage();
  await wait(45 * MINUTE); // Still here, so still the same visit.
  page.unmount();
  await openPage();
  expect(visitCount()).toBe(1);
});

it('counts activity in a tab that has since closed', async () => {
  stored.set(`echo:last-active:${auth.user.id}`, String(Date.now() - 10 * MINUTE));
  await openPage();
  expect(visitCount()).toBe(0);
});

it('logs a new visit after being away, even in the same tab', async () => {
  await openPage();
  show('hidden');
  await wait(60 * MINUTE);
  expect(visitCount()).toBe(1);
  show('visible');
  await wait(100);
  expect(visitCount()).toBe(2);
});

it('logs each user separately', async () => {
  const { rerender } = await openPage();
  auth.user = { id: 'someone-else' };
  rerender();
  await wait(100);
  expect(db.visit_logs.map((v) => v.user_id)).toHaveLength(2);
});
