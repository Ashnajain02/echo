import { useEffect, useState, type RefObject } from 'react';
import type { FutureLetter } from '@/types';
import { CHIP_SELECTOR, ensureLiveHost, removeLiveHost } from './liveLetterDom';

interface LetterHost {
  letterId: string;
  mountEl: HTMLElement;
}

interface LetterPortal {
  letter: FutureLetter;
  mountEl: HTMLElement;
}

function sameHosts(a: LetterHost[], b: LetterHost[]): boolean {
  return a.length === b.length && a.every((host, i) => host.letterId === b[i].letterId && host.mountEl === b[i].mountEl);
}

/**
 * Finds the envelopes in an entry's text and hands back a place next to each
 * one to render its LetterCard, so a letter stays in one spot from sealed to
 * answered. Until the letters have loaded, the plain envelope in the text shows.
 *
 * The envelopes themselves are never rewritten — see liveLetterDom.ts for why
 * that matters. Opening or answering a letter changes no DOM here: the effect
 * only reacts to which letters there are.
 */
export function useLetterPortals(
  containerRef: RefObject<HTMLElement>,
  content: string,
  letters: FutureLetter[],
): LetterPortal[] {
  const [hosts, setHosts] = useState<LetterHost[]>([]);
  const letterIds = letters.map((letter) => letter.id).join(',');

  useEffect(() => {
    const known = new Set(letterIds.split(','));
    const next: LetterHost[] = [];
    containerRef.current?.querySelectorAll<HTMLElement>(CHIP_SELECTOR).forEach((chip) => {
      const letterId = chip.getAttribute('data-letter-id') as string;
      if (known.has(letterId)) next.push({ letterId, mountEl: ensureLiveHost(chip) });
      else removeLiveHost(chip);
    });
    setHosts((prev) => (sameHosts(prev, next) ? prev : next));
    // `content` because a change to it replaces the envelopes.
  }, [containerRef, content, letterIds]);

  return hosts.flatMap(({ letterId, mountEl }) => {
    const letter = letters.find(({ id }) => id === letterId);
    return letter ? [{ letter, mountEl }] : [];
  });
}
