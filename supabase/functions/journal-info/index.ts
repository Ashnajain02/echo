import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { authenticateApiKey } from "../_shared/apiKey.ts";
import { createResponder } from "../_shared/http.ts";
import { toLocalTime } from "../_shared/localTime.ts";
import { fetchAllRows } from "../_shared/rows.ts";

const { preflight, json } = createResponder("GET");

interface EntryRow {
  id: string;
  timestamp_started: string;
  timezone: string | null;
  mood: string;
  weather_temperature: number | null;
  weather_description: string | null;
  weather_icon: string | null;
  weather_location: string | null;
  spotify_track_name: string | null;
  spotify_track_artist: string | null;
  spotify_track_album: string | null;
  spotify_track_image: string | null;
  reflection_question: string | null;
  reflection_answer: string | null;
}

const COLUMNS =
  "id, timestamp_started, timezone, mood, weather_temperature, weather_description, weather_icon, weather_location, spotify_track_name, spotify_track_artist, spotify_track_album, spotify_track_image, reflection_question, reflection_answer";

serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = createAdminClient();
    const key = await authenticateApiKey(req, admin);
    if (!("userId" in key)) return json(key.body, key.status);

    const params = new URL(req.url).searchParams;
    const year = params.get("year");
    const month = params.get("month");
    const day = params.get("day");
    if (!year && !month && !day) {
      return json({ error: "At least one of year, month, or day is required." }, 400);
    }
    if ([year, month, day].some((value) => value && !/^\d+$/.test(value))) {
      return json({ error: "year, month and day must be whole numbers." }, 400);
    }

    const entries = await fetchAllRows<EntryRow>((from, to) =>
      admin
        .from("journal_entries")
        .select(COLUMNS)
        .eq("user_id", key.userId)
        .eq("status", "published")
        .order("timestamp_started", { ascending: false })
        .order("id")
        .range(from, to)
    );

    const result = entries
      // The date where the entry was written, not the server's date.
      .map((e) => ({ e, local: toLocalTime(e.timestamp_started, e.timezone) }))
      .filter(({ local }) =>
        (!year || local.year === parseInt(year)) &&
        (!month || local.month === parseInt(month)) &&
        (!day || local.day === parseInt(day))
      )
      .map(({ e, local }) => ({
        id: e.id,
        timestamp: e.timestamp_started,
        timezone: e.timezone || null,
        date: local.date,
        mood: e.mood,
        weather: e.weather_description
          ? {
            temperature: e.weather_temperature,
            description: e.weather_description,
            icon: e.weather_icon,
            location: e.weather_location,
          }
          : null,
        track: e.spotify_track_name
          ? {
            name: e.spotify_track_name,
            artist: e.spotify_track_artist,
            album: e.spotify_track_album,
            albumArt: e.spotify_track_image,
          }
          : null,
        reflection: e.reflection_question
          ? { question: e.reflection_question, hasAnswer: !!e.reflection_answer }
          : null,
      }));

    return json({ entries: result, count: result.length });
  } catch (error) {
    console.error("journal-info error:", error);
    return json({ error: "Failed to fetch entry info" }, 500);
  }
});
