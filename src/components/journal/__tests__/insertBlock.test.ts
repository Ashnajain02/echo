import { expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { insertBlock } from '@/components/journal/insertBlock';

const editorWith = (content: string, cursor: number) => {
  const editor = new Editor({ extensions: [StarterKit, Image], content });
  editor.commands.setTextSelection(cursor);
  return editor;
};
const typeInto = (editor: Editor, text: string) => editor.view.dispatch(editor.state.tr.insertText(text));

it('keeps the photo when typing goes on', () => {
  const editor = editorWith('<p>before</p>', 7);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto(editor, 'after');
  expect(editor.getHTML()).toBe('<p>before</p><img src="a.png"><p>after</p>');
});

it('keeps the first photo when another is added', () => {
  const editor = editorWith('<p></p>', 1);
  insertBlock(editor, 'image', { src: 'a.png' });
  insertBlock(editor, 'image', { src: 'b.png' });
  expect(editor.getHTML()).toBe('<img src="a.png"><img src="b.png"><p></p>');
});

it('keeps a photo that is selected', () => {
  const editor = editorWith('<img src="a.png"><p>text</p>', 3);
  editor.commands.setNodeSelection(0);
  insertBlock(editor, 'image', { src: 'b.png' });
  expect(editor.getHTML()).toBe('<img src="a.png"><img src="b.png"><p>text</p>');
});

it('splits the text it is added into', () => {
  const editor = editorWith('<p>onetwo</p>', 4);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto(editor, '-');
  expect(editor.getHTML()).toBe('<p>one</p><img src="a.png"><p>-two</p>');
});

it('works inside a list', () => {
  const editor = editorWith('<ul><li><p>item</p></li></ul>', 7);
  insertBlock(editor, 'image', { src: 'a.png' });
  typeInto(editor, 'after');
  expect(editor.getHTML()).toContain('<img src="a.png"><p>after</p>');
  expect(editor.getHTML()).toContain('item');
});
