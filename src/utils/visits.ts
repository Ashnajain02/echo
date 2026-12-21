/** Being away for this long ends a visit. */
export const VISIT_GAP_MS = 30 * 60_000;

interface VisitLog {
  visited_at: string;
  city: string | null;
  region: string | null;
  country: string | null;
}

/** An unknown place could be anywhere, so it matches. */
const mayBeSamePlace = (a: VisitLog, b: VisitLog) =>
  !a.country || !b.country || (a.city === b.city && a.region === b.region && a.country === b.country);

/**
 * Combines logs of the same visit into one, dated when it started. A row used
 * to be saved on every page load, so older visits have several. Logs from
 * different places stay apart. Takes and returns newest first.
 */
export function mergeVisits<T extends VisitLog>(logs: T[]): T[] {
  const visits: T[] = [];
  for (const log of logs) {
    const later = visits[visits.length - 1];
    const isSameVisit = later
      && Date.parse(later.visited_at) - Date.parse(log.visited_at) < VISIT_GAP_MS
      && mayBeSamePlace(later, log);

    if (!isSameVisit) visits.push(log);
    else visits[visits.length - 1] = log.country ? log : { ...later, visited_at: log.visited_at };
  }
  return visits;
}
