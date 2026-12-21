import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { getLocalDate, extractLocalDate } from '@/utils/dateUtils';
import { assertRowUpdated } from '@/utils/supabaseRows';
import { logger } from '@/lib/logger';
import { trackEvent } from '@/lib/analytics';
import confetti from 'canvas-confetti';

export interface Habit {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface HabitCompletion {
  id: string;
  habit_id: string;
  completed_date: string;
  created_at: string;
}

export function useHabits() {
  const { authState } = useAuth();
  const userId = authState.user?.id;
  const [habits, setHabits] = useState<Habit[]>([]);
  const [completions, setCompletions] = useState<HabitCompletion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [today, setToday] = useState<string>(getLocalDate);

  const fetchHabits = useCallback(async () => {
    if (!userId) return;

    try {
      const { data, error } = await supabase
        .from('habits')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) throw error;
      setHabits(data || []);
    } catch (error) {
      logger.error('useHabits', 'failed to fetch habits:', error);
      setLoadFailed(true);
    }
  }, [userId]);

  const fetchTodayCompletions = useCallback(async () => {
    if (!userId) return;

    try {
      const { data, error } = await supabase
        .from('habit_completions')
        .select('*')
        .eq('completed_date', today);

      if (error) throw error;

      const rows = (data || []) as HabitCompletion[];

      // Backward-compatible guard: if older data was written using UTC-based dates,
      // it can appear to "carry over" into the next local day. We only treat a
      // completion as belonging to today if its timestamp is also today locally.
      const todaysRows = rows.filter((c) => extractLocalDate(c.created_at) === today);

      setCompletions(todaysRows);
    } catch (error) {
      logger.error('useHabits', 'failed to fetch completions:', error);
      setLoadFailed(true);
    }
  }, [userId, today]);

  const completedIds = new Set(
    // Just after midnight this can still hold yesterday's.
    completions.filter((c) => c.completed_date === today).map((c) => c.habit_id),
  );
  const completedCount = habits.filter((h) => completedIds.has(h.id)).length;
  // Derived, so adding a habit or unchecking one is reflected straight away.
  const allCompletedToday = habits.length > 0 && completedCount === habits.length;

  // Celebrate the first time everything is done each day. The database row
  // remembers it across reloads and devices.
  const celebratedDayRef = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || loading || !allCompletedToday || celebratedDayRef.current === today) return;
    celebratedDayRef.current = today;

    const celebrate = async () => {
      const { data: existing, error: lookupError } = await supabase
        .from('daily_all_habits_completed')
        .select('id')
        .eq('completed_date', today)
        .limit(1)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) return;

      const { error } = await supabase
        .from('daily_all_habits_completed')
        .insert({ user_id: userId, completed_date: today });
      if (error) throw error;

      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
    };
    celebrate().catch((error) => {
      logger.error('useHabits', 'failed to log completed day:', error);
    });
  }, [userId, loading, allCompletedToday, today]);

  // Keep "today" synced to the user's *local* calendar day (not UTC).
  useEffect(() => {
    const syncToday = () => setToday(getLocalDate());

    const intervalId = window.setInterval(syncToday, 60 * 1000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  // When the day changes, show a clean slate immediately.
  useEffect(() => {
    setCompletions([]);
  }, [today]);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setLoadFailed(false);
      await Promise.all([fetchHabits(), fetchTodayCompletions()]);
      setLoading(false);
    };

    if (userId) {
      loadData();
    }
  }, [userId, fetchHabits, fetchTodayCompletions]);

  /** Resolves to whether the habit was saved, so the form can keep the text if not. */
  const addHabit = async (name: string): Promise<boolean> => {
    if (!userId) return false;

    try {
      const { data, error } = await supabase
        .from('habits')
        .insert({ user_id: userId, name })
        .select()
        .single();

      if (error) throw error;
      setHabits(prev => [...prev, data]);
      return true;
    } catch (error) {
      logger.error('useHabits', 'failed to add habit:', error);
      toast.error("Couldn't add that habit. Please try again.");
      return false;
    }
  };

  const updateHabit = async (id: string, name: string): Promise<boolean> => {
    if (!userId) return false;

    try {
      const { data, error } = await supabase
        .from('habits')
        .update({ name })
        .eq('id', id)
        .select('id');

      if (error) throw error;
      assertRowUpdated(data, 'Habit not found');
      setHabits(prev => prev.map(h => h.id === id ? { ...h, name } : h));
      return true;
    } catch (error) {
      logger.error('useHabits', 'failed to update habit:', error);
      toast.error("Couldn't rename that habit. Please try again.");
      return false;
    }
  };

  const deleteHabit = async (id: string) => {
    if (!userId) return;

    try {
      const { error } = await supabase
        .from('habits')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setHabits(prev => prev.filter(h => h.id !== id));
      setCompletions(prev => prev.filter(c => c.habit_id !== id));
    } catch (error) {
      logger.error('useHabits', 'failed to delete habit:', error);
      toast.error("Couldn't delete that habit. Please try again.");
    }
  };

  const pendingToggles = useRef(new Set<string>());
  const toggleCompletion = async (habitId: string) => {
    // A quick double-click would otherwise add and remove in the wrong order.
    if (!userId || pendingToggles.current.has(habitId)) return;
    pendingToggles.current.add(habitId);

    const existingCompletion = completions.find(c => c.habit_id === habitId);

    try {
      if (existingCompletion) {
        // Uncomplete
        const { error } = await supabase
          .from('habit_completions')
          .delete()
          .eq('id', existingCompletion.id);

        if (error) throw error;
        setCompletions(prev => prev.filter(c => c.id !== existingCompletion.id));
        trackEvent('habit_completion_toggled', { completed: false });
      } else {
        // Complete - simple insert, handle duplicate gracefully
        const { data, error } = await supabase
          .from('habit_completions')
          .insert({ user_id: userId, habit_id: habitId, completed_date: today })
          .select()
          .single();

        if (error) {
          // Duplicate key error - completion already exists, just refetch
          if (error.code === '23505') {
            await fetchTodayCompletions();
            return;
          }
          throw error;
        }
        
        setCompletions(prev => [...prev, data]);
        trackEvent('habit_completion_toggled', { completed: true });
      }
    } catch (error) {
      logger.error('useHabits', 'failed to toggle completion:', error);
      toast.error("Couldn't save that. Please try again.");
    } finally {
      pendingToggles.current.delete(habitId);
    }
  };

  const isCompleted = (habitId: string) => completedIds.has(habitId);

  const totalCount = habits.length;
  const progress = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

  return {
    habits,
    loading,
    loadFailed,
    addHabit,
    updateHabit,
    deleteHabit,
    toggleCompletion,
    isCompleted,
    completedCount,
    totalCount,
    progress,
    allCompletedToday,
  };
}
