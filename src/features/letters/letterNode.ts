import { Node, mergeAttributes, type Editor } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import LetterNodeView from './LetterNodeView';

/** Whether the next Backspace (-1) or Delete (1) would erase a letter's only copy. One already sent, or empty, loses nothing. */
function wouldEraseWords({ state }: Editor, direction: -1 | 1): boolean {
  const { empty, $from } = state.selection;
  if (!empty || !$from.parent.isTextblock) return false;
  if ($from.parentOffset !== (direction === -1 ? 0 : $from.parent.content.size)) return false;
  const neighbor = direction === -1
    ? state.doc.resolve($from.before()).nodeBefore
    : state.doc.resolve($from.after()).nodeAfter;
  return neighbor?.type.name === FutureLetterNode.name && Boolean(neighbor.attrs.message);
}

/**
 * A letter to your future self, written inside an entry (the envelope button in
 * RichTextEditor's toolbar). LetterNodeView is what the writer sees.
 *
 * The message travels in a `data-message` attribute so it survives draft
 * autosave/reload; it's read back out and turned into a real future_letters
 * row (then stripped) by processPendingFutureLetters at publish/save time.
 *
 * Saved entries hold this markup, so its names (`futureLetter`, the `data-`
 * attributes, the classes) can't change without breaking them.
 */
export const FutureLetterNode = Node.create({
  name: 'futureLetter',
  group: 'block',
  atom: true,
  // A tap would select the whole letter, and the next key would replace it.
  selectable: false,
  draggable: false,
  // Before the editor's own Backspace.
  priority: 1000,

  addAttributes() {
    return {
      message: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-message') || '',
        renderHTML: (attrs) => (attrs.message ? { 'data-message': attrs.message } : {}),
      },
      sealed: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-sealed') === 'true',
        renderHTML: (attrs) => ({ 'data-sealed': attrs.sealed ? 'true' : 'false' }),
      },
      deliverIn: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-deliver-in'),
        renderHTML: (attrs) => (attrs.deliverIn ? { 'data-deliver-in': attrs.deliverIn } : {}),
      },
      // Chosen when the letter is sealed and used as the id of its
      // future_letters row, so the entry can show the letter in this same place
      // (see useLetterPortals.ts).
      letterId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-letter-id') || null,
        renderHTML: (attrs) => (attrs.letterId ? { 'data-letter-id': attrs.letterId } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-future-letter]' }];
  },

  // Static fallback markup — only used where there's no editor/NodeView
  // mounted (e.g. InteractiveContent's read-only view,
  // or editor.getHTML() serialization). An un-sealed node renders nothing
  // visible: if a composer was abandoned mid-draft and saved anyway, it
  // shouldn't masquerade as a real sealed letter when read back.
  renderHTML({ node, HTMLAttributes }) {
    if (!node.attrs.sealed) {
      return ['div', mergeAttributes(HTMLAttributes, { 'data-future-letter': 'true', style: 'display:none' })];
    }

    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-future-letter': 'true',
        class: 'future-letter-envelope-wrap',
        contenteditable: 'false',
      }),
      [
        'http://www.w3.org/2000/svg svg',
        {
          viewBox: '0 0 64 48',
          class: 'future-letter-envelope-svg',
          role: 'img',
          'aria-label': 'A sealed letter',
        },
        ['rect', { x: '2', y: '2', width: '60', height: '44', rx: '3', class: 'future-letter-envelope-body' }],
        ['path', { d: 'M2,2 L62,2 L32,26 Z', class: 'future-letter-envelope-flap' }],
        ['circle', { cx: '32', cy: '24', r: '3.5', class: 'future-letter-envelope-seal' }],
      ],
    ];
  },

  // A written letter is removed with its own button, not by one Backspace too many.
  addKeyboardShortcuts() {
    const keepLetter = (direction: -1 | 1) => () => wouldEraseWords(this.editor, direction);
    return {
      Backspace: keepLetter(-1),
      'Mod-Backspace': keepLetter(-1),
      'Shift-Backspace': keepLetter(-1),
      Delete: keepLetter(1),
      'Mod-Delete': keepLetter(1),
    };
  },

  addNodeView() {
    // Taps and keys inside a letter are the letter's own.
    return ReactNodeViewRenderer(LetterNodeView, { stopEvent: () => true });
  },
});
