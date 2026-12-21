import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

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

// One row per user per page load.
const loggedUserIds = new Set<string>();

export function useVisitLogger() {
  const { authState } = useAuth();
  const userId = authState.user?.id;

  useEffect(() => {
    if (!userId || loggedUserIds.has(userId)) return;
    loggedUserIds.add(userId);

    const logVisit = async () => {
      const location = await lookUpLocation();
      const { error } = await supabase.from('visit_logs').insert({ user_id: userId, ...location });
      if (error) logger.warn('useVisitLogger', 'could not log visit:', error);
    };
    void logVisit();
  }, [userId]);
}
