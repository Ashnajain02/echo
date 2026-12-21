import { useEffect, useState } from 'react';
import { getLocalDate } from '@/utils/dateUtils';

/** Today's date where the user is (YYYY-MM-DD). Changes when the day does, even if the page stays open. */
export function useToday(): string {
  const [today, setToday] = useState(getLocalDate);

  useEffect(() => {
    const sync = () => setToday(getLocalDate());
    const intervalId = window.setInterval(sync, 60_000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return today;
}
