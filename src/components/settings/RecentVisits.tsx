import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { formatDateTimeStamp } from '@/utils/dateUtils';
import { mergeVisits } from '@/utils/visits';

export const RecentVisits: React.FC<{ userId: string }> = ({ userId }) => {
  const { data: visits, isLoading, isError } = useQuery({
    queryKey: ['visit_logs', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visit_logs')
        .select('*')
        .eq('user_id', userId)
        .order('visited_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      return mergeVisits(data);
    }
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (isError) {
    return <p className="text-sm text-muted-foreground">Couldn't load your visits. Reload the page to try again.</p>;
  }
  if (!visits?.length) return <p className="text-sm text-muted-foreground">No visits logged yet.</p>;

  return (
    <ul className="max-h-64 overflow-y-auto space-y-3 text-sm" tabIndex={0} aria-label="Recent visits">
      {visits.map((visit) => (
        <li key={visit.id} className="flex flex-wrap justify-between gap-x-4 pr-3">
          <span>{formatDateTimeStamp(visit.visited_at)}</span>
          <span className="text-muted-foreground">
            {[visit.city, visit.region, visit.country].filter(Boolean).join(', ')}
          </span>
        </li>
      ))}
    </ul>
  );
};
