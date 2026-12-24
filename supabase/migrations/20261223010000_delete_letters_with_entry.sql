-- Deleting an entry now deletes the letters written in it, sealed or read.
-- Before this they were kept without an entry (ON DELETE SET NULL).
--
-- Deploy the app BEFORE applying this: the old delete dialog promises that
-- letters are kept. It changes no existing rows, so letters whose entry was
-- deleted earlier stay.
ALTER TABLE public.future_letters
  DROP CONSTRAINT IF EXISTS future_letters_source_entry_id_fkey,
  ADD CONSTRAINT future_letters_source_entry_id_fkey
    FOREIGN KEY (source_entry_id) REFERENCES public.journal_entries(id) ON DELETE CASCADE;
