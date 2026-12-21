import { useSyncExternalStore } from 'react';

type ReplyDrafts = Readonly<Record<string, string | undefined>>;

/**
 * Half-written replies by letter id. In memory only, and outside React, so one
 * survives a search or a visit to another page, and is there wherever its
 * letter shows up.
 */
let replyDrafts: ReplyDrafts = {};
const listeners = new Set<() => void>();

function setReplyDrafts(next: ReplyDrafts) {
  replyDrafts = next;
  listeners.forEach((listener) => listener());
}

const onReplyDraftChange = (letterId: string, draft: string | undefined) =>
  setReplyDrafts({ ...replyDrafts, [letterId]: draft });

export const hasReplyDraft = (letterId: string) => !!replyDrafts[letterId]?.trim();

/** For signing out: another user must never see these. */
export const clearReplyDrafts = () => setReplyDrafts({});

const warnBeforeClosing = (event: BeforeUnloadEvent) => {
  if (Object.keys(replyDrafts).some(hasReplyDraft)) event.preventDefault();
};

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('beforeunload', warnBeforeClosing);
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReplyDrafts() {
  return { replyDrafts: useSyncExternalStore(subscribe, () => replyDrafts), onReplyDraftChange };
}
