import React from 'react';
import { Button } from '@/components/ui/button';

/** Shown when entries couldn't be loaded, so it isn't mistaken for an empty journal. */
const EntriesLoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center" role="alert">
    <p className="text-muted-foreground">
      Couldn't load your entries. They're still saved.
    </p>
    <Button variant="outline" onClick={onRetry}>Try again</Button>
  </div>
);

export default EntriesLoadError;
