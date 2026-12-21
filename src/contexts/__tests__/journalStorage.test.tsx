import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { control, db, resetFake, storage } from '@/test/fakeSupabase';
import { decryptJournalEntry, decryptText, encryptJournalEntry, encryptText } from '@/utils/encryption';
import { DraftsProvider, useDrafts } from '@/contexts/DraftsContext';
import { JournalProvider, useJournal } from '@/contexts/JournalContext';
import JournalEditor from '@/components/JournalEditor';
import JournalEditorInline from '@/components/journal/JournalEditorInline';
import { EntryChangedError } from '@/lib/errors';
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

/** Another device saves this row. */
async function saveElsewhere(content: string, values: Record<string, unknown> = {}) {
  const { content: entry_text } = await encryptJournalEntry({ content, comments: [] }, 'u1');
  Object.assign(db.journal_entries[0], { entry_text, updated_at: '2026-06-01T00:00:00.123456+00:00', ...values });
}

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

  it.each(['Publish', 'Save Draft'])('stays open with the text when %s fails', async (button) => {
    const onComplete = vi.fn();
    vi.mocked(window.confirm).mockReturnValue(false);
    await open(<JournalEditor onComplete={onComplete} />);
    control.failWrites = true;
    type('<p>my words</p>');
    fireEvent.click(screen.getByText(button));
    await waitFor(() => {
      const toldUser = toastError.mock.calls.length + vi.mocked(window.confirm).mock.calls.length;
      expect(toldUser).toBeGreaterThan(0);
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Entry')).toHaveValue('<p>my words</p>');

    control.failWrites = false;
    fireEvent.click(await screen.findByText(button));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(db.journal_entries).toHaveLength(1);
  });

  it('can be left while a save is failing, and still saves the text later', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const onComplete = vi.fn();
      await open(<JournalEditor onComplete={onComplete} />);
      control.failWrites = true;
      type('<p>my words</p>');
      fireEvent.click(screen.getByText('Save Draft'));
      await waitFor(() => expect(onComplete).toHaveBeenCalled());

      control.failWrites = false;
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      await waitFor(() => expect(db.journal_entries).toHaveLength(1));
      expect((await readRow()).content).toBe('<p>my words</p>');
    } finally {
      vi.useRealTimers();
    }
  });

  it('can be left when the draft changed elsewhere, without touching the newer text', async () => {
    await addRow('d1');
    await open();
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    const [draft] = drafts.drafts;
    cleanup();
    const onComplete = vi.fn();
    await open(<JournalEditor initialDraft={draft} onComplete={onComplete} />);
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    await saveElsewhere('<p>newer</p>');
    type('<p>old</p>');
    fireEvent.click(screen.getByText('Save Draft'));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('changed somewhere else'));
    expect((await readRow()).content).toBe('<p>newer</p>');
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

describe('drafts open in two places', () => {
  const openDraft = async () => {
    await addRow('d1');
    await open();
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    return drafts.drafts[0];
  };

  it('does not overwrite newer text, by saving or publishing', async () => {
    const draft = await openDraft();
    await saveElsewhere('<p>newer</p>');
    await act(async () => {
      await expect(drafts.saveDraft({ ...draft, content: '<p>old</p>' })).rejects.toThrow(EntryChangedError);
      await expect(drafts.publishDraft({ ...draft, content: '<p>old</p>' }, journal.addEntry)).rejects.toThrow(EntryChangedError);
    });
    expect((await readRow()).content).toBe('<p>newer</p>');
    expect(db.journal_entries[0].status).toBe('draft');
  });

  it('does not overwrite an entry that was published elsewhere', async () => {
    const draft = await openDraft();
    await saveElsewhere('<p>final</p>', { status: 'published' });
    await act(async () => {
      await expect(drafts.publishDraft({ ...draft, content: '<p>old</p>' }, journal.addEntry)).rejects.toThrow('already published');
    });
    expect((await readRow()).content).toBe('<p>final</p>');
  });

  it('opens the newest version, and can then save it', async () => {
    const draft = await openDraft();
    await saveElsewhere('<p>newer</p>');
    let fresh: JournalEntry | null = null;
    await act(async () => { fresh = await drafts.refreshDraft(draft); });
    expect(fresh).toMatchObject({ content: '<p>newer</p>' });
    await act(async () => { await drafts.saveDraft({ ...fresh!, content: '<p>newest</p>' }); });
    expect((await readRow()).content).toBe('<p>newest</p>');

    db.journal_entries = [];
    await act(async () => { fresh = await drafts.refreshDraft(draft); });
    expect(fresh).toBeNull();
    expect(drafts.drafts).toHaveLength(0);
  });

  it('saves a draft that was cleared', async () => {
    const draft = await openDraft();
    await act(async () => { await drafts.saveDraft({ ...draft, content: '' }); });
    expect((await readRow()).content).toBe('');
  });

  it('saves nothing when a draft is only opened', async () => {
    await addRow('d1');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open();
      await waitFor(() => expect(drafts.drafts).toHaveLength(1));
      cleanup();
      await open(<JournalEditor initialDraft={drafts.drafts[0]} onComplete={vi.fn()} />);
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(screen.getByLabelText('Entry')).toHaveValue('<p>precious</p>');
      expect(db.journal_entries[0].updated_at).toBe(TIME);
      type('<p>changed</p>');
      await act(() => vi.advanceTimersByTimeAsync(1500));
      await waitFor(async () => expect((await readRow()).content).toBe('<p>changed</p>'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps trying to auto-save, and saves the newest text', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open(<JournalEditor onComplete={vi.fn()} />);
      control.failWrites = true;
      type('<p>one</p>');
      await act(() => vi.advanceTimersByTimeAsync(1500));
      await waitFor(() => expect(drafts.autoSaveError).toBeTruthy());
      const leaving = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leaving);
      expect(leaving.defaultPrevented).toBe(true);

      control.failWrites = false;
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      await waitFor(() => expect(drafts.autoSaveError).toBeNull());
      expect((await readRow()).content).toBe('<p>one</p>');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps photos when another entry cannot be read', async () => {
    const photo = '<img src="https://fake.supabase.co/storage/v1/object/sign/journal-images/u1/a.png?token=x">';
    await addRow('d1', {}, photo);
    await open();
    await waitFor(() => expect(drafts.drafts).toHaveLength(1));
    // Added on another device after this tab loaded.
    await addRow('e1', {
      status: 'published', timestamp_started: '2026-01-02T00:00:00Z',
      entry_text: await encryptText('{"content":"x"}', 'another-user'),
    });
    await act(() => drafts.deleteDraft(drafts.drafts[0]));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(storage.removed).toEqual([]);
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

  it('does not overwrite newer text from an old tab', async () => {
    await addRow('e1', published);
    await open();
    const stale = journal.entries[0];
    await saveElsewhere('<p>newer</p>');
    await act(async () => {
      await expect(journal.updateEntry({ ...stale, content: '<p>old</p>' }, stale)).rejects.toThrow(EntryChangedError);
    });
    expect((await readRow()).content).toBe('<p>newer</p>');
    expect(journal.entries[0].content).toBe('<p>newer</p>');
    // Even though the newer text is now loaded, it isn't what this edit started from.
    await act(async () => {
      await expect(journal.updateEntryContent('e1', '<p>ticked</p>', '<p>precious</p>')).rejects.toThrow(EntryChangedError);
      await journal.addCommentToEntry('e1', 'a note');
    });
    expect(await readRow()).toMatchObject({ content: '<p>newer</p>', comments: [{ content: 'a note' }] });
  });

  it('does not overwrite a save that lands between its read and its write', async () => {
    await addRow('e1', published);
    await open();
    let raced = false;
    control.beforeWrite = async () => {
      if (raced) return;
      raced = true;
      await saveElsewhere('<p>newer</p>');
    };
    await act(async () => {
      await expect(journal.updateEntryContent('e1', '<p>old</p>')).rejects.toThrow(EntryChangedError);
    });
    expect((await readRow()).content).toBe('<p>newer</p>');
  });

  it('keeps an unsaved edit when the editor goes off screen, until cancelled', async () => {
    await addRow('e1', published);
    const Page = ({ show }: { show: boolean }) => {
      const { entries } = useJournal();
      return show && entries[0] ? <JournalEditorInline entry={entries[0]} onSave={vi.fn()} onCancel={vi.fn()} /> : null;
    };
    const page = (show: boolean) => (
      <QueryClientProvider client={new QueryClient()}>
        <JournalProvider><DraftsProvider><Probe /><Page show={show} /></DraftsProvider></JournalProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(page(true));
    await screen.findByLabelText('Entry');
    type('<p>unsaved</p>');
    rerender(page(false));
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    rerender(page(true));
    expect(await screen.findByLabelText('Entry')).toHaveValue('<p>unsaved</p>');
    fireEvent.click(screen.getByText('Cancel'));
    expect(journal.unsavedEdits.size).toBe(0);
  });
});
