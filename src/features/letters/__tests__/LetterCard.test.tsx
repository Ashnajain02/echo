import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FutureLetter } from '@/types';
import LetterCard from '../LetterCard';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));

const HOUR = 60 * 60 * 1000;
const letter = (changes: Partial<FutureLetter> = {}): FutureLetter => ({
  id: 'l1', sourceEntryId: 'e1', kind: 'note', message: 'hello there', createdAt: Date.now() - 48 * HOUR,
  deliverAt: new Date(Date.now() - HOUR).toISOString(), ...changes,
});
const show = (shown: FutureLetter, onOpen = vi.fn()) => {
  render(<LetterCard letter={shown} onOpen={onOpen} onSaveReply={vi.fn()} replyDraft={undefined} onReplyDraftChange={vi.fn()} />);
  return onOpen;
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('keeps a sealed letter closed until it arrives', async () => {
  // Only these: the animations in the next tests need the real clock.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  show(letter({ deliverAt: new Date(Date.now() + HOUR).toISOString() }));
  expect(screen.queryByRole('button')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(HOUR + 100));
  expect(screen.getByRole('button', { name: /open/i })).toBeTruthy();
});

it('opens with one click, and only once', async () => {
  const onOpen = show(letter());
  const envelope = screen.getByRole('button', { name: /open/i });
  fireEvent.click(envelope);
  fireEvent.click(envelope);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(await screen.findByLabelText('Write back', {}, { timeout: 3000 })).toBeTruthy();
  expect(document.body.textContent).toContain('hello there');
});

it('shows an opened letter right away', () => {
  show(letter({ openedAt: Date.now(), reply: 'hi, past me', repliedAt: new Date(2026, 5, 3).getTime() }));
  expect(screen.getByText('hello there')).toBeTruthy();
  expect(screen.getByText('hi, past me')).toBeTruthy();
  expect(screen.getByText('You wrote back on June 3, 2026')).toBeTruthy();
});

it.each(['Dear future me,\n\nhello there', 'dear future me hello there', 'hello there'])('greets once in "%s"', (message) => {
  show(letter({ openedAt: Date.now(), message }));
  expect(document.body.textContent?.match(/dear future me/gi)).toHaveLength(1);
  expect(screen.getByText('hello there')).toBeTruthy();
});
