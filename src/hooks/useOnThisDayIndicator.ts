import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useJournal } from '@/contexts/JournalContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToday } from '@/hooks/useToday';
import { parseDate } from '@/utils/dateUtils';

const storageKey = (userId: string | undefined) => `echo:memories-last-visited:${userId}`;

const readSeenDate = (userId: string | undefined): string | null => {
  try {
    return localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
};

const writeSeenDate = (userId: string | undefined, date: string) => {
  try {
    localStorage.setItem(storageKey(userId), date);
  } catch {
    /* localStorage unavailable (private mode, etc.) — fail silent */
  }
};

/**
 * Tracks whether there's a journal entry from a previous year on today's
 * month + day, and whether the user has visited /memories yet today.
 * Returns `showDot: true` exactly when there's something to show.
 */
export function useOnThisDayIndicator() {
  const { entries } = useJournal();
  const location = useLocation();
  const today = useToday();
  const userId = useAuth().authState.user?.id;

  const hasOnThisDay = useMemo(() => {
    const now = parseDate(today);
    const month = now.getMonth();
    const day = now.getDate();
    return entries.some(e => {
      if (e.date === today) return false;
      const d = parseDate(e.timestamp || e.date);
      return d.getMonth() === month && d.getDate() === day;
    });
  }, [entries, today]);

  // Which user and day were last marked, so a new day or another account starts over.
  const [marked, setMarked] = useState('');
  const current = `${userId}:${today}`;
  const seenToday = marked === current || readSeenDate(userId) === today;

  // Mark as seen the moment the user lands on /memories.
  useEffect(() => {
    if (location.pathname === '/memories' && hasOnThisDay && !seenToday) {
      writeSeenDate(userId, today);
      setMarked(current);
    }
  }, [location.pathname, hasOnThisDay, seenToday, today, userId, current]);

  return {
    showDot: hasOnThisDay && !seenToday,
  };
}
