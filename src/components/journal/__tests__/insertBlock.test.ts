import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { FutureLetterNode } from '@/features/letters/letterNode';
import { insertBlock } from '@/components/journal/insertBlock';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));

let editor: Editor;
const editorWith = (content: string, cursor: number) => {
  editor = new Editor({ extensions: [StarterKit, Image, FutureLetterNode], content });
  editor.commands.setTextSelection(cursor);
  return editor;
};
// Its timers would otherwise run after the test page is gone.
afterEach(() => editor.destroy());

const typeInto = (text: string) => editor.view.dispatch(editor.state.tr.insertText(text));

it('keeps the photo when typing goes on', () => {
  editorWith('<p>before</p>', 7);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto('after');
  expect(editor.getHTML()).toBe('<p>before</p><img src="a.png"><p>after</p>');
});

it('keeps the first photo when another is added', () => {
  editorWith('<p></p>', 1);
  insertBlock(editor, 'image', { src: 'a.png' });
  insertBlock(editor, 'image', { src: 'b.png' });
  expect(editor.getHTML()).toBe('<img src="a.png"><img src="b.png"><p></p>');
});

it('keeps a photo that is selected', () => {
  editorWith('<img src="a.png"><p>text</p>', 3);
  editor.commands.setNodeSelection(0);
  insertBlock(editor, 'image', { src: 'b.png' });
  expect(editor.getHTML()).toBe('<img src="a.png"><img src="b.png"><p>text</p>');
});

it('splits the text it is added into', () => {
  editorWith('<p>onetwo</p>', 4);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto('-');
  expect(editor.getHTML()).toBe('<p>one</p><img src="a.png"><p>-two</p>');
});

it('works inside a list', () => {
  editorWith('<ul><li><p>item</p></li></ul>', 7);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto('after');
  expect(editor.getHTML()).toContain('<img src="a.png"><p>after</p>');
  expect(editor.getHTML()).toContain('item');
});

describe('a letter', () => {
  const WRITTEN = '<div data-future-letter="true" data-sealed="false" data-message="hello"></div>';
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key });
    return editor.view.someProp('handleKeyDown', (handle) => handle(editor.view, event)) ?? false;
  };

  it('is kept when typing goes on after it', () => {
    editorWith('<p></p>', 1);
    insertBlock(editor, 'futureLetter', { message: 'hello' });
    typeInto('after');
    expect(editor.getHTML()).toMatch(/data-message="hello".*<p>after<\/p>$/);
  });

  it.each([
    ['Backspace', `${WRITTEN}<p></p>`, 2],
    ['Backspace', `${WRITTEN}<p>after</p>`, 2],
    ['Delete', `<p>before</p>${WRITTEN}`, 7],
  ])('is not erased by %s beside it in %s', (key, content, cursor) => {
    editorWith(content, cursor);
    press(key);
    press(key);
    typeInto('x');
    expect(editor.getHTML()).toContain('data-message="hello"');
  });

  it('can be erased once it has been sent', () => {
    editorWith('<div data-future-letter="true" data-sealed="true" data-letter-id="a"></div><p></p>', 2);
    press('Backspace');
    expect(editor.getHTML()).not.toContain('data-future-letter');
  });

  it('leaves Backspace alone everywhere else', () => {
    editorWith(`${WRITTEN}<p>one</p><p>two</p>`, 7);
    press('Backspace');
    expect(editor.getHTML()).toContain('<p>onetwo</p>');
  });
});
