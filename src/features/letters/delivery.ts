/** When a letter arrives: the choices, the date each one leads to, and how that date reads. */
import { addDays, addMonths, addYears, differenceInCalendarDays, setHours, startOfDay } from 'date-fns';
import { formatEntryDateWithYear } from '@/utils/dateUtils';

export type DeliveryDelay = '1d' | '1m' | '6m' | '1y';

interface DeliveryOption {
  value: DeliveryDelay;
  label: string;
  addTo: (date: Date) => Date;
}

// addMonths and addYears stop at the end of shorter months (31 Aug -> 28 Feb, not 3 Mar).
export const DELIVERY_OPTIONS: DeliveryOption[] = [
  { value: '1d', label: '1 day', addTo: (date) => addDays(date, 1) },
  { value: '1m', label: '1 month', addTo: (date) => addMonths(date, 1) },
  { value: '6m', label: '6 months', addTo: (date) => addMonths(date, 6) },
  { value: '1y', label: '1 year', addTo: (date) => addYears(date, 1) },
];

/** For letters sealed before there was a choice. */
const DEFAULT_DELAY: DeliveryDelay = '6m';

/** Early enough that the letter is there whenever the day is started. */
const MORNING_HOUR = 6;

// In `npm run dev` every letter arrives after 30 seconds, whatever was chosen,
// so that opening one can be tried. Production builds never do this.
const DEV_DELIVERY_DELAY_MS = 30_000;

const optionFor = (delay: string | null | undefined): DeliveryOption =>
  DELIVERY_OPTIONS.find(({ value }) => value === delay)
  ?? DELIVERY_OPTIONS.find(({ value }) => value === DEFAULT_DELAY)!;

export const delayLabel = (delay: string | null): string => optionFor(delay).label;

/** The morning a letter sent at `from` should arrive, as an ISO timestamp. */
export function deliveryDate(delay: string | null | undefined, from: Date = new Date()): string {
  if (import.meta.env.DEV) return new Date(from.getTime() + DEV_DELIVERY_DELAY_MS).toISOString();
  return setHours(startOfDay(optionFor(delay).addTo(from)), MORNING_HOUR).toISOString();
}

export function arrivalLabel(deliverAt: string, now: Date = new Date()): string {
  const arrivesAt = new Date(deliverAt);
  if (arrivesAt <= now) return 'Arrived';
  const days = differenceInCalendarDays(arrivesAt, now);
  if (days === 0) return 'Arrives today';
  if (days === 1) return 'Arrives tomorrow';
  return `Arrives ${formatEntryDateWithYear(deliverAt)}`;
}
