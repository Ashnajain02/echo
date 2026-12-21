import { useEffect, useState, type CSSProperties } from 'react';

/**
 * Style for a full-screen `fixed` element that keeps it inside what's left of
 * the screen above a phone's keyboard, which otherwise covers its bottom edge.
 */
export function useKeyboardSafeArea(): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ top: 0, bottom: 0 });

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => {
      // Pinch-zooming shrinks the viewport too, and shouldn't move anything.
      if (viewport.scale > 1.01) return;
      setStyle({ top: viewport.offsetTop, height: viewport.height });
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return style;
}
