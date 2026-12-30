import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { ChecklistItem, toggleList } from '../checklist';

const item = (text: string, { checked = false, nested = '' } = {}) =>
  `<li data-type="taskItem" data-checked="${checked}"><p>${text}</p>${nested}</li>`;
const checklist = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`;
const ABC = checklist(item('a'), item('b', { checked: true }), item('c'));
const BULLETS = '<ul><li><p>a</p></li><li><p>b</p></li><li><p>c</p></li></ul>';

let editor: Editor;
afterEach(() => editor.destroy());

/** Opens `html` with the cursor at the start or end of the line that reads `text`. */
function open(html: string, text = '', side: 'start' | 'end' = 'start') {
  const element = document.body.appendChild(document.createElement('div'));
  editor = new Editor({
    element,
    extensions: [StarterKit, TaskList, ChecklistItem.configure({ nested: true })],
    content: html,
  });
  editor.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.textContent === text) {
      editor.commands.setTextSelection(pos + 1 + (side === 'end' ? node.content.size : 0));
    }
  });
}

/** Returns whether the editor handled the key itself. */
function press(key: string) {
  const event = new KeyboardEvent('keydown', { key });
  return Boolean(editor.view.someProp('handleKeyDown', (handle) => handle(editor.view, event)));
}

function type(text: string) {
  for (const character of text) {
    const { from, to } = editor.state.selection;
    const isHandled = editor.view.someProp('handleTextInput', (handle) =>
      handle(editor.view, from, to, character, () => editor.state.tr.insertText(character, from, to)));
    if (!isHandled) editor.view.dispatch(editor.state.tr.insertText(character, from, to));
  }
}

/** The entry in short: [ ] and [x] are to-dos, * is a bullet, and a nested item is in brackets. */
function outline(node: ProseMirrorNode = editor.state.doc): string {
  const parts: string[] = [];
  node.forEach((child) => {
    if (child.isTextblock) parts.push(child.textContent || '_');
    else if (child.type.name === 'taskItem') parts.push(`[${child.attrs.checked ? 'x' : ' '}] ${outline(child)}`);
    else if (child.type.name === 'listItem') parts.push(`* ${outline(child)}`);
    else parts.push(`(${outline(child)})`);
  });
  return parts.join(' ');
}

describe('Backspace', () => {
  it('removes the checkbox of an empty item', () => {
    open(checklist(item('a'), item('')), '');
    press('Backspace');
    expect(outline()).toBe('([ ] a) _');
  });

  it('then goes back to the end of the item above', () => {
    open(checklist(item('a'), item('')), '');
    press('Backspace');
    press('Backspace');
    type('!');
    expect(outline()).toBe('([ ] a!)');
  });

  it('puts a list back together after joining the line in its middle', () => {
    open(ABC, 'b');
    press('Backspace');
    press('Backspace');
    expect(outline()).toBe('([ ] ab [ ] c)');
  });

  it('moves a nested item out one level', () => {
    open(checklist(item('a', { nested: checklist(item('b')) })), 'b');
    press('Backspace');
    expect(outline()).toBe('([ ] a [ ] b)');
  });
});

describe('Delete at the end of an item', () => {
  it('joins the next item to it', () => {
    open(ABC, 'a', 'end');
    press('Delete');
    expect(outline()).toBe('([ ] ab [ ] c)');
  });

  it('keeps what is nested under the item it joins', () => {
    open(checklist(item('a'), item('b', { nested: checklist(item('c')) })), 'a', 'end');
    press('Delete');
    expect(outline()).toBe('([ ] ab ([ ] c))');
  });
});

describe.each([['bullet', 'ul'], ['numbered', 'ol']])('in a %s list', (_name, tag) => {
  const list = (...items: string[]) => `<${tag}>${items.map((text) => `<li>${text}</li>`).join('')}</${tag}>`;
  const abc = list('<p>a</p>', '<p>b</p>', '<p>c</p>');

  it('Backspace turns an item into plain text', () => {
    open(abc, 'c');
    press('Backspace');
    expect(outline()).toBe('(* a * b) c');
  });

  it('a second Backspace joins the item above and puts the list back together', () => {
    open(abc, 'b');
    press('Backspace');
    press('Backspace');
    type('!');
    expect(outline()).toBe('(* a!b * c)');
  });

  it('Backspace moves a nested item out one level', () => {
    open(list(`<p>a</p>${list('<p>b</p>')}`), 'b');
    press('Backspace');
    expect(outline()).toBe('(* a * b)');
  });

  it('Backspace joins a stray line to the text above it in the same item', () => {
    open(list('<p>a</p><p>b</p>'), 'b');
    press('Backspace');
    expect(outline()).toBe('(* ab)');
  });

  it('Delete at the end of an item joins the next one', () => {
    open(abc, 'a', 'end');
    press('Delete');
    expect(outline()).toBe('(* ab * c)');
  });
});

it.each(['- ', '1. '])('Backspace right after "%s" brings back what was typed', (typed) => {
  open('<p></p>');
  type(typed);
  press('Backspace');
  expect(editor.state.doc.firstChild!.textContent).toBe(typed);
});

describe('Enter', () => {
  it('leaves the tick on the text when pressed at its start', () => {
    open(ABC, 'b');
    press('Enter');
    expect(outline()).toBe('([ ] a [ ] _ [x] b [ ] c)');
  });

  it('starts an unticked item after a ticked one', () => {
    open(ABC, 'b', 'end');
    press('Enter');
    expect(outline()).toBe('([ ] a [x] b [ ] _ [ ] c)');
  });
});

it('keeps Tab in the editor on the first item', () => {
  open(ABC, 'a');
  expect(press('Tab')).toBe(true);
});

describe('changing the kind of list', () => {
  it.each(['a', 'b', 'c'])('turns every bullet into a to-do from %s', (text) => {
    open(BULLETS, text);
    toggleList(editor, 'taskList');
    expect(outline()).toBe('([ ] a [ ] b [ ] c)');
  });

  it('turns every to-do into a bullet', () => {
    open(ABC, 'b');
    toggleList(editor, 'bulletList');
    expect(outline()).toBe('(* a * b * c)');
  });

  it('keeps the cursor where it was', () => {
    open(BULLETS, 'b', 'end');
    toggleList(editor, 'taskList');
    type('!');
    expect(outline()).toBe('([ ] a [ ] b! [ ] c)');
  });

  it('joins the pieces of a list that was split before', () => {
    open(`<ul><li><p>a</p></li></ul>${checklist(item('b'))}`, 'a');
    toggleList(editor, 'taskList');
    expect(outline()).toBe('([ ] a [ ] b)');
  });

  it('turns one item back into text when toggled off', () => {
    open(ABC, 'c');
    toggleList(editor, 'taskList');
    expect(outline()).toBe('([ ] a [x] b) c');
  });
});

it.each([['[ ] m', '([ ] m)'], ['- [ ] m', '([ ] m)'], ['- [x] m', '([x] m)']])('starts a checklist from "%s"', (typed, expected) => {
  open('<p></p>');
  type(typed);
  expect(outline()).toBe(expected);
});

describe('ticking a box', () => {
  const tick = (index: number) => editor.view.dom.querySelectorAll('input')[index].click();

  it('ticks only that item', () => {
    open(checklist(item('a', { nested: checklist(item('b')) })), 'a');
    tick(1);
    expect(outline()).toBe('([ ] a ([x] b))');
  });

  it('does not focus the editor, which would open a phone keyboard', () => {
    open(ABC, 'a');
    const focus = vi.spyOn(editor.view, 'focus');
    tick(0);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('ticks once when pressed beside the box', () => {
    open(ABC, 'a');
    editor.view.dom.querySelector('label')!.click();
    expect(outline()).toBe('([x] a [x] b [ ] c)');
  });

  it('does nothing while the editor is read-only', () => {
    open(ABC, 'a');
    editor.setEditable(false);
    tick(0);
    expect(editor.view.dom.querySelector('input')!.checked).toBe(false);
    expect(outline()).toBe('([ ] a [x] b [ ] c)');
  });
});
