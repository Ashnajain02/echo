import { intervalToDuration, isSameDay } from 'date-fns';

/**
 * Formats a date into a human-readable "time ago" string using the two largest units.
 * e.g., "3 months ago", "1 year and 2 weeks ago", "5 days ago"
 */
export function formatTimeAgo(date: string | Date): string {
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

  // Take the two largest units for a natural feel
  const display = parts.slice(0, 2).join(' and ');
  return `${display} ago`;
}
