import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sha256Hex } from "./hash.ts";

interface Limit {
  bucket: string;
  max: number;
  windowSeconds: number;
}

/**
 * Counts a request against each limit and returns whether all of them allow it.
 * If the counter itself is broken the request goes through, since a database
 * problem shouldn't switch the feature off, unless `refuseIfBroken` is set.
 */
export async function isWithinLimits(
  admin: SupabaseClient,
  limits: Limit[],
  { refuseIfBroken = false } = {},
): Promise<boolean> {
  for (const { bucket, max, windowSeconds } of limits) {
    const { data, error } = await admin.rpc("consume_rate_limit", {
      p_bucket: bucket,
      p_limit: max,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("Rate limit check failed:", error.message);
      if (refuseIfBroken) return false;
    } else if (data === false) return false;
  }
  return true;
}

/** Identifies an anonymous caller without storing their IP address. */
export async function getCallerId(req: Request): Promise<string> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return (await sha256Hex(`${secret}:${ip}`)).slice(0, 32);
}
