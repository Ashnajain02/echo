import { getStreaks, toLocalTime } from "./localTime.ts";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface StatsEntry {
  timestamp_started: string;
  timezone: string | null;
  mood: string;
  weather_temperature: number | null;
  weather_description: string | null;
  weather_location: string | null;
  spotify_track_name: string | null;
  spotify_track_artist: string | null;
  spotify_track_album: string | null;
  spotify_track_image: string | null;
  reflection_question: string | null;
  reflection_answer: string | null;
}

export interface StatsHabit {
  id: string;
  name: string;
}

export interface StatsCompletion {
  habit_id: string;
  completed_date: string;
}

/** A Map, because names come from users and an object treats some (like "constructor") specially. */
function countBy(values: (string | null)[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** The most common value. Ties go to the one counted first. */
function getTop(counts: Map<string, number>): [string, number] | null {
  return [...counts].sort(([, a], [, b]) => b - a)[0] ?? null;
}

function formatHour(hour: number): string {
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

function getHabitStats(habits: StatsHabit[], completions: StatsCompletion[], today: string) {
  if (habits.length === 0) return null;
  const best = habits
    .map((habit) => ({
      name: habit.name,
      streak: getStreaks(
        completions.filter((c) => c.habit_id === habit.id).map((c) => c.completed_date),
        today,
      ).current,
    }))
    .sort((a, b) => b.streak - a.streak)[0];
  return { activeHabits: habits.length, bestHabitStreak: best };
}

/** Computes the journal-stats response. Entries must be newest first, and there must be at least one. */
export function computeStats(
  entries: StatsEntry[],
  habits: StatsHabit[],
  completions: StatsCompletion[],
  now = Date.now(),
) {
  // Days, hours and weekdays are those of the place each entry was written in.
  const local = entries.map((e) => toLocalTime(e.timestamp_started, e.timezone));
  // "Today" is today wherever the user last wrote from.
  const today = toLocalTime(now, entries[0].timezone);

  const dates = local.map((l) => l.date);
  const streaks = getStreaks(dates, today.date);

  const inThisYear = local.map((l) => l.year === today.year);
  const inThisMonth = local.map((l, i) => inThisYear[i] && l.month === today.month);
  const count = (flags: boolean[]) => flags.filter(Boolean).length;

  const oldest = entries[entries.length - 1];
  // At least one week, or two entries on the first day would count as dozens a week.
  const weeks = Math.max((now - Date.parse(oldest.timestamp_started)) / WEEK_MS, 1);

  const dayCounts = countBy(local.map((l) => DAY_NAMES[l.weekday]));
  const favoriteHour = getTop(countBy(local.map((l) => formatHour(l.hour))));
  const favoriteDay = getTop(dayCounts);

  const moods = countBy(entries.map((e) => e.mood));
  const topMood = getTop(moods);
  const topMoodThisMonth = getTop(countBy(entries.filter((_, i) => inThisMonth[i]).map((e) => e.mood)));

  const withSongs = entries.filter((e) => e.spotify_track_name);
  const artists = countBy(withSongs.map((e) => e.spotify_track_artist));
  const topArtist = getTop(artists);
  const recentSong = withSongs[0];

  const withWeather = entries.filter((e) => e.weather_description);
  const conditions = countBy(withWeather.map((e) => e.weather_description));
  const topCondition = getTop(conditions);
  const topLocation = getTop(countBy(withWeather.map((e) => e.weather_location)));
  const temperatures = withWeather.flatMap((e) => e.weather_temperature ?? []);

  return {
    streaks,
    activity: {
      totalEntries: entries.length,
      lastEntryDate: entries[0].timestamp_started,
      firstEntryDate: oldest.timestamp_started,
      entriesThisWeek: count(entries.map((e) => Date.parse(e.timestamp_started) >= now - WEEK_MS)),
      entriesThisMonth: count(inThisMonth),
      entriesThisYear: count(inThisYear),
      avgEntriesPerWeek: +(entries.length / weeks).toFixed(1),
      totalDaysJournaled: new Set(dates).size,
    },
    timePatterns: {
      favoriteHour: favoriteHour && { hour: favoriteHour[0], count: favoriteHour[1] },
      favoriteDay: favoriteDay && { day: favoriteDay[0], count: favoriteDay[1] },
      dayDistribution: DAY_NAMES.map((day) => ({ day, entries: dayCounts.get(day) ?? 0 })),
    },
    mood: {
      current: entries[0].mood || null,
      mostFrequent: topMood && { mood: topMood[0], count: topMood[1] },
      mostFrequentThisMonth: topMoodThisMonth && { mood: topMoodThisMonth[0], count: topMoodThisMonth[1] },
      distribution: Object.fromEntries(moods),
    },
    music: {
      recentSong: recentSong
        ? {
          name: recentSong.spotify_track_name,
          artist: recentSong.spotify_track_artist,
          album: recentSong.spotify_track_album,
          albumArt: recentSong.spotify_track_image,
        }
        : null,
      topArtist: topArtist && { artist: topArtist[0], count: topArtist[1] },
      entriesWithSongs: withSongs.length,
      entriesWithoutSongs: entries.length - withSongs.length,
      uniqueArtists: artists.size,
    },
    weather: {
      mostCommonCondition: topCondition && { condition: topCondition[0], count: topCondition[1] },
      averageTemperatureCelsius: temperatures.length > 0
        ? +(temperatures.reduce((sum, t) => sum + t, 0) / temperatures.length).toFixed(1)
        : null,
      mostCommonLocation: topLocation && { location: topLocation[0], count: topLocation[1] },
      distribution: Object.fromEntries(conditions),
    },
    writing: {
      // Entry text is encrypted, so words and tasks can't be counted here. These
      // used to be counted from the ciphertext, which gave made-up numbers.
      totalWords: null,
      avgWordCount: null,
      longestEntry: null,
      entriesWithTasks: null,
      entriesWithReflections: entries.filter((e) => e.reflection_question && e.reflection_answer).length,
    },
    habits: getHabitStats(habits, completions, today.date),
  };
}
