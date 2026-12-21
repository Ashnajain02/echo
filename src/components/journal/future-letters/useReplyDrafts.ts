import { useCallback, useState } from 'react';

/** Half-written replies by letter id, for FutureLetterCard. */
export function useReplyDrafts() {
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string | undefined>>({});
  const onReplyDraftChange = useCallback((letterId: string, draft: string | undefined) => {
    setReplyDrafts((prev) => ({ ...prev, [letterId]: draft }));
  }, []);
  return { replyDrafts, onReplyDraftChange };
}
