import { useEffect } from 'react';
import { playClickSound } from '@/lib/clickSound';

const CONTROLS = [
  'button',
  'a[href]',
  '[role="button"]',
  '[role^="menuitem"]',
  '[role="option"]',
  // To-dos in an entry. The hidden ones belong to a styled control that already counts.
  'input[type="checkbox"]:not([aria-hidden])',
].join(',');

const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]';

const isOnControl = ({ target }: Event) => {
  const control = target instanceof Element ? target.closest(CONTROLS) : null;
  return control !== null && !control.matches(DISABLED);
};

/**
 * A click sound for every button and link. A mouse sounds on the way down, which
 * also catches menus: they open then, and their button never gets a click.
 * Touch waits for the click, so scrolling stays silent.
 */
export function useClickSounds(isActive: boolean) {
  useEffect(() => {
    if (!isActive) return;
    let soundedOnPress = false;

    const handlePointerDown = (event: PointerEvent) => {
      soundedOnPress = event.pointerType === 'mouse' && event.button === 0 && isOnControl(event);
      if (soundedOnPress) playClickSound();
    };
    const handleClick = (event: MouseEvent) => {
      if (!soundedOnPress && isOnControl(event)) playClickSound();
      soundedOnPress = false;
    };

    // Capture, so a control that stops the event still makes a sound.
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handleClick, true);
    };
  }, [isActive]);
}
