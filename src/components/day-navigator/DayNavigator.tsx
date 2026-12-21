import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X } from 'lucide-react';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useJournal } from '@/contexts/JournalContext';
import { JournalEntry } from '@/types';
import ScrollEntry from '@/components/shared/ScrollEntry';
import EntriesLoadError from '@/components/shared/EntriesLoadError';
import { CenteredMessage } from '@/components/shared/CenteredMessage';
import ArrivedLetters from '@/features/letters/ArrivedLetters';
import SearchFilterBar from './SearchFilterBar';

interface DayNavigatorProps {
  /** Sits above the newest entry. Hidden while searching. */
  header?: React.ReactNode;
}

const DayNavigator: React.FC<DayNavigatorProps> = ({ header }) => {
  const { entries, loadFailed, retryLoad } = useJournal();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [hasFilter, setHasFilter] = useState(false);
  const [matchedEntries, setMatchedEntries] = useState<JournalEntry[]>([]);

  const sortedEntries = useMemo(() => {
    return [...entries].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [entries]);

  // Closing the search also drops its filter, which would otherwise keep
  // hiding entries with nothing on screen to say so.
  const isSearching = isSearchOpen && hasFilter;
  const displayEntries = isSearching ? matchedEntries : sortedEntries;

  return (
    <Layout
      actions={
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          onClick={() => setIsSearchOpen(!isSearchOpen)}
          aria-label={isSearchOpen ? 'Close search' : 'Search'}
          aria-expanded={isSearchOpen}
        >
          {isSearchOpen ? <X /> : <Search />}
        </Button>
      }
      toolbar={
        <AnimatePresence>
          {isSearchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="shrink-0 overflow-hidden"
            >
              <SearchFilterBar
                entries={entries}
                onMatchedEntries={setMatchedEntries}
                isActive={hasFilter}
                onActiveChange={setHasFilter}
              />
            </motion.div>
          )}
        </AnimatePresence>
      }
    >
      <div className="page">
        {/* Hidden, not removed, so a letter that's being read is still open after a search. */}
        <div className={cn('mb-9 md:mb-14 empty:hidden', isSearching && 'hidden')}>
          <ArrivedLetters />
          {header}
        </div>
        {displayEntries.map((entry) => (
          <ScrollEntry key={entry.id} entry={entry} />
        ))}
      </div>

      {displayEntries.length === 0 && (loadFailed ? (
        <EntriesLoadError onRetry={retryLoad} />
      ) : (
        <CenteredMessage>
          {isSearching ? (
            <p>No entries found</p>
          ) : (
            <>
              <h1 className="page-title text-foreground">Your journal starts here</h1>
              <p>Write a few words about today. The weather comes along by itself.</p>
            </>
          )}
        </CenteredMessage>
      ))}
    </Layout>
  );
};

export default DayNavigator;
