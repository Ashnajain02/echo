import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useJournal } from '@/contexts/JournalContext';
import ScrollEntry from '@/components/shared/ScrollEntry';
import EntriesLoadError from '@/components/shared/EntriesLoadError';
import Layout from '@/components/Layout';
import { useToday } from '@/hooks/useToday';
import { Button } from '@/components/ui/button';
import { CenteredMessage, PageLoader } from '@/components/shared/CenteredMessage';
import { parseDate } from '@/utils/dateUtils';
import { formatTimeAgo, formatYearsAgoToday } from '@/utils/timeAgo';
import type { JournalEntry } from '@/types';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The day a link asks for (`?day=2026-12-23`), if it's a real one. */
const readDay = (value: string | null): string | null =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null;

const Memories: React.FC = () => {
  const { getRandomEntries, entries, isLoading, loadFailed, retryLoad } = useJournal();

  // The year-ago email links to its own day, so it still leads to the entry if
  // it's opened later.
  const today = useToday();
  const day = readDay(useSearchParams()[0].get('day')) ?? today;

  // "On this day" entries — same month/day, different years
  const onThisDayEntries = useMemo(() => {
    const viewed = parseDate(day);

    return entries
      .filter((e) => {
        if (e.date === day) return false;
        const d = parseDate(e.timestamp || e.date);
        return d.getMonth() === viewed.getMonth() && d.getDate() === viewed.getDate();
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [entries, day]);

  const hasOnThisDay = onThisDayEntries.length > 0;

  // Only the ids are kept, so an edit or delete shows up here right away.
  const [randomIds, setRandomIds] = useState<string[]>([]);
  const randomEntries = useMemo(
    () => randomIds.flatMap((id) => entries.find((entry) => entry.id === id) ?? []),
    [randomIds, entries],
  );

  const handleShuffle = useCallback(() => {
    setRandomIds(getRandomEntries(3).map((entry) => entry.id));
  }, [getRandomEntries]);

  useEffect(() => {
    if (entries.length > 0 && randomEntries.length === 0) handleShuffle();
  }, [entries.length, randomEntries.length, handleShuffle]);

  const displayEntries = hasOnThisDay ? onThisDayEntries : randomEntries;

  const titleFor = (entry: JournalEntry) =>
    hasOnThisDay && day === today ? formatYearsAgoToday(entry.date, today) : capitalize(formatTimeAgo(entry.timestamp, 1));

  return (
    <Layout>
      {displayEntries.length > 0 ? (
        <div className="page">
          {displayEntries.map((entry) => (
            <ScrollEntry key={entry.id} entry={entry} title={titleFor(entry)} />
          ))}
          {!hasOnThisDay && (
            <div className="text-center">
              <Button variant="outline" onClick={handleShuffle}>Show me others</Button>
            </div>
          )}
        </div>
      ) : isLoading ? (
        <PageLoader />
      ) : loadFailed ? (
        <EntriesLoadError onRetry={retryLoad} />
      ) : (
        <CenteredMessage>
          <h1 className="page-title text-foreground">Nothing to look back on yet</h1>
          <p>Entries you write will come back to you here.</p>
        </CenteredMessage>
      )}
    </Layout>
  );
};

export default Memories;
