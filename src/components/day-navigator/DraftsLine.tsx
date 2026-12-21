import React from 'react';
import { X } from 'lucide-react';
import type { JournalEntry } from '@/types';
import { getSearchableText, hasBodyContent } from '@/utils/journalEntryMapper';
import { formatShortDate } from '@/utils/dateUtils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface DraftsLineProps {
  drafts: JournalEntry[];
  onOpen: (draft: JournalEntry) => void;
  onDelete: (draft: JournalEntry) => void;
}

const PREVIEW_LENGTH = 80;
const previewOf = ({ content, track }: JournalEntry) => {
  const text = getSearchableText(content).slice(0, PREVIEW_LENGTH);
  if (text) return text;
  // Without text it can still hold something worth keeping.
  if (/<img\b/i.test(content)) return 'Photo';
  if (hasBodyContent(content)) return 'Letter to your future self';
  return track?.name || 'Empty draft';
};

/** One line above the entries for unfinished writing. */
const DraftsLine: React.FC<DraftsLineProps> = ({ drafts, onOpen, onDelete }) => {
  if (drafts.length === 0) return null;
  const [newest] = drafts;

  return (
    <div className="flex items-center gap-4 border-b border-border pb-1 mb-9 md:mb-14 text-sm text-muted-foreground">
      <span className="min-w-0 flex-1 truncate ph-no-capture">Draft: {previewOf(newest)}</span>
      {drafts.length > 1 && (
        <Popover>
          <PopoverTrigger className="quiet-action shrink-0">All {drafts.length} drafts</PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-1.5">
            <ul className="max-h-72 overflow-y-auto ph-no-capture">
              {drafts.map((draft) => (
                <li key={draft.id} className="flex items-center rounded-md hover:bg-accent">
                  <button type="button" className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => onOpen(draft)}>
                    <span className="block truncate text-sm">{previewOf(draft)}</span>
                    <span className="block text-xs text-muted-foreground">{formatShortDate(draft.date)}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete draft"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => onDelete(draft)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
      <button
        type="button"
        onClick={() => onOpen(newest)}
        className="shrink-0 min-h-[2.75rem] font-medium text-primary hover:underline underline-offset-4"
      >
        Continue
      </button>
    </div>
  );
};

export default DraftsLine;
