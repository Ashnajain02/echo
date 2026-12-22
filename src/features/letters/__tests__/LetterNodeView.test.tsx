import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { FutureLetterNode } from '../letterNode';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ authState: { user: { id: 'u1' } } }) }));
vi.mock('@/contexts/JournalContext', () => ({ useJournal: () => ({}) }));

const letter = (attributes: string) => `<div data-future-letter="true" ${attributes}></div>`;
const SEALED = letter('data-sealed="true" data-deliver-in="1y" data-letter-id="first-id" data-message="hello"');
const UNSEALED = letter('data-sealed="false" data-message="hello"');

function openEditor(content: string): Editor {
  let editor: Editor | null = null;
  const Page = () => {
    editor = useEditor({ extensions: [StarterKit, FutureLetterNode], content });
    return <EditorContent editor={editor} />;
  };
  render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
  return editor!;
}

beforeEach(() => { window.confirm = vi.fn(() => false); });
afterEach(cleanup);

it('keeps its id when it is edited and sealed again', async () => {
  const editor = openEditor(SEALED);
  fireEvent.click(await screen.findByRole('button', { name: /Edit/ }));
  fireEvent.click(await screen.findByText('1 month'));
  expect(editor.getHTML()).toContain('data-deliver-in="1m"');
  expect(editor.getHTML()).toContain('data-letter-id="first-id"');
});

it('asks before deleting a letter with words in it', async () => {
  const editor = openEditor(UNSEALED);
  fireEvent.click(await screen.findByLabelText('Remove this letter'));
  expect(editor.getHTML()).toContain('hello');
  vi.mocked(window.confirm).mockReturnValue(true);
  fireEvent.click(screen.getByLabelText('Remove this letter'));
  expect(editor.getHTML()).not.toContain('data-future-letter');
});

it("can't be changed while the entry is being saved", async () => {
  const editor = openEditor(SEALED);
  const edit = await screen.findByRole('button', { name: /Edit/ });
  act(() => editor.setEditable(false));
  fireEvent.click(edit);
  expect(editor.getHTML()).toContain('data-sealed="true"');
});

it('is not selected by a tap, and keeps the cursor in the letter', async () => {
  const editor = openEditor(UNSEALED);
  const textarea = await screen.findByLabelText('A letter to your future self');
  textarea.focus();
  // `false` means the tap was stopped from moving the cursor.
  expect(fireEvent.mouseDown(screen.getByText('Seal and deliver in'))).toBe(false);
  expect(fireEvent.mouseDown(screen.getByText('1 month'))).toBe(false);
  expect(document.activeElement).toBe(textarea);
  expect(editor.state.selection.toJSON().type).not.toBe('node');
});
