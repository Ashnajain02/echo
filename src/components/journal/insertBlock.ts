import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

/**
 * Adds a photo or letter at the cursor and moves the cursor to the text after
 * it. TipTap's own commands leave it selected, so the next key pressed, or the
 * next one added, would replace it.
 */
export function insertBlock(editor: Editor, type: 'image' | 'futureLetter', attrs: Record<string, unknown> = {}): void {
  editor
    .chain()
    // After the selection, so whatever is selected now is kept.
    .insertContentAt(editor.state.selection.to, { type, attrs })
    .command(({ tr, state }) => {
      if (!(tr.selection instanceof NodeSelection)) return true;
      const end = tr.selection.to;
      if (!tr.doc.resolve(end).nodeAfter?.isTextblock) tr.insert(end, state.schema.nodes.paragraph.create());
      tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView();
      return true;
    })
    .run();
}
