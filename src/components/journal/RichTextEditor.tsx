
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Button } from '@/components/ui/button';
import { Bold, Italic, Underline as UnderlineIcon, ImagePlus, List, ListOrdered, CheckSquare, Mail, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';
import { getImagePath, isImageLinkExpired, signImagePath, uploadJournalImage, MAX_IMAGE_BYTES } from '@/utils/journalImages';
import { FutureLetterNode } from '@/features/letters/letterNode';
import { useFeature } from '@/lib/features';
import { ENTRY_PROSE_CLASS } from './InteractiveContent';
import { insertBlock } from './insertBlock';

interface RichTextEditorProps {
  content: string;
  onChange: (content: string) => void;
  /** Publishing or saving during an upload would leave the photo out. */
  onUploadingChange?: (isUploading: boolean) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** Where to put the toolbar. Without one it sits above the text. */
  toolbarContainer?: HTMLElement | null;
}

interface ToolbarButtonProps {
  label: string;
  onClick: () => void;
  /** Omit for buttons that insert something rather than toggle a format. */
  isActive?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({ label, onClick, isActive, disabled, children }) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    // Keeps the cursor in the text, and a phone's keyboard open.
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    disabled={disabled}
    title={label}
    aria-label={label}
    aria-pressed={isActive}
    className={cn('text-muted-foreground', isActive && 'bg-accent text-foreground')}
  >
    {children}
  </Button>
);

const RichTextEditor: React.FC<RichTextEditorProps> = ({
  content,
  onChange,
  onUploadingChange,
  placeholder = "Write your thoughts...",
  className,
  disabled = false,
  toolbarContainer,
}) => {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const [isUploading, setIsUploading] = useState(false);
  useEffect(() => onUploadingChange?.(isUploading), [isUploading, onUploadingChange]);
  const { hasAccess: canWriteLetters, explainLock } = useFeature('letters');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        bulletList: {
          HTMLAttributes: {
            class: 'list-disc pl-5 my-2',
          },
        },
        orderedList: {
          HTMLAttributes: {
            class: 'list-decimal pl-5 my-2',
          },
        },
        listItem: {
          HTMLAttributes: {
            class: 'my-1',
          },
        },
      }),
      Underline,
      Image.configure({
        HTMLAttributes: {
          class: 'rounded-md max-w-full my-4',
        },
      }),
      Placeholder.configure({
        placeholder,
        emptyEditorClass: 'is-editor-empty',
      }),
      TaskList.configure({
        HTMLAttributes: {
          class: 'task-list',
        },
      }),
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          class: 'task-item',
        },
      }),
      FutureLetterNode,
    ],
    content,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      // A picture linked from another site tells that site whenever the entry is
      // opened, and disappears if they remove it.
      transformPastedHTML: (html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const outside = Array.from(doc.querySelectorAll('img')).filter((img) => !getImagePath(img.getAttribute('src')));
        if (outside.length === 0) return html;
        outside.forEach((img) => img.remove());
        toast.info("Pictures from other sites weren't added. Save them first, then use the photo button.");
        return doc.body.innerHTML;
      },
      attributes: {
        class: cn('max-w-none focus:outline-none min-h-[200px]', ENTRY_PROSE_CLASS),
      },
    },
  });

  useEffect(() => {
    // `false`: switching to read-only isn't an edit.
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  // Photo links expire. Replace old ones in the document, so they show here and
  // get saved with the next edit. It isn't an edit itself.
  useEffect(() => {
    if (!editor) return;
    const expired = new Set<string>();
    editor.state.doc.descendants((node) => {
      const src = node.type.name === 'image' ? (node.attrs.src as string) : '';
      if (getImagePath(src) && isImageLinkExpired(src)) expired.add(src);
    });

    expired.forEach(async (src) => {
      try {
        const fresh = await signImagePath(getImagePath(src)!, true);
        if (editor.isDestroyed) return;
        const { tr } = editor.state;
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'image' && node.attrs.src === src) tr.setNodeAttribute(pos, 'src', fresh);
        });
        editor.view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
      } catch (error) {
        logger.error('RichTextEditor', 'failed to refresh image link:', error);
      }
    });
  }, [editor]);

  const handleImageUpload = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error("That file isn't a photo.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('That photo is too big. The limit is 5 MB.');
      return;
    }
    if (!editor || !userId || disabled) return;

    setIsUploading(true);
    try {
      const src = await uploadJournalImage(file, userId);
      if (editor.isDestroyed) return;
      insertBlock(editor, 'image', { src });
      editor.commands.focus();
    } catch (error) {
      logger.error('RichTextEditor', 'failed to upload image:', error);
      toast.error("Couldn't add that photo. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }, [editor, userId, disabled]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageUpload(file);
    }
    // Reset input
    e.target.value = '';
  }, [handleImageUpload]);

  const handleInsertFutureLetter = useCallback(() => {
    if (!editor) return;
    if (!canWriteLetters) {
      explainLock();
      return;
    }
    // No .focus(): the letter focuses itself, and the editor would take it back.
    insertBlock(editor, 'futureLetter');
  }, [editor, canWriteLetters, explainLock]);

  if (!editor) {
    return null;
  }

  const toolbar = (
    <div
      role="toolbar"
      aria-label="Formatting"
      className={cn('flex flex-wrap items-center', toolbarContainer !== undefined ? 'justify-center' : 'border-b border-border pb-2 -mx-3')}
    >
      <ToolbarButton
        label="Bold"
        onClick={() => editor.chain().focus().toggleBold().run()}
        isActive={editor.isActive('bold')}
        disabled={disabled}
      >
        <Bold className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        onClick={() => editor.chain().focus().toggleItalic().run()}
        isActive={editor.isActive('italic')}
        disabled={disabled}
      >
        <Italic className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Underline"
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        isActive={editor.isActive('underline')}
        disabled={disabled}
      >
        <UnderlineIcon className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        isActive={editor.isActive('bulletList')}
        disabled={disabled}
      >
        <List className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={editor.isActive('orderedList')}
        disabled={disabled}
      >
        <ListOrdered className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Checklist"
        onClick={() => editor.chain().focus().toggleTaskList().run()}
        isActive={editor.isActive('taskList')}
        disabled={disabled}
      >
        <CheckSquare className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Add a photo"
        onClick={() => fileInputRef.current?.click()}
        disabled={disabled || isUploading}
      >
        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
      </ToolbarButton>
      <ToolbarButton
        label="Write to your future self"
        onClick={handleInsertFutureLetter}
        disabled={disabled}
      >
        <Mail className="h-4 w-4" />
      </ToolbarButton>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );

  return (
    <div className={cn("space-y-4", className)}>
      {toolbarContainer === undefined ? toolbar : toolbarContainer && createPortal(toolbar, toolbarContainer)}
      <EditorContent editor={editor} />
    </div>
  );
};

export default RichTextEditor;
