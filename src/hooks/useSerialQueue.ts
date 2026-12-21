import { useCallback, useRef } from 'react';

/**
 * Runs async tasks strictly one after another, in the order they were added.
 * A failed task rejects for its own caller and doesn't block the next one.
 */
export function useSerialQueue() {
  const lastRef = useRef<Promise<unknown>>(Promise.resolve());

  return useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = lastRef.current.then(task);
    lastRef.current = run.catch(() => undefined);
    return run;
  }, []);
}
