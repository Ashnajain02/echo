import React from 'react';
import Layout from '@/components/Layout';
import { useHabits } from '@/hooks/useHabits';
import { useToday } from '@/hooks/useToday';
import { HabitItem } from '@/components/habits/HabitItem';
import { AddHabitForm } from '@/components/habits/AddHabitForm';
import { formatEntryDate } from '@/utils/dateUtils';
import { Skeleton } from '@/components/ui/skeleton';

const Habits: React.FC = () => {
  const {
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
    allCompletedToday,
  } = useHabits();
  const today = useToday();

  const summary = totalCount === 0
    ? 'Small things worth doing every day'
    : allCompletedToday
    ? 'All done today'
    : `${completedCount} of ${totalCount} done today`;

  return (
    <Layout>
      <div className="page">
        <p className="mb-2 text-sm text-muted-foreground">{formatEntryDate(today)}</p>
        <h1 className="page-title">Habits</h1>

        {loading ? (
          <div className="mt-12 space-y-3" role="status" aria-label="Loading">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : loadFailed ? (
          <p className="mt-8 text-muted-foreground" role="alert">
            Couldn't load your habits. Reload the page to try again.
          </p>
        ) : (
          <>
            <p className="mt-3.5 text-sm text-muted-foreground" role="status">{summary}</p>
            <ul className="mt-8 border-t border-border ph-no-capture">
              {habits.map((habit) => (
                <HabitItem
                  key={habit.id}
                  id={habit.id}
                  name={habit.name}
                  isCompleted={isCompleted(habit.id)}
                  onToggle={() => toggleCompletion(habit.id)}
                  onUpdate={(name) => updateHabit(habit.id, name)}
                  onDelete={() => {
                    if (window.confirm(`Delete "${habit.name}"? This also deletes its history.`)) {
                      deleteHabit(habit.id);
                    }
                  }}
                />
              ))}
            </ul>
            <AddHabitForm onAdd={addHabit} />
          </>
        )}
      </div>
    </Layout>
  );
};

export default Habits;
