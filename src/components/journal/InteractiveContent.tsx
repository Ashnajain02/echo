
import React, { useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { cn } from '@/lib/utils';
import { getImagePath, isImageLinkExpired, refreshImageElement, ORIGINAL_SRC_ATTR } from '@/utils/journalImages';
import { serializeEntryContent } from '@/features/letters/liveLetterDom';

interface InteractiveContentProps {
  content: string;
  onContentChange?: (newContent: string) => void;
  className?: string;
  disabled?: boolean;
}

/**
 * Single source of truth for the editorial typography applied to a journal
 * entry's body text. Reused by:
 *   - <InteractiveContent>  — read mode
 *   - <RichTextEditor>      — edit mode (via editorProps.attributes.class)
 *
 * Keep this in one place so reading and editing the same entry render
 * identically and the landing-page demo matches a signed-in user's view.
 */
export const ENTRY_PROSE_CLASS = 'text-[1.0625rem] leading-[1.8] break-words';

/**
 * Renders journal entry content with interactive checkboxes.
 * When a checkbox is toggled, it updates the content HTML and calls onContentChange.
 */
const InteractiveContent: React.FC<InteractiveContentProps> = ({
  content,
  onContentChange,
  className,
  disabled = false
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const shownContentRef = useRef<string | null>(null);

  // Set by hand, not with dangerouslySetInnerHTML. A ticked item comes back as
  // new `content` that is already on screen, and drawing it again would replace
  // everything in the entry, making its photos and open letters flash.
  useLayoutEffect(() => {
    if (!containerRef.current || content === shownContentRef.current) return;
    containerRef.current.innerHTML = content;
    shownContentRef.current = content;
  }, [content]);

  // Handle checkbox changes
  const handleCheckboxChange = useCallback((e: Event) => {
    if (disabled) return;
    
    const target = e.target as HTMLInputElement;
    if (target.type !== 'checkbox') return;
    
    // Find the parent li element
    const listItem = target.closest('li[data-type="taskItem"]');
    if (!listItem) return;
    
    // Update the data-checked attribute
    const isChecked = target.checked;
    listItem.setAttribute('data-checked', isChecked.toString());
    
    // Get the updated HTML from the container. Serialize through
    // serializeEntryContent, never raw innerHTML: an arrived future letter has
    // a live React card portalled in next to its chip, and that markup must
    // not be persisted as part of the entry.
    if (containerRef.current && onContentChange) {
      const newContent = serializeEntryContent(containerRef.current);
      shownContentRef.current = newContent;
      onContentChange(newContent);
    }
  }, [onContentChange, disabled]);

  // Set up event listeners for checkbox changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Use event delegation for checkbox changes
    container.addEventListener('change', handleCheckboxChange);

    return () => {
      container.removeEventListener('change', handleCheckboxChange);
    };
  }, [handleCheckboxChange]);

  // Update checkbox states when content changes externally
  useEffect(() => {
    if (!containerRef.current) return;
    
    // Sync checkbox checked states with data-checked attributes
    const taskItems = containerRef.current.querySelectorAll('li[data-type="taskItem"]');
    taskItems.forEach((item) => {
      const checkbox = item.querySelector('input[type="checkbox"]');
      const isChecked = item.getAttribute('data-checked') === 'true';
      if (checkbox && (checkbox as HTMLInputElement).checked !== isChecked) {
        (checkbox as HTMLInputElement).checked = isChecked;
      }
    });
  }, [content]);

  // Photo links expire, so swap an old one for a fresh one. This changes only
  // what's on screen; serializeEntryContent puts the stored link back.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src');
      if (getImagePath(src) && isImageLinkExpired(src!)) void refreshImageElement(img);
    });

    // `error` doesn't bubble, hence the capture listener. One retry per image.
    const handleError = (e: Event) => {
      const img = e.target;
      if (img instanceof HTMLImageElement && !img.hasAttribute(ORIGINAL_SRC_ATTR)) void refreshImageElement(img);
    };
    container.addEventListener('error', handleError, true);
    return () => container.removeEventListener('error', handleError, true);
  }, [content]);

  return (
    <div
      ref={containerRef}
      className={cn(
        'interactive-content max-w-none',
        ENTRY_PROSE_CLASS,
        className,
      )}
    />
  );
};

export default InteractiveContent;
