-- Sunrise and sunset where and when an entry was written, so its weather
-- background can follow the real sun. Null on entries without them.
-- Must be applied before deploying the app version that writes these columns.
ALTER TABLE public.journal_entries
ADD COLUMN IF NOT EXISTS weather_sunrise timestamp with time zone,
ADD COLUMN IF NOT EXISTS weather_sunset timestamp with time zone;
