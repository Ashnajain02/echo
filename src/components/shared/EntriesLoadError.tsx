import React from 'react';
import { Button } from '@/components/ui/button';
import { CenteredMessage } from './CenteredMessage';

/** Shown when entries couldn't be loaded, so it isn't mistaken for an empty journal. */
const EntriesLoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <CenteredMessage role="alert">
    <p>Couldn't load your entries. They're still saved.</p>
    <Button variant="outline" onClick={onRetry}>Try again</Button>
  </CenteredMessage>
);

export default EntriesLoadError;
