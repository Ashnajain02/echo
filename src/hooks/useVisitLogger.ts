import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';
import { VISIT_GAP_MS } from '@/utils/visits';

interface VisitLocation {
  city: string | null;
  region: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Approximate location from the IP address. The visit is still logged without it. */
async function lookUpLocation(): Promise<VisitLocation> {
  try {
    const res = await fetch('https://ipapi.co/json/');
    if (res.ok) {
      const geo = await res.json();
      return {
        city: geo.city || null,
        region: geo.region || null,
        country: geo.country_name || null,
        latitude: geo.latitude || null,
        longitude: geo.longitude || null,
      };
    }
  } catch (error) {
    logger.warn('useVisitLogger', 'could not fetch location:', error);
  }
  return { city: null, region: null, country: null, latitude: null, longitude: null };
}

const ACTIVITY_CHECK_MS = 60_000;

const storageKey = (userId: string) => `echo:last-active:${userId}`;
// Used when localStorage isn't available.
const lastActiveInThisTab = new Map<string, number>();

/** Records that the user is here now. Returns whether that starts a new visit. */
function noteActivity(userId: string): boolean {
  const now = Date.now();
  let lastActive = lastActiveInThisTab.get(userId) ?? 0;
  lastActiveInThisTab.set(userId, now);
  try {
    // Shared by every tab, and survives a reload.
    lastActive = Math.max(lastActive, Number(localStorage.getItem(storageKey(userId))) || 0);
    localStorage.setItem(storageKey(userId), String(now));
  } catch { /* private mode */ }
  return Math.abs(now - lastActive) >= VISIT_GAP_MS;
}

async function logVisit(userId: string): Promise<void> {
  const visitedAt = new Date().toISOString();
  const location = await lookUpLocation();
  const { error } = await supabase.from('visit_logs').insert({ user_id: userId, visited_at: visitedAt, ...location });
  if (error) logger.warn('useVisitLogger', 'could not log visit:', error);
}

/** Saves one row per visit, however many times the page is reloaded or opened in another tab. */
export function useVisitLogger() {
  const { authState } = useAuth();
  const userId = authState.user?.id;

  useEffect(() => {
    if (!userId) return;

    const checkActivity = () => {
      if (document.visibilityState === 'visible' && noteActivity(userId)) void logVisit(userId);
    };
    checkActivity();

    // Coming back to a tab that was left open can be a new visit too.
    document.addEventListener('visibilitychange', checkActivity);
    const intervalId = window.setInterval(checkActivity, ACTIVITY_CHECK_MS);
    return () => {
      document.removeEventListener('visibilitychange', checkActivity);
      window.clearInterval(intervalId);
    };
  }, [userId]);
}
