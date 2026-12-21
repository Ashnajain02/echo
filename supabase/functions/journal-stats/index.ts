import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { authenticateApiKey } from "../_shared/apiKey.ts";
import { createResponder } from "../_shared/http.ts";
import { fetchAllRows } from "../_shared/rows.ts";
import { computeStats, type StatsCompletion, type StatsEntry, type StatsHabit } from "../_shared/stats.ts";

const { preflight, json } = createResponder("GET");

// Everything except entry_text, which this endpoint has no use for.
const ENTRY_COLUMNS =
  "timestamp_started, timezone, mood, weather_temperature, weather_description, weather_location, spotify_track_name, spotify_track_artist, spotify_track_album, spotify_track_image, reflection_question, reflection_answer";

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = createAdminClient();
    const key = await authenticateApiKey(req, admin);
    if (!("userId" in key)) return json(key.body, key.status);

    const [entries, habits, completions] = await Promise.all([
      fetchAllRows<StatsEntry>((from, to) =>
        admin
          .from("journal_entries")
          .select(ENTRY_COLUMNS)
          .eq("user_id", key.userId)
          .eq("status", "published")
          .order("timestamp_started", { ascending: false })
          .order("id")
          .range(from, to)
      ),
      fetchAllRows<StatsHabit>((from, to) =>
        admin.from("habits").select("id, name").eq("user_id", key.userId).order("id").range(from, to)
      ),
      fetchAllRows<StatsCompletion>((from, to) =>
        admin
          .from("habit_completions")
          .select("habit_id, completed_date")
          .eq("user_id", key.userId)
          .order("id")
          .range(from, to)
      ),
    ]);

    if (entries.length === 0) {
      return json({ totalEntries: 0, message: "No published entries found." });
    }
    return json(computeStats(entries, habits, completions));
  } catch (error) {
    console.error("journal-stats error:", error);
    return json({ error: "Failed to compute stats" }, 500);
  }
});
