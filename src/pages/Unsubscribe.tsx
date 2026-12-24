import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { invokeFunctionWithTimeout } from '@/lib/invokeFunction';
import { logger } from '@/lib/logger';

const EMAILS = new Map([
  ['letter', 'when a letter arrives'],
  ['year_ago', 'about what you wrote a year ago'],
]);

type Status = 'ready' | 'saving' | 'done' | 'failed';

/**
 * Where "Turn off these emails" leads. Works without signing in. It asks first,
 * because mail scanners open every link in an email.
 */
const Unsubscribe: React.FC = () => {
  const { hash } = useLocation();
  const params = new URLSearchParams(hash.slice(1));
  const kind = params.get('kind') ?? '';
  const token = params.get('token');
  const emails = EMAILS.get(kind);
  const [status, setStatus] = useState<Status>('ready');

  const turnOff = async () => {
    setStatus('saving');
    try {
      const { error } = await invokeFunctionWithTimeout('unsubscribe', { body: { kind, token } });
      if (error) throw error;
      setStatus('done');
    } catch (error) {
      logger.error('Unsubscribe', 'failed to turn off emails:', error);
      setStatus('failed');
    }
  };

  if (!emails || !token) {
    return (
      <Message title="This link isn't complete">
        <p className="text-muted-foreground">You can turn emails off in Settings instead.</p>
        <Button asChild className="mt-2"><Link to="/settings">Open Settings</Link></Button>
      </Message>
    );
  }

  if (status === 'done') {
    return (
      <Message title="Emails turned off">
        <p className="text-muted-foreground">You won't get emails {emails}. You can turn them back on in Settings.</p>
        <Button asChild variant="outline" className="mt-2"><Link to="/">Go to Echo</Link></Button>
      </Message>
    );
  }

  return (
    <Message title="Turn off these emails?">
      <p className="text-muted-foreground">You'll stop getting emails {emails}.</p>
      {status === 'failed' && (
        <p role="alert" className="text-destructive">That didn't work. Try again, or turn them off in Settings.</p>
      )}
      <Button className="mt-2" onClick={turnOff} disabled={status === 'saving'}>
        {status === 'saving' ? 'Turning off...' : 'Turn off'}
      </Button>
    </Message>
  );
};

const Message: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
    <h1 className="page-title">{title}</h1>
    {children}
  </main>
);

export default Unsubscribe;
