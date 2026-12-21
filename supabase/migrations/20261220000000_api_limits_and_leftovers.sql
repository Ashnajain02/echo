-- Apply this BEFORE deploying the edge functions: they call the functions below.
-- It deletes no user data, and the app that is live today keeps working with it.

-- 1. API keys ---------------------------------------------------------------
-- The edge functions manage keys with the service role. These policies let a
-- user's own browser reset its rate limit, or set a key hash directly.
DROP POLICY IF EXISTS "Users can update own api key" ON public.api_keys;
DROP POLICY IF EXISTS "Users can insert own api key" ON public.api_keys;

-- Looks up a key and counts the request in one statement, so simultaneous
-- requests can't all read the same count. Returns no row for an unknown key.
CREATE OR REPLACE FUNCTION public.use_api_key(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (user_id uuid, allowed boolean, reset_at timestamp with time zone)
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.api_keys AS k
  SET
    rate_limit_count = CASE
      WHEN k.rate_limit_reset_at <= now() THEN 1
      -- Stops one above the limit, which is how a refused request is recognised.
      ELSE least(k.rate_limit_count + 1, p_limit + 1)
    END,
    rate_limit_reset_at = CASE
      WHEN k.rate_limit_reset_at <= now() THEN now() + make_interval(secs => p_window_seconds)
      ELSE k.rate_limit_reset_at
    END,
    last_used_at = now()
  WHERE k.key_hash = p_key_hash
  RETURNING k.user_id, k.rate_limit_count <= p_limit, k.rate_limit_reset_at;
$$;

-- 2. Rate limits for the AI and music search functions ------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket text NOT NULL PRIMARY KEY,
  count integer NOT NULL,
  reset_at timestamp with time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_reset_at_idx ON public.rate_limits (reset_at);

-- No policies: only the service role can use it.
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.rate_limits AS r (bucket, count, reset_at)
  VALUES (p_bucket, 1, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (bucket) DO UPDATE SET
    count = CASE WHEN r.reset_at <= now() THEN 1 ELSE least(r.count + 1, p_limit + 1) END,
    reset_at = CASE WHEN r.reset_at <= now() THEN excluded.reset_at ELSE r.reset_at END
  RETURNING count INTO v_count;

  -- Clear out finished windows now and then, so the table stays small.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE reset_at < now() - interval '1 day';
  END IF;

  RETURN v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.use_api_key(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_api_key(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_limits TO service_role;

-- 3. Leftover Spotify functions -----------------------------------------------
-- Nothing calls these any more. They skip row-level security and accept any
-- user id, so anyone could overwrite or delete another user's stored tokens.
DROP FUNCTION IF EXISTS public.is_spotify_token_expired(uuid);
DROP FUNCTION IF EXISTS public.update_profile_spotify_data(uuid, text, text, timestamp with time zone, text);
DROP FUNCTION IF EXISTS public.update_profile_spotify_data(uuid, text, text, timestamp with time zone, text, boolean);
DROP FUNCTION IF EXISTS public.update_spotify_credentials(uuid, text, text, timestamp with time zone);
DROP FUNCTION IF EXISTS public.delete_spotify_credentials(uuid);
