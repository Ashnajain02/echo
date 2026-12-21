import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getBearerToken } from "./http.ts";
import { sha256Hex } from "./hash.ts";

const MAX_REQUESTS = 60;
const WINDOW_SECONDS = 60 * 60;

type ApiKeyResult =
  | { userId: string }
  | { status: number; body: { error: string; reset_at?: string } };

/** Checks the caller's API key and counts the request against its hourly limit. */
export async function authenticateApiKey(req: Request, admin: SupabaseClient): Promise<ApiKeyResult> {
  const token = getBearerToken(req);
  if (!token) return { status: 401, body: { error: "Missing API key" } };

  const { data, error } = await admin
    .rpc("use_api_key", {
      p_key_hash: await sha256Hex(token.replace(/^echo_/, "")),
      p_limit: MAX_REQUESTS,
      p_window_seconds: WINDOW_SECONDS,
    })
    .maybeSingle();
  if (error) throw error;

  const key = data as { user_id: string; allowed: boolean; reset_at: string } | null;
  if (!key) return { status: 401, body: { error: "Invalid API key" } };
  if (!key.allowed) {
    return {
      status: 429,
      body: {
        error: "Rate limit exceeded. Try again later.",
        reset_at: new Date(key.reset_at).toISOString(),
      },
    };
  }
  return { userId: key.user_id };
}
