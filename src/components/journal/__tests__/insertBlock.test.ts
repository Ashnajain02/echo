import { afterEach, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { insertBlock } from '@/components/journal/insertBlock';

let editor: Editor;
const editorWith = (content: string, cursor: number) => {
  editor = new Editor({ extensions: [StarterKit, Image], content });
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
