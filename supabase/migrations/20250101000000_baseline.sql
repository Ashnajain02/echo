-- The two original tables were created in the Supabase dashboard, so no
-- migration made them and a new environment couldn't be built from this folder.
--
-- Reconstructed from the generated types and from what later migrations expect.
-- Each block runs only when its table is missing, so this does nothing to the
-- live project. Columns added by later migrations are left to those migrations.

CREATE OR REPLACE FUNCTION pg_temp.table_missing(name text)
RETURNS boolean LANGUAGE sql AS $$ SELECT to_regclass(name) IS NULL $$;

DO $$
BEGIN
  IF pg_temp.table_missing('public.profiles') THEN
    CREATE TABLE public.profiles (
      id uuid NOT NULL PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      username text,
      first_name text,
      last_name text,
      avatar_url text,
      temperature_unit text DEFAULT 'fahrenheit',
      spotify_username text,
      spotify_access_token text,
      spotify_refresh_token text,
      spotify_token_expires_at timestamp with time zone,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      updated_at timestamp with time zone NOT NULL DEFAULT now()
    );
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

    CREATE POLICY "Users can view own profile" ON public.profiles
      FOR SELECT USING (auth.uid() = id);
    CREATE POLICY "Users can insert own profile" ON public.profiles
      FOR INSERT WITH CHECK (auth.uid() = id);
    CREATE POLICY "Users can update own profile" ON public.profiles
      FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

    CREATE FUNCTION public.create_profile_for_user()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      INSERT INTO public.profiles (id, username, first_name, last_name)
      VALUES (new.id, new.email, new.raw_user_meta_data->>'first_name', new.raw_user_meta_data->>'last_name');
      RETURN NEW;
    END;
    $fn$;

    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.create_profile_for_user();
  END IF;

  IF pg_temp.table_missing('public.journal_entries') THEN
    CREATE TABLE public.journal_entries (
      id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      entry_text text NOT NULL,
      mood text NOT NULL,
      timestamp_started timestamp with time zone NOT NULL DEFAULT now(),
      spotify_track_uri text,
      spotify_track_name text,
      spotify_track_artist text,
      spotify_track_album text,
      spotify_track_image text,
      weather_temperature numeric,
      weather_description text,
      weather_icon text,
      weather_location text,
      reflection_question text,
      reflection_answer text,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      updated_at timestamp with time zone
    );
    ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;

    CREATE POLICY "Users can view their own entries" ON public.journal_entries
      FOR SELECT USING (auth.uid() = user_id);
    CREATE POLICY "Users can insert their own entries" ON public.journal_entries
      FOR INSERT WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "Users can update their own entries" ON public.journal_entries
      FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    CREATE POLICY "Users can delete their own entries" ON public.journal_entries
      FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

DROP FUNCTION pg_temp.table_missing(text);
