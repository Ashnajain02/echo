import React from 'react';
import LetterCard from '@/features/letters/LetterCard';
import { useReplyDrafts } from '@/features/letters/useReplyDrafts';
import { SettingsGroup } from './SettingsList';
import { useLettersWithoutEntry } from '@/features/letters/useLetters';

/** Letters you've read whose entry was deleted. Shown only if there are any. */
export const LettersSettings: React.FC = () => {
  const { letters, openLetter, saveReply } = useLettersWithoutEntry();
  const { replyDrafts, onReplyDraftChange } = useReplyDrafts();
  if (letters.length === 0) return null;

  return (
    <SettingsGroup title="Letters from deleted entries">
      {letters.map((letter) => (
        <LetterCard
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
