import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NodeViewWrapper, NodeViewProps } from '@tiptap/react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DELIVERY_OPTIONS, arrivalLabel, delayLabel, type DeliveryDelay } from './delivery';
import { hasWords } from './letters';
import { LetterInEnvelope } from './LetterInEnvelope';
import { LetterRow } from './LetterRow';
import { LetterTextarea } from './LetterTextarea';
import { useLetterScene } from './letterScene';
import { useLetter } from './useLetters';

const MAX_LETTER_LENGTH = 5000;

/** Runs once the editor has put this letter's new contents on the page. */
const afterRender = (action: () => void) => setTimeout(action, 50);

/**
 * A letter inside the editor. Write it, then pick when it should arrive, which
 * also seals it. Until the entry is published it can be opened again and changed.
 */
const LetterNodeView: React.FC<NodeViewProps> = ({ editor, node, updateAttributes, deleteNode }) => {
  const { message, sealed, deliverIn, letterId } = node.attrs as {
    message: string;
    sealed: boolean;
    deliverIn: string | null;
    letterId: string | null;
  };
  const scene = useLetterScene();
  const [writtenAt] = useState(() => Date.now());
  const [draft, setDraft] = useState(message);
  const [wasJustSealed, setWasJustSealed] = useState(false);
  // The message leaves the entry once it has been sent.
  const isSent = sealed && !message;
  const sentLetter = useLetter(isSent ? letterId : null);

  // Undo/redo and edits from elsewhere change the attribute directly.
  useEffect(() => setDraft(message), [message]);

  // `autoFocus` doesn't work here: React applies it before the editor has put
  // this on the page, so the letter would be typed into the entry instead.
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Not when reopening a draft that has a half-written letter in it.
  const [startsEmpty] = useState(!message);
  useEffect(() => {
    if (!startsEmpty) return;
    const timer = setTimeout(() => textareaRef.current?.focus());
    return () => clearTimeout(timer);
  }, [startsEmpty]);

  const sealedRef = useRef<HTMLDivElement>(null);
  // A phone's keyboard would otherwise cover the delivery choices. Not while
  // editing earlier words, which would then be scrolled away from.
  const choicesRef = useRef<HTMLDivElement>(null);
  const showChoices = useCallback(() => requestAnimationFrame(() => {
    const textarea = textareaRef.current;
    if (!textarea || document.activeElement !== textarea) return;
    if (textarea.selectionStart === textarea.value.length) choicesRef.current?.scrollIntoView({ block: 'nearest' });
  }), []);
  useEffect(() => {
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', showChoices);
    return () => viewport?.removeEventListener('resize', showChoices);
  }, [showChoices]);

  const returnToEntry = () => afterRender(() => {
    if (editor.isDestroyed) return;
    editor.view.focus();
    // Sealed, a letter is much shorter, which can leave it above the screen.
    sealedRef.current?.scrollIntoView({ block: 'nearest' });
  });

  // The editor is locked while the entry is being saved, and a change made then
  // would be lost. This part of it isn't locked along with the rest.
  const isLocked = () => !editor.isEditable;

  const seal = (delay: DeliveryDelay) => {
    if (isLocked()) return;
    setWasJustSealed(true);
    // The id never changes after this, so sending the letter again, even edited,
    // can't create a second one.
    updateAttributes({ message: draft.trim(), sealed: true, deliverIn: delay, letterId: letterId ?? crypto.randomUUID() });
    returnToEntry();
  };

  const unseal = () => {
    if (isLocked()) return;
    updateAttributes({ sealed: false });
    afterRender(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  };

  const isBlank = !hasWords(draft);
  const remove = () => {
    if (isLocked()) return;
    if (!isBlank && !window.confirm('Delete this letter? This cannot be undone.')) return;
    deleteNode();
    returnToEntry();
  };

  /**
   * Tapping anywhere but the words would move the cursor to the entry, and on a
   * phone also move the page, so a button could slip away from under a finger.
   */
  const keepWriting = (e: React.MouseEvent) => {
    const target = e.target as Element;
    if (target === textareaRef.current) return;
    e.preventDefault();
    if (target.closest('.letter-note')) textareaRef.current?.focus();
  };

  if (isSent) {
    return (
      <NodeViewWrapper className="my-5" contentEditable={false}>
        <LetterRow
          title="A letter to your future self"
          scene={scene}
          detail={sentLetter && (sentLetter.openedAt ? 'Opened' : arrivalLabel(sentLetter.deliverAt))}
        />
      </NodeViewWrapper>
    );
  }

  if (sealed) {
    return (
      <NodeViewWrapper className="my-5" contentEditable={false}>
        <div ref={sealedRef} className="scroll-my-10">
          <LetterRow
            title="A letter to your future self"
            scene={scene}
            detail={`Arrives in ${delayLabel(deliverIn)}`}
            action="Edit"
            onClick={unseal}
            startsOpen={wasJustSealed}
          />
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className="my-6 animate-in fade-in duration-500"
      contentEditable={false}
      data-unsealed-letter={isBlank ? undefined : ''}
      onMouseDown={keepWriting}
    >
      <LetterInEnvelope
        scene={scene}
        writtenAt={writtenAt}
        front={
          <div ref={choicesRef} role="group" aria-label="Seal and deliver in" className="scroll-mb-7">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              Seal and deliver in
              <Button type="button" variant="ghost" size="icon" onClick={remove} aria-label="Remove this letter" className="-mr-3">
                <X />
              </Button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {DELIVERY_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  disabled={isBlank}
                  onClick={() => seal(value)}
                  // The touch area reaches past the outline.
                  className="relative min-h-9 after:absolute after:-inset-x-[3px] after:-bottom-2 after:-top-1 rounded-full border border-input px-2 text-sm text-muted-foreground transition-colors enabled:hover:border-primary enabled:hover:bg-primary enabled:hover:text-primary-foreground disabled:opacity-50 sm:px-3"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <LetterTextarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => {
            if (isLocked()) return;
            setDraft(e.target.value);
            // Kept in the document so an unsealed letter survives auto-save.
            updateAttributes({ message: e.target.value });
            showChoices();
          }}
          onFocus={showChoices}
          onKeyDown={(e) => {
            if (!draft && (e.key === 'Backspace' || e.key === 'Escape')) {
              e.preventDefault();
              remove();
            }
          }}
          aria-label="A letter to your future self"
          placeholder="I hope you..."
          maxLength={MAX_LETTER_LENGTH}
          className="min-h-[3.5rem] sm:min-h-[5.1rem]"
        />
      </LetterInEnvelope>
    </NodeViewWrapper>
  );
};

export default LetterNodeView;
