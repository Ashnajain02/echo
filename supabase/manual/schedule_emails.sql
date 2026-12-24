-- Starts the hourly email job. Run once in the SQL editor, after the
-- send-emails function is deployed and its secrets are set (see README).
--
-- First store the same value as the EMAIL_JOB_SECRET function secret:
--   SELECT vault.create_secret('<the value>', 'email_job_secret');
--
-- To stop all emails: SELECT cron.unschedule('send-emails');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'send-emails',
  '5 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://veorhexddrwlwxtkuycb.supabase.co/functions/v1/send-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_job_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
