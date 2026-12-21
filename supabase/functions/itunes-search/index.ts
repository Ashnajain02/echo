import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { createResponder, readJsonBody } from "../_shared/http.ts";
import { getCallerId, isWithinLimits } from "../_shared/rateLimit.ts";

const { preflight, json } = createResponder("POST");

const MAX_QUERY_LENGTH = 200;

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { query, limit } = await readJsonBody(req);
    if (!query || typeof query !== "string") {
      return json({ error: "Query parameter is required" }, 400);
    }

    // Search runs as the user types, so this has to be generous.
    const allowed = await isWithinLimits(createAdminClient(), [
      { bucket: `itunes:caller:${await getCallerId(req)}`, max: 300, windowSeconds: 60 * 60 },
    ]);
    if (!allowed) return json({ error: "Too many searches. Please try again later." }, 429);

    const params = new URLSearchParams({
      term: query.slice(0, MAX_QUERY_LENGTH),
      media: "music",
      limit: String(Math.min(Math.max(1, Math.trunc(Number(limit)) || 8), 25)),
    });
    const response = await fetch(`https://itunes.apple.com/search?${params}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return json({ error: "iTunes search failed" }, 502);

    const data = await response.json();
    return json({ results: data.results || [] });
  } catch (error) {
    console.error("iTunes search proxy error:", error instanceof Error ? error.message : error);
    return json({ error: "Search failed" }, 500);
  }
});
