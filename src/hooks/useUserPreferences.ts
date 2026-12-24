import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TemperatureUnit } from '@/types';
import { logger } from '@/lib/logger';

export interface UserPreferences {
  temperature_unit: TemperatureUnit | null;
  disable_song_blur: boolean;
  disable_weather_effects: boolean;
  email_letters: boolean;
  email_year_ago: boolean;
}

const preferencesKey = (userId: string | undefined) => ['user-preferences', userId] as const;

/**
 * The signed-in user's display and email settings. They're one row in `profiles`, so
 * there is one cached copy that every entry and settings card reads.
 */
export function useUserPreferences() {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const queryClient = useQueryClient();
  const queryKey = preferencesKey(userId);

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('temperature_unit, disable_song_blur, disable_weather_effects, email_letters, email_year_ago')
        .eq('id', userId!)
        .single();
      if (error) {
        logger.error('useUserPreferences', 'failed to load preferences:', error);
        throw error;
      }
      return data as UserPreferences;
    },
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
  });

  const mutation = useMutation({
    mutationFn: async (changes: Partial<UserPreferences>) => {
      if (!userId) throw new Error('Not authenticated');
      const { data, error } = await supabase
        .from('profiles')
        .update(changes)
        .eq('id', userId)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('No profile found');
      return changes;
    },
    onSuccess: (changes) => {
      queryClient.setQueryData<UserPreferences>(queryKey, (prev) => (prev ? { ...prev, ...changes } : prev));
    },
    onError: (error) => {
      logger.error('useUserPreferences', 'failed to save preferences:', error);
      toast.error("Couldn't save that setting. Please try again.");
    },
  });

  return {
    preferences: query.data,
    updatePreferences: mutation.mutate,
    /** True while a switch shouldn't be used: loading, saving, or not loaded at all. */
    isLocked: !query.data || mutation.isPending,
  };
}
