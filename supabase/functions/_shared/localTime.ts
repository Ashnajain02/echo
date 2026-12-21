/** A moment as it read on the clock and calendar where it happened. */
export interface LocalTime {
  /** YYYY-MM-DD */
  date: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  /** 0 is Sunday. */
  weekday: number;
}

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

/** Converts a moment to a timezone. Missing or unknown timezones read as UTC. */
export function toLocalTime(moment: string | number | Date, timezone?: string | null): LocalTime {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = getFormatter(timezone || "UTC");
  } catch {
    formatter = getFormatter("UTC");
  }

  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(moment)).map(({ type, value }) => [type, Number(value)]),
  ) as Record<string, number>;
  const { year, month, day, hour } = parts;
  const midnight = new Date(Date.UTC(year, month - 1, day));
  return {
    date: midnight.toISOString().slice(0, 10),
    year,
    month,
    day,
    hour,
    weekday: midnight.getUTCDay(),
  };
}

/** Days from one YYYY-MM-DD to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * Current and longest runs of consecutive days. The current run may end
 * yesterday, since today isn't over yet.
 */
export function getStreaks(dates: string[], today: string): { current: number; longest: number } {
  const days = [...new Set(dates)].sort();
  let longest = 0;
  let run = 0;
  days.forEach((day, i) => {
    run = i > 0 && daysBetween(days[i - 1], day) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  const sinceLast = days.length > 0 ? daysBetween(days[days.length - 1], today) : Infinity;
  return { current: sinceLast <= 1 ? run : 0, longest };
}
