import React from 'react';
import { cn } from '@/lib/utils';

/** The entry's own font, a little smaller, to fit the note. */
export const LETTER_TEXT_CLASS = 'text-base leading-[1.7] whitespace-pre-wrap break-words';

type LetterTextareaProps = React.ComponentPropsWithoutRef<'textarea'> & { value: string };

/** Writing straight onto the note: no box, and as tall as what's written. */
export const LetterTextarea = React.forwardRef<HTMLTextAreaElement, LetterTextareaProps>(
  ({ value, className, ...props }, ref) => (
    // The hidden copy of the text gives both of them their height.
    <div className={cn('grid [&>*]:[grid-area:1/1]', className)}>
      <div aria-hidden="true" className={cn(LETTER_TEXT_CLASS, 'invisible min-w-0')}>{`${value} `}</div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        className={cn(
          LETTER_TEXT_CLASS,
          'h-full w-full min-w-0 resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground',
        )}
        {...props}
      />
    </div>
  ),
);
LetterTextarea.displayName = 'LetterTextarea';
