import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import FutureLetterCard from '@/components/journal/future-letters/FutureLetterCard';
import { useReplyDrafts } from '@/components/journal/future-letters/useReplyDrafts';
import { useLettersWithoutEntry } from '@/hooks/useFutureLetters';

/** Letters you've read whose entry was deleted. Shown only if there are any. */
export const LettersSettings: React.FC = () => {
  const { letters, openLetter, saveReply } = useLettersWithoutEntry();
  const { replyDrafts, onReplyDraftChange } = useReplyDrafts();
  if (letters.length === 0) return null;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Letters from deleted entries</CardTitle>
        <CardDescription>Letters to your future self whose entry is gone</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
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
      </CardContent>
    </Card>
  );
};
