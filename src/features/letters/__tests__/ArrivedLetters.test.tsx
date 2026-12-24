import React, { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { db, resetFake } from '@/test/fakeSupabase';
import { encryptText } from '@/utils/encryption';
import ArrivedLetters from '../ArrivedLetters';
import { useEntryLetters, useForgetEntryLetters } from '../useLetters';
import { clearReplyDrafts } from '../useReplyDrafts';

const journal = vi.hoisted(() => ({ entries: [] as { id: string }[] }));
vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ authState: { user: { id: 'u1' } } }) }));
vi.mock('@/contexts/JournalContext', () => ({ useJournal: () => ({ ...journal, updateEntry: vi.fn() }) }));

const AN_HOUR_AGO = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const arrived = async (id: string) => ({
  id, user_id: 'u1', source_entry_id: 'e1', kind: 'note', message_encrypted: await encryptText(`message ${id}`, 'u1'),
  created_at: AN_HOUR_AGO, deliver_at: AN_HOUR_AGO, opened_at: null, replied_at: null, reply_encrypted: null,
});

const renderPage = (page: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{page}</QueryClientProvider>,
);
const unopened = () => screen.findAllByRole('button', { name: /Open/ });
const replyBox = () => screen.findByLabelText<HTMLTextAreaElement>('Write back', {}, { timeout: 3000 });

beforeEach(() => {
  resetFake();
  clearReplyDrafts();
  journal.entries = [{ id: 'e1' }];
});
afterEach(cleanup);

it('keeps an unfinished reply when you leave the page and come back', async () => {
  db.future_letters = [await arrived('A')];
  const App = () => {
    const [isAway, setIsAway] = useState(false);
    return <><button onClick={() => setIsAway(!isAway)}>Go</button>{!isAway && <ArrivedLetters />}</>;
  };
  renderPage(<App />);
  fireEvent.click((await unopened())[0]);
  fireEvent.change(await replyBox(), { target: { value: 'half a rep' } });
  fireEvent.click(screen.getByText('Go'));
  fireEvent.click(screen.getByText('Go'));
  expect((await replyBox()).value).toBe('half a rep');
});

it('keeps letters that arrived together in order', async () => {
  db.future_letters = [await arrived('B'), await arrived('A')];
  renderPage(<ArrivedLetters />);
  fireEvent.click((await unopened())[1]); // B, below A
  await replyBox();
  const opened = screen.getByRole('region');
  const waiting = screen.getByRole('button', { name: /Open/ });
  expect(waiting.compareDocumentPosition(opened)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('shows a reply that was written in the entry', async () => {
  db.future_letters = [await arrived('A')];
  const Entry = () => {
    const { letters, saveReply } = useEntryLetters('e1');
    return <button onClick={() => void saveReply(letters[0], 'from the entry')}>Reply in entry</button>;
  };
  renderPage(<><ArrivedLetters /><Entry /></>);
  fireEvent.click((await unopened())[0]);
  await replyBox();
  await act(async () => { fireEvent.click(screen.getByText('Reply in entry')); });
  expect(await screen.findByText('from the entry')).toBeTruthy();
  expect(screen.queryByLabelText('Write back')).toBeNull();
});

it('moves the keyboard to the letter that was opened', async () => {
  db.future_letters = [await arrived('A')];
  renderPage(<ArrivedLetters />);
  fireEvent.click((await unopened())[0]);
  await replyBox();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region')));
});

it('offers to go to the entry only while there is one', async () => {
  journal.entries = [];
  db.future_letters = [await arrived('A')];
  renderPage(<ArrivedLetters />);
  fireEvent.click((await unopened())[0]);
  await replyBox();
  expect(screen.queryByText(/Go to the day/)).toBeNull();
});

it("takes a deleted entry's letters away, opened or not", async () => {
  journal.entries = [{ id: 'e1' }, { id: 'e2' }];
  db.future_letters = [await arrived('A'), await arrived('B'), { ...await arrived('C'), source_entry_id: 'e2' }];
  const DeleteEntry = () => {
    const forgetEntryLetters = useForgetEntryLetters();
    const [, rerender] = useState(0);
    const deleteEntry = () => {
      journal.entries = [{ id: 'e2' }];
      forgetEntryLetters('e1');
      rerender(1);
    };
    return <><ArrivedLetters /><button onClick={deleteEntry}>Delete entry</button></>;
  };
  renderPage(<DeleteEntry />);
  fireEvent.click((await unopened())[0]);
  await replyBox();
  expect(await unopened()).toHaveLength(2);
  fireEvent.click(screen.getByText('Delete entry'));
  await waitFor(() => expect(screen.queryAllByRole('button', { name: /Open/ })).toHaveLength(1));
  expect(screen.queryByLabelText('Write back')).toBeNull();
});
