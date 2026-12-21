import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/** A client that skips row-level security. Always filter by user id yourself. */
export function createAdminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new Error("Missing Supabase configuration");
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}
