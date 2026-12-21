import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

interface NowPlayingValue {
  currentId: string | null;
  registerPlayer: (id: string, stopFn: () => void) => () => void;
  notifyPlaying: (id: string) => void;
  notifyStopped: (id: string) => void;
}

const NowPlayingContext = createContext<NowPlayingValue | null>(null);

export const NowPlayingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const players = useRef<Map<string, () => void>>(new Map());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const currentIdRef = useRef<string | null>(null);

  const setCurrent = useCallback((id: string | null) => {
    currentIdRef.current = id;
    setCurrentId(id);
  }, []);

  const notifyStopped = useCallback((id: string) => {
    if (currentIdRef.current === id) setCurrent(null);
  }, [setCurrent]);

  const registerPlayer = useCallback((id: string, stopFn: () => void) => {
    players.current.set(id, stopFn);
    return () => {
      players.current.delete(id);
      notifyStopped(id);
    };
  }, [notifyStopped]);

  const notifyPlaying = useCallback((id: string) => {
    const previous = currentIdRef.current;
    if (previous && previous !== id) players.current.get(previous)?.();
    setCurrent(id);
  }, [setCurrent]);

  const value = useMemo(
    () => ({ currentId, registerPlayer, notifyPlaying, notifyStopped }),
    [currentId, registerPlayer, notifyPlaying, notifyStopped],
  );

  return <NowPlayingContext.Provider value={value}>{children}</NowPlayingContext.Provider>;
};

const NOOP_VALUE: NowPlayingValue = {
  currentId: null,
  registerPlayer: () => () => {},
  notifyPlaying: () => {},
  notifyStopped: () => {},
};

export const useNowPlaying = (): NowPlayingValue => {
  return useContext(NowPlayingContext) ?? NOOP_VALUE;
};
