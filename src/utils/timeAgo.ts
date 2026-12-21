import { intervalToDuration, isSameDay } from 'date-fns';

/**
 * Formats a date into a human-readable "time ago" string using the two largest units.
 * e.g., "3 months ago", "1 year and 2 weeks ago", "5 days ago"
 * Pass `maxUnits` 1 for only the largest.
 */
export function formatTimeAgo(date: string | Date, maxUnits = 2): string {
  const target = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const { years = 0, months = 0, days = 0 } = intervalToDuration({ start: target, end: now });

  const parts = [
    [years, 'year'],
    [months, 'month'],
    [Math.floor(days / 7), 'week'],
    [days % 7, 'day'],
  ].flatMap(([count, unit]) => (Number(count) > 0 ? [`${count} ${unit}${count === 1 ? '' : 's'}`] : []));

  if (parts.length === 0) {
    return target < now && !isSameDay(target, now) ? 'yesterday' : 'today';
  }

  const display = parts.slice(0, maxUnits).join(' and ');
  return `${display} ago`;
}

const SMALL_NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * "One year ago today", for an entry from this day in an earlier year. Both are
 * YYYY-MM-DD. Counts calendar years: by the clock, an entry written later in
 * the day would still be 11 months old.
 */
export function formatYearsAgoToday(date: string, today: string): string {
  const years = Number(today.slice(0, 4)) - Number(date.slice(0, 4));
  return `${SMALL_NUMBERS[years - 1] ?? years} year${years === 1 ? '' : 's'} ago today`;
}
