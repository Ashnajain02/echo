-- Emails for "a letter arrived" and "you wrote this a year ago".
-- Apply this BEFORE deploying the app or the edge functions: both read these
-- columns. It changes no existing data, and the live app keeps working with it.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_letters boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS email_year_ago boolean NOT NULL DEFAULT true,
  -- Lets the link in an email turn emails off without signing in. It can do nothing else.
  ADD COLUMN IF NOT EXISTS email_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_token_idx ON public.profiles (email_token);

-- One row per person per day, written before sending, so nobody can get two
-- emails in a day even if two runs overlap.
CREATE TABLE IF NOT EXISTS public.email_sends (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The date where the person is.
  sent_on date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('letter', 'year_ago')),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sent_on)
);
CREATE INDEX IF NOT EXISTS email_sends_created_at_idx ON public.email_sends (created_at);

-- No policies: only the service role can use it.
ALTER TABLE public.email_sends ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_sends TO service_role;

-- The sender looks for these across everyone, not one person at a time.
CREATE INDEX IF NOT EXISTS future_letters_unopened_due_idx
  ON public.future_letters (deliver_at) WHERE opened_at IS NULL;
CREATE INDEX IF NOT EXISTS journal_entries_published_started_idx
  ON public.journal_entries (timestamp_started) WHERE status = 'published';
