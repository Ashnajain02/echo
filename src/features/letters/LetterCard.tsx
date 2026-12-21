import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import type { FutureLetter } from '@/types';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/errors';
import { formatEntryDateWithYear } from '@/utils/dateUtils';
import { cn } from '@/lib/utils';
import { arrivalLabel } from './delivery';
import { OPENING_SECONDS } from './Envelope';
import { withoutSalutation } from './letters';
import { LetterInEnvelope } from './LetterInEnvelope';
import { LetterRow } from './LetterRow';
import { LetterTextarea, LETTER_TEXT_CLASS } from './LetterTextarea';
import { useHasArrived } from './useLetters';

interface LetterCardProps {
  letter: FutureLetter;
  /** The weather it was written in, for its stamp. */
  scene?: WeatherScene | null;
  /** Called right when the envelope is clicked, not when it has finished opening. */
  onOpen: (letter: FutureLetter) => void;
  onSaveReply: (letter: FutureLetter, reply: string) => Promise<void>;
  /** A half-written reply, kept by the parent: the card is rebuilt whenever its entry's text changes. */
  replyDraft: string | undefined;
  onReplyDraftChange: (letterId: string, draft: string | undefined) => void;
  /** Goes to the entry the letter was written in, when it's read somewhere else. */
  onShowEntry?: () => void;
  /** Around the envelope, before the letter is open. */
  rowClassName?: string;
}

const ROW_HEIGHT = 56;
const WRITING_STARTS_AT = 0.25;
const SECONDS_PER_WORD = 0.05;
const LONGEST_WRITING_SECONDS = 2.5;

/** Opening a letter removes the button that was pressed, so the keyboard goes on from the letter. */
function moveFocusTo(letter: HTMLElement | null) {
  const isFocusFree = !document.activeElement || document.activeElement === document.body;
  if (isFocusFree) letter?.focus({ preventScroll: true });
}

/** Words and the spaces between them. */
const splitWords = (text: string) => text.split(/(\s+)/);
const writingSeconds = (wordCount: number) => Math.min(wordCount * SECONDS_PER_WORD, LONGEST_WRITING_SECONDS);

/** The words appear one after another, as if being written. */
const InkedText: React.FC<{ text: string }> = ({ text }) => {
  const parts = splitWords(text);
  const delay = writingSeconds(parts.length) / parts.length;
  return (
    <>
      {parts.map((part, index) => (
        <span key={index} className="letter-ink" style={{ animationDelay: `${WRITING_STARTS_AT + index * delay}s` }}>{part}</span>
      ))}
    </>
  );
};

/**
 * A letter from sealed to answered, always in the same spot. One click opens
 * it: the envelope grows and its note rises out.
 */
const LetterCard: React.FC<LetterCardProps> = ({
  letter,
  scene = null,
  onOpen,
  onSaveReply,
  replyDraft = '',
  onReplyDraftChange,
  onShowEntry,
  rowClassName = 'my-5',
}) => {
  const isStill = useReducedMotion();
  const hasArrived = useHasArrived(letter.deliverAt);
  const [openedHere, setOpenedHere] = useState<'no' | 'opening' | 'yes'>('no');
  const [isSavingReply, setIsSavingReply] = useState(false);
  const isFresh = openedHere === 'yes';
  const isOpen = isFresh || (openedHere === 'no' && letter.openedAt !== undefined);
  const message = withoutSalutation(letter.message);
  const writtenOn = formatEntryDateWithYear(letter.createdAt);

  const openingTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(openingTimer.current), []);

  // Doesn't wait for the write: the message is already here to be read.
  const open = () => {
    if (openedHere !== 'no') return;
    setOpenedHere('opening');
    onOpen(letter);
    openingTimer.current = window.setTimeout(() => setOpenedHere('yes'), isStill ? 0 : OPENING_SECONDS * 1000);
  };

  const saveReply = async () => {
    const reply = replyDraft.trim();
    if (!reply || isSavingReply) return;
    setIsSavingReply(true);
    try {
      await onSaveReply(letter, reply);
      onReplyDraftChange(letter.id, undefined);
    } catch (error) {
      // The reply stays in the box, so nothing is lost.
      toast.error(getErrorMessage(error, "Couldn't save your reply. Please try again."));
    } finally {
      setIsSavingReply(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!isOpen ? (
        <motion.div
          key="envelope"
          className={rowClassName}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
          {hasArrived || openedHere === 'opening' ? (
            <LetterRow
              title="A letter from your past self"
              detail={`Written ${writtenOn}`}
              scene={scene}
              action="Open"
              onClick={open}
              isOpen={openedHere === 'opening'}
            />
          ) : (
            <LetterRow title="A letter to your future self" detail={arrivalLabel(letter.deliverAt)} scene={scene} />
          )}
        </motion.div>
      ) : (
        <motion.section
          key="letter"
          ref={isFresh ? moveFocusTo : undefined}
          tabIndex={-1}
          aria-label={`Your letter from ${writtenOn}`}
          className="my-6 flex flex-col justify-end outline-none [clip-path:inset(0_-2rem_-2rem)]"
          initial={{ opacity: 0, height: ROW_HEIGHT }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: isStill ? 0 : 0.8, ease: [0.16, 1, 0.3, 1] }}
        >
          <LetterInEnvelope
            scene={scene}
            writtenAt={letter.createdAt}
            front={letter.reply ? (
              <>
                <div className="text-sm text-muted-foreground">
                  You wrote back{letter.repliedAt !== undefined && ` on ${formatEntryDateWithYear(letter.repliedAt)}`}
                </div>
                <div className={cn(LETTER_TEXT_CLASS, 'mt-1')}>{letter.reply}</div>
              </>
            ) : (
              <div
                className={cn('flex min-h-9 items-end gap-3', isFresh && 'letter-ink')}
                // Once there's something to answer.
                style={{ animationDelay: `${WRITING_STARTS_AT + writingSeconds(splitWords(message).length)}s` }}
              >
                <LetterTextarea
                  value={replyDraft}
                  onChange={(e) => onReplyDraftChange(letter.id, e.target.value)}
                  aria-label="Write back"
                  placeholder="Write back..."
                  disabled={isSavingReply}
                  className="flex-1 self-center"
                />
                {replyDraft.trim() && (
                  <Button size="sm" onClick={saveReply} disabled={isSavingReply} className="shrink-0">
                    {isSavingReply ? 'Saving...' : 'Save'}
                  </Button>
                )}
              </div>
            )}
          >
            <div className={LETTER_TEXT_CLASS}>{isFresh ? <InkedText text={message} /> : message}</div>
          </LetterInEnvelope>
          {onShowEntry && (
            <button type="button" onClick={onShowEntry} className="quiet-action mt-1 self-start">
              Go to the day you wrote this
            </button>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
};

export default LetterCard;
