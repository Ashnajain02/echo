import React, { useEffect, useState } from 'react';
import { scrollBehavior } from '@/lib/motion';
import { useJournal } from '@/contexts/JournalContext';
import type { FutureLetter } from '@/types';
import LetterCard from './LetterCard';
import { sceneOf } from './letterScene';
import { useArrivedLetters } from './useLetters';
import { hasReplyDraft, useReplyDrafts } from './useReplyDrafts';

/** Further than this, scrolling would rush past months of entries and their weather. */
const LONGEST_SMOOTH_SCROLL_SCREENS = 3;

function goToEntry(entryId: string) {
  const entry = document.getElementById(`entry-${entryId}`);
  if (!entry) return;
  const isFar = Math.abs(entry.getBoundingClientRect().top) > LONGEST_SMOOTH_SCROLL_SCREENS * window.innerHeight;
  entry.scrollIntoView({ behavior: isFar ? 'instant' : scrollBehavior(), block: 'start' });
  if (isFar) entry.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
}

interface OpenedLetter extends FutureLetter {
  /** Whether its entry was there when it was opened. If it no longer is, both were deleted. */
  hadEntry: boolean;
}

/** Letters opened at the top of the journal, for coming back to one with an unfinished reply. */
let lastOpened: OpenedLetter[] = [];

/**
 * New letters, at the top of the journal, opened and read right there: nobody is
 * moved away from where they are. Its entry, which can be a year of scrolling
 * away, is one click under the letter. A letter that was opened stays here until
 * the page is left; after that it's in its entry. One with an unfinished reply
 * is still here afterwards.
 */
const ArrivedLetters: React.FC = () => {
  const { dueLetters, attachedLetters, openLetter, saveReply } = useArrivedLetters();
  const { entries } = useJournal();
  const { replyDrafts, onReplyDraftChange } = useReplyDrafts();
  // Opening a letter takes it off the list of new ones, so it's kept here.
  const [openedHere, setOpenedHere] = useState(() => lastOpened.filter(({ id }) => hasReplyDraft(id)));
  useEffect(() => { lastOpened = openedHere; }, [openedHere]);

  const isOpenedHere = (letter: FutureLetter) => openedHere.some(({ id }) => id === letter.id);
  const entryOf = (letter: FutureLetter) => entries.find((entry) => entry.id === letter.sourceEntryId);
  const wasDeleted = (letter: OpenedLetter) => letter.hadEntry && !entryOf(letter);
  const withLatestReply = (letter: FutureLetter): FutureLetter => {
    const { reply, repliedAt } = attachedLetters.find(({ id }) => id === letter.id) ?? {};
    return reply ? { ...letter, reply, repliedAt } : letter;
  };
  const letters = [...openedHere.filter((letter) => !wasDeleted(letter)).map(withLatestReply), ...dueLetters.filter((letter) => !isOpenedHere(letter))]
    .sort((a, b) => a.deliverAt.localeCompare(b.deliverAt) || a.id.localeCompare(b.id));

  const handleOpen = (letter: FutureLetter) => {
    setOpenedHere((prev) => [...prev, { ...letter, openedAt: Date.now(), hadEntry: !!entryOf(letter) }]);
    void openLetter(letter);
  };

  const handleSaveReply = async (letter: FutureLetter, reply: string) => {
    await saveReply(letter, reply);
    setOpenedHere((prev) => prev.map((other) => (other.id === letter.id ? { ...other, reply, repliedAt: Date.now() } : other)));
  };

  return letters.map((letter) => {
    const sourceEntry = entryOf(letter);
    return (
      <LetterCard
        key={letter.id}
        letter={letter}
        scene={sceneOf(sourceEntry)}
        onOpen={handleOpen}
        onSaveReply={handleSaveReply}
        replyDraft={replyDrafts[letter.id]}
        onReplyDraftChange={onReplyDraftChange}
        onShowEntry={sourceEntry && (() => goToEntry(sourceEntry.id))}
        rowClassName="border-b border-border py-3"
      />
    );
  });
};

export default ArrivedLetters;
