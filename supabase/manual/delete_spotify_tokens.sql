-- OPTIONAL, and it can't be undone. Run it by hand in the SQL editor if you want
-- to; it is not a migration, so `supabase db push` never runs it.
--
-- Deletes the Spotify tokens left over from the old integration. The app no
-- longer reads them. Songs attached to entries are stored elsewhere and stay.

BEGIN;

UPDATE public.profiles
SET spotify_access_token = NULL,
    spotify_refresh_token = NULL,
    spotify_token_expires_at = NULL
WHERE spotify_access_token IS NOT NULL
   OR spotify_refresh_token IS NOT NULL
   OR spotify_token_expires_at IS NOT NULL;

DROP TABLE IF EXISTS public.spotify_credentials;

COMMIT;
