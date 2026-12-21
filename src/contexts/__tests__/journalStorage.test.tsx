import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { control, db, resetFake, storage } from '@/test/fakeSupabase';
import { decryptJournalEntry, decryptText, encryptJournalEntry, encryptText } from '@/utils/encryption';
import { DraftsProvider, useDrafts } from '@/contexts/DraftsContext';
import { JournalProvider, useJournal } from '@/contexts/JournalContext';
import JournalEditor from '@/components/JournalEditor';
import type { JournalEntry } from '@/types';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
const auth = vi.hoisted(() => ({ current: { user: { id: 'u1' } as { id: string } | null, session: {}, loading: false } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ authState: auth.current }) }));
vi.mock('@/components/journal/RichTextEditor', () => ({
  default: ({ content, onChange }: { content: string; onChange: (html: string) => void }) => (
    <textarea aria-label="Entry" value={content} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/components/music/MusicSection', () => ({ default: () => null }));
vi.mock('@/hooks/useWeatherData', () => ({
  useWeatherData: () => ({ weatherData: null, isLoadingWeather: false, locationError: null, handleGetWeather: vi.fn() }),
}));
vi.mock('@/hooks/useTemperatureUnit', () => ({ useTemperatureUnit: () => 'fahrenheit' }));

const TIME = '2026-01-01T00:00:00.000Z';

async function addRow(id: string, values: Record<string, unknown> = {}, content = '<p>precious</p>') {
  const { content: entry_text } = await encryptJournalEntry({ content, comments: [] }, 'u1');
  (db.journal_entries ??= []).push({
    id, user_id: 'u1', status: 'draft', mood: 'neutral', entry_text,
    created_at: TIME, updated_at: TIME, timestamp_started: TIME, ...values,
  });
}
const readRow = (index = 0) =>
  decryptJournalEntry({ content: db.journal_entries[index].entry_text as string, comments: [] }, 'u1');

let journal: ReturnType<typeof useJournal>;
let drafts: ReturnType<typeof useDrafts>;
const Probe = () => { journal = useJournal(); drafts = useDrafts(); return null; };

async function open(ui: React.ReactNode = null) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JournalProvider><DraftsProvider><Probe />{ui}</DraftsProvider></JournalProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(journal.isLoading).toBe(false));
}
const type = (text: string) => fireEvent.change(screen.getByLabelText('Entry'), { target: { value: text } });
const newDraft = (content: string): JournalEntry => ({ ...drafts.createNewDraft(), content });

beforeEach(() => {
  cleanup();
  resetFake();
  toastError.mockClear();
  auth.current = { user: { id: 'u1' }, session: {}, loading: false };
  window.confirm = vi.fn(() => true);
});

describe('the editor', () => {
  it('leaves other drafts alone when an untouched new entry is deleted', async () => {
    await addRow('old-draft');
    const onComplete = vi.fn();
    await open(<JournalEditor onComplete={onComplete} />);
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(db.journal_entries.map((r) => r.id)).toEqual(['old-draft']);
  });

  it('saves text typed just before Save Draft', async () => {
    const onComplete = vi.fn();
    await open(<JournalEditor onComplete={onComplete} />);
    type('<p>my words</p>');
    fireEvent.click(screen.getByText('Save Draft'));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect((await readRow()).content).toBe('<p>my words</p>');
    expect(db.journal_entries[0].status).toBe('draft');
  });

  it.each(['Publish', 'Save Draft'])('stays open with an error when %s fails', async (button) => {
    const onComplete = vi.fn();
    await open(<JournalEditor onComplete={onComplete} />);
    control.failWrites = true;
    type('<p>my words</p>');
    fireEvent.click(screen.getByText(button));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Entry')).toHaveValue('<p>my words</p>');

    control.failWrites = false;
    fireEvent.click(await screen.findByText(button));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(db.journal_entries).toHaveLength(1);
  });
});

describe('drafts', () => {
  it('makes one row when saves overlap', async () => {
    await open();
    const draft = newDraft('<p>one</p>');
    await act(async () => {
      await Promise.all([drafts.saveDraft(draft), drafts.saveDraft({ ...draft, content: '<p>two</p>' })]);
    });
    expect(db.journal_entries).toHaveLength(1);
    expect((await readRow()).content).toBe('<p>two</p>');
  });

  it('does not bring back a draft deleted while it was saving', async () => {
    await open();
    const draft = newDraft('<p>one</p>');
    await act(async () => {
      await Promise.all([drafts.saveDraft(draft), drafts.deleteDraft(draft), drafts.saveDraft(draft)]);
    });
    expect(db.journal_entries).toHaveLength(0);
    expect(drafts.drafts).toHaveLength(0);
  });

  it('does not turn a published entry back into a draft', async () => {
    await open();
    const draft = newDraft('<p>one</p>');
    await act(async () => {
      await Promise.all([
        drafts.saveDraft(draft),
        drafts.publishDraft({ ...draft, content: '<p>final</p>' }, journal.addEntry),
        drafts.saveDraft({ ...draft, content: '<p>late</p>' }),
      ]);
    });
    expect(db.journal_entries).toHaveLength(1);
    expect(db.journal_entries[0].status).toBe('published');
    expect((await readRow()).content).toBe('<p>final</p>');
    expect(journal.entries.map((e) => e.content)).toEqual(['<p>final</p>']);
  });

  it('publishes an entry that is only a photo', async () => {
    await open();
    await act(async () => {
      await drafts.publishDraft(newDraft('<img src="https://example.com/a.png">'), journal.addEntry);
    });
    expect(db.journal_entries[0].status).toBe('published');
  });

  it('keeps drafts when auth hands out a new user object', async () => {
    await addRow('d1');
    await open();
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    const before = drafts.drafts;
    auth.current = { ...auth.current, user: { id: 'u1' } };
    await act(async () => { await drafts.saveDraft(newDraft('<p>x</p>')); });
    expect(drafts.drafts).toEqual(expect.arrayContaining(before));
  });

  it('deletes only photos nothing else uses', async () => {
    const photo = (name: string) =>
      `<img src="https://fake.supabase.co/storage/v1/object/sign/journal-images/u1/${name}?token=x">`;
    await addRow('d1', {}, photo('only-here.png') + photo('shared.png'));
    await addRow('e1', { status: 'published', timestamp_started: '2026-01-02T00:00:00Z' }, photo('shared.png'));
    await open();
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    await act(() => drafts.deleteDraft(drafts.drafts[0]));
    await waitFor(() => expect(storage.removed).toEqual(['u1/only-here.png']));
  });
});

describe('published entries', () => {
  const published = { status: 'published' };

  it('loads more than 1,000', async () => {
    await addRow('e0', published);
    const [first] = db.journal_entries;
    for (let i = 1; i < 1205; i++) db.journal_entries.push({ ...first, id: `e${i}`, entry_text: `plain ${i}` });
    await open();
    expect(journal.entries).toHaveLength(1205);
  });

  it('reports a failed load and can retry', async () => {
    await addRow('e1', published);
    control.failReads = true;
    await open();
    expect(journal.loadFailed).toBe(true);
    control.failReads = false;
    act(() => journal.retryLoad());
    await waitFor(() => expect(journal.entries).toHaveLength(1));
    expect(journal.loadFailed).toBe(false);
  });

  it('keeps a reflection when the entry is edited', async () => {
    await addRow('e1', published);
    await open();
    const stale = journal.entries[0];
    await act(() => journal.updateReflection('e1', 'Why?', 'my answer'));
    expect(db.journal_entries[0].reflection_answer).not.toContain('my answer');
    await act(() => journal.updateEntry({ ...stale, content: '<p>edited</p>' }));
    expect(await decryptText(db.journal_entries[0].reflection_answer as string, 'u1')).toBe('my answer');
    expect(journal.entries[0]).toMatchObject({ content: '<p>edited</p>', reflectionAnswer: 'my answer' });
  });

  it('reads encrypted and older plain reflection answers', async () => {
    await addRow('e1', { ...published, reflection_question: 'Q', reflection_answer: 'Because of you.' });
    await addRow('e2', { ...published, reflection_question: 'Q', reflection_answer: await encryptText('new', 'u1') });
    await open();
    expect(journal.entries.map((e) => e.reflectionAnswer)).toEqual(['Because of you.', 'new']);
  });

  it('shows an entry it cannot decrypt, and refuses to overwrite it', async () => {
    const foreign = await encryptText('{"content":"x","comments":[]}', 'another-user');
    await addRow('e1', { ...published, entry_text: foreign });
    await addRow('e2', published);
    await open();
    const locked = journal.entries.find((e) => e.id === 'e1')!;
    expect(locked.decryptionFailed).toBe(true);
    expect(journal.entries).toHaveLength(2);
    await expect(journal.updateEntry({ ...locked, content: 'oops' })).rejects.toThrow();
    await expect(journal.updateEntryContent('e1', 'oops')).rejects.toThrow();
    await expect(journal.addCommentToEntry('e1', 'oops')).rejects.toThrow();
    expect(db.journal_entries[0].entry_text).toBe(foreign);
  });

  it('keeps every comment and edit when changes overlap', async () => {
    await addRow('e1', published);
    await open();
    await act(async () => {
      await Promise.all([
        journal.addCommentToEntry('e1', 'first'),
        journal.updateEntryContent('e1', '<p>edited</p>'),
        journal.addCommentToEntry('e1', 'second'),
      ]);
    });
    const row = await readRow();
    expect(row.content).toBe('<p>edited</p>');
    expect(row.comments.map((c) => (c as { content: string }).content)).toEqual(['first', 'second']);
  });

  it('says so when the entry was deleted elsewhere', async () => {
    await addRow('e1', published);
    await open();
    db.journal_entries = [];
    await expect(journal.updateReflection('e1', 'Q', 'A')).rejects.toThrow();
  });
});
