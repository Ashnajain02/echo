import { InputRule, type Editor } from '@tiptap/core';
import TaskItem from '@tiptap/extension-task-item';
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import { Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { canJoin } from '@tiptap/pm/transform';

export type ListName = 'bulletList' | 'orderedList' | 'taskList';

const ITEM_OF: Record<ListName, 'listItem' | 'taskItem'> = {
  bulletList: 'listItem',
  orderedList: 'listItem',
  taskList: 'taskItem',
};

const isList = (node: ProseMirrorNode) => node.type.name in ITEM_OF;

/** The kind of list item this text is directly in, if any. */
function itemAround($pos: ResolvedPos) {
  const name = $pos.depth > 0 ? $pos.node(-1).type.name : '';
  return name === 'taskItem' || name === 'listItem' ? name : null;
}

/** In an item's own line, not in a second paragraph under it. */
const isFirstLine = ($pos: ResolvedPos) => $pos.index(-1) === 0;

/** The cursor, if it's in text with nothing selected. */
const getCursor = ({ state }: Editor) => (state.selection instanceof TextSelection ? state.selection.$cursor : null);

/** Joins the list that starts at `pos` to the same kind of list right before it. */
function joinListBefore(tr: Transaction, pos: number) {
  const { nodeBefore, nodeAfter } = tr.doc.resolve(pos);
  if (nodeBefore && nodeBefore.type === nodeAfter?.type && isList(nodeBefore) && canJoin(tr.doc, pos)) tr.join(pos);
}

/** Changes the whole list at `listPos` to another kind. The items keep their text and their place. */
function convertList(tr: Transaction, listPos: number, to: ListName, itemAttrs?: Record<string, unknown>) {
  const { nodes } = tr.doc.type.schema;
  const list = tr.doc.nodeAt(listPos)!;
  const selection = tr.selection.toJSON();
  const items: ProseMirrorNode[] = [];
  list.forEach((item) => items.push(nodes[ITEM_OF[to]].createChecked(itemAttrs, item.content)));
  tr.replaceWith(listPos, listPos + list.nodeSize, nodes[to].createChecked(null, items));
  // Both kinds of item are the same size, so the selection's positions still hold.
  tr.setSelection(Selection.fromJSON(tr.doc, selection));
  joinListBefore(tr, listPos + list.nodeSize);
  joinListBefore(tr, listPos);
}

/**
 * TipTap's toggles can't turn a checklist into another list or back. They
 * change only the current item, which breaks the list in two.
 */
export function toggleList(editor: Editor, to: ListName): boolean {
  const { $from, $to } = editor.state.selection;
  // The innermost list that holds everything selected.
  const list = $from.blockRange($to, isList);

  if (list && ITEM_OF[list.parent.type.name as ListName] !== ITEM_OF[to]) {
    return editor.chain().focus().command(({ tr }) => {
      convertList(tr, $from.before(list.depth), to);
      return true;
    }).run();
  }
  return editor.chain().focus().toggleList(to, ITEM_OF[to]).run();
}

/** Joins two lines of text, wherever they are. TipTap would keep the second as its own paragraph. */
function joinLines(editor: Editor, end: number, start: number) {
  return editor.commands.command(({ tr }) => {
    tr.delete(end, start);
    // Text between two lists held them apart.
    const $end = tr.doc.resolve(end);
    for (let depth = $end.depth; depth > 0; depth--) {
      if (isList($end.node(depth))) joinListBefore(tr, $end.after(depth));
    }
    tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView();
    return true;
  });
}

/** First removes the checkbox, bullet or number, then joins the text to the line above. */
function handleBackspace(editor: Editor): boolean {
  const $cursor = getCursor(editor);
  if (!$cursor || $cursor.parentOffset > 0) return false;
  const item = itemAround($cursor);
  if (item && isFirstLine($cursor)) {
    // Right after "- " or "1. " started the list, bring back what was typed.
    if (item === 'listItem' && editor.commands.undoInputRule()) return true;
    return editor.commands.liftListItem(item);
  }

  const $start = editor.state.doc.resolve($cursor.before());
  if (!$start.nodeBefore || !isList($start.nodeBefore)) return false;
  const above = Selection.findFrom($start, -1);
  return above instanceof TextSelection && joinLines(editor, above.head, $cursor.pos);
}

/** Forward delete at the end of a line, next to or inside a list. */
function handleDelete(editor: Editor): boolean {
  const $cursor = getCursor(editor);
  if (!$cursor || $cursor.parentOffset < $cursor.parent.content.size) return false;
  const below = Selection.findFrom(editor.state.doc.resolve($cursor.after()), 1);
  if (!(below instanceof TextSelection)) return false;
  if (!itemAround($cursor) && !itemAround(below.$head)) return false;
  return joinLines(editor, $cursor.pos, below.head);
}

/** At the start of an item, adds an empty one above it. Splitting would leave the tick on the empty one. */
function handleEnter(editor: Editor): boolean {
  const $cursor = getCursor(editor);
  if (!$cursor || $cursor.parentOffset > 0 || $cursor.parent.content.size === 0) return false;
  if (itemAround($cursor) !== 'taskItem' || !isFirstLine($cursor)) return false;
  return editor.commands.command(({ tr, state }) => {
    tr.insert($cursor.before(-1), state.schema.nodes.taskItem.createAndFill()!).scrollIntoView();
    return true;
  });
}

/** A to-do. Its keys also cover bullet and numbered lists, which need the same fixes. */
export const ChecklistItem = TaskItem.extend({
  addKeyboardShortcuts() {
    const parent = this.parent?.() ?? {};
    const backspace = () => handleBackspace(this.editor);
    const forwardDelete = () => handleDelete(this.editor);
    return {
      ...parent,
      Enter: (props) => handleEnter(this.editor) || parent.Enter(props),
      // The first item can't be nested. Without this, Tab would leave the editor.
      Tab: (props) => parent.Tab(props) || itemAround(this.editor.state.selection.$from) === 'taskItem',
      Backspace: backspace,
      'Mod-Backspace': backspace,
      'Alt-Backspace': backspace,
      Delete: forwardDelete,
      'Mod-Delete': forwardDelete,
      'Alt-Delete': forwardDelete,
      'Mod-Shift-7': () => toggleList(this.editor, 'orderedList'),
      'Mod-Shift-8': () => toggleList(this.editor, 'bulletList'),
      'Mod-Shift-9': () => toggleList(this.editor, 'taskList'),
    };
  },

  addInputRules() {
    return [
      ...(this.parent?.() ?? []),
      // "- [ ] ": the dash has already started a bullet list by the time the brackets are typed.
      new InputRule({
        find: /^\[([ x]?)\]\s$/,
        handler: ({ state, range, match }) => {
          const { tr } = state;
          const $from = state.doc.resolve(range.from);
          if ($from.depth < 3 || $from.node(-1).type.name !== 'listItem' || $from.index(-1) !== 0) return null;
          if ($from.node(-2).childCount !== 1) return null;
          tr.delete(range.from, range.to);
          convertList(tr, $from.before(-2), 'taskList', { checked: match[1] === 'x' });
        },
      }),
    ];
  },

  addNodeView() {
    const createView = this.parent!();
    return (props) => {
      const view = createView(props);
      const item = view.dom as HTMLElement;
      const label = item.querySelector('label')!;
      const box = label.querySelector('input')!;
      const { editor, getPos } = props;

      // A press beside the box ticks it too, and mustn't move the cursor. The
      // browser would focus the box, so it's ticked from here instead.
      label.addEventListener('mousedown', (event) => event.preventDefault());
      label.addEventListener('click', (event) => {
        if (event.target === box) return;
        event.preventDefault();
        box.click();
      });

      // TipTap's own handler also focuses the editor, which on a phone opens the
      // keyboard and jumps to the cursor. Capturing here keeps it from running.
      item.addEventListener('change', (event) => {
        if (event.target !== box) return;
        event.stopPropagation();
        const position = typeof getPos === 'function' ? getPos() : undefined;
        if (!editor.isEditable || position === undefined) {
          box.checked = !box.checked;
          return;
        }
        editor.view.dispatch(editor.state.tr.setNodeAttribute(position, 'checked', box.checked));
      }, true);
      return view;
    };
  },
});
