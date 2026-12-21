import React from 'react';
import { Loader2 } from 'lucide-react';

/** Fills the page with one short message: nothing here yet, or something failed. */
export const CenteredMessage: React.FC<React.HTMLAttributes<HTMLDivElement>> = (props) => (
  <div
    className="min-h-[70%] flex flex-col items-center justify-center gap-4 px-6 text-center text-muted-foreground"
    {...props}
  />
);

export const PageLoader: React.FC = () => (
  <CenteredMessage role="status" aria-label="Loading">
    <Loader2 className="h-5 w-5 animate-spin" />
  </CenteredMessage>
);
