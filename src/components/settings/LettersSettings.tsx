import React from 'react';
import FutureLetterCard from '@/components/journal/future-letters/FutureLetterCard';
import { useReplyDrafts } from '@/components/journal/future-letters/useReplyDrafts';
import { SettingsGroup } from './SettingsList';
import { useLettersWithoutEntry } from '@/hooks/useFutureLetters';

/** Letters you've read whose entry was deleted. Shown only if there are any. */
export const LettersSettings: React.FC = () => {
  const { letters, openLetter, saveReply } = useLettersWithoutEntry();
  const { replyDrafts, onReplyDraftChange } = useReplyDrafts();
  if (letters.length === 0) return null;

  return (
    <SettingsGroup title="Letters from deleted entries">
      {letters.map((letter) => (
        <FutureLetterCard
          key={letter.id}
          letter={letter}
          onOpen={openLetter}
          onSaveReply={saveReply}
          replyDraft={replyDrafts[letter.id]}
          onReplyDraftChange={onReplyDraftChange}
        />
      ))}
    </SettingsGroup>
  );
};
