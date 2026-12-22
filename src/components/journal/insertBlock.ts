import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

/**
 * Adds a photo or letter at the cursor and moves the cursor to the text after
 * it. TipTap's own commands leave a photo selected, so the next key pressed, or
 * the next one added, would replace it.
 */
export function insertBlock(editor: Editor, type: 'image' | 'futureLetter', attrs: Record<string, unknown> = {}): void {
  // After the selection, so whatever is selected now is kept.
  const { to: position, $to } = editor.state.selection;
  // An empty paragraph is replaced, so the new block starts one place earlier.
  const isReplacing = $to.parent.isTextblock && $to.parent.content.size === 0;
  const earliest = isReplacing ? position - 1 : position;
  editor
    .chain()
    .insertContentAt(position, { type, attrs })
    .command(({ tr, state }) => {
      let end = -1;
      tr.doc.nodesBetween(earliest, tr.doc.content.size, (node, start) => {
        if (end === -1 && node.type.name === type && start >= earliest) end = start + node.nodeSize;
        return end === -1;
      });
      if (end === -1) return true;
      if (!tr.doc.resolve(end).nodeAfter?.isTextblock) tr.insert(end, state.schema.nodes.paragraph.create());
      tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView();
      return true;
    })
    .run();
}
