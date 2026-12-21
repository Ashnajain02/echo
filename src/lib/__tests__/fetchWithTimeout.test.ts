import { afterEach, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const neverAnswers = () => vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
}));

it('gives up on a request that is never answered', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', neverAnswers());
  const result = expect(fetchWithTimeout('https://x.test')).rejects.toThrow('timed out');
  await vi.advanceTimersByTimeAsync(30_000);
  await result;
});

it("still follows the caller's own cancel", async () => {
  vi.stubGlobal('fetch', neverAnswers());
  const controller = new AbortController();
  const result = expect(fetchWithTimeout('https://x.test', { signal: controller.signal })).rejects.toThrow('stop');
  controller.abort(new Error('stop'));
  await result;
});
