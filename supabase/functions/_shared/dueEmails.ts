import { toLocalTime } from "./localTime.ts";

export type EmailKind = "letter" | "year_ago";

/** The setting in `profiles` that turns each email on or off. */
export const EMAIL_SETTING = { letter: "email_letters", year_ago: "email_year_ago" } as const;

export interface EmailSettings {
  email_letters: boolean;
  email_year_ago: boolean;
  email_token: string;
}

export interface ArrivedLetter {
  user_id: string;
  created_at: string;
  deliver_at: string;
}

export interface PastEntry {
  user_id: string;
  timestamp_started: string;
}

export interface EmailSend {
  user_id: string;
  sent_on: string;
  kind: EmailKind;
  created_at: string;
}

export interface DueEmail {
  userId: string;
  kind: EmailKind;
  /** Today where the person is, YYYY-MM-DD. */
  today: string;
  /** The dates (YYYY-MM-DD) the letters were written, or the entry's date. */
  writtenOn: string[];
}

interface Candidates {
  now: Date;
  letters: ArrivedLetter[];
  entries: PastEntry[];
  sends: EmailSend[];
  settings: Map<string, EmailSettings>;
  timezones: Map<string, string>;
}

/** For someone whose entries never recorded a timezone. */
const FALLBACK_TIMEZONE = "America/New_York";

// Never overnight. The job runs hourly, so a missed morning is made up later in the day.
const FIRST_HOUR = 8;
const LAST_HOUR = 20;

/**
 * Who should get which email right now: at most one per person per day, and the
 * letter when both are due. A one-year letter arrives on its entry's anniversary.
 */
export function findDueEmails({ now, letters, entries, sends, settings, timezones }: Candidates): DueEmail[] {
  const userIds = new Set([...letters, ...entries].map((row) => row.user_id));

  return [...userIds].flatMap((userId): DueEmail[] => {
    const wants = settings.get(userId);
    if (!wants) return [];

    // The person's timezone now, which is also how the app decides an entry's date.
    const timezone = timezones.get(userId) ?? FALLBACK_TIMEZONE;
    const dateOf = (moment: string) => toLocalTime(moment, timezone).date;
    const { date: today, hour, year } = toLocalTime(now, timezone);
    if (hour < FIRST_HOUR || hour > LAST_HOUR) return [];

    const ownSends = sends.filter((send) => send.user_id === userId);
    if (ownSends.some((send) => send.sent_on === today)) return [];

    if (wants.email_letters) {
      const lastLetterEmail = Math.max(
        0,
        ...ownSends.filter((send) => send.kind === "letter").map((send) => Date.parse(send.created_at)),
      );
      const writtenOn = letters
        .filter((letter) => letter.user_id === userId && Date.parse(letter.deliver_at) > lastLetterEmail)
        .map((letter) => dateOf(letter.created_at))
        .sort();
      if (writtenOn.length > 0) return [{ userId, kind: "letter", today, writtenOn }];
    }

    if (wants.email_year_ago) {
      const yearAgo = `${year - 1}${today.slice(4)}`;
      if (entries.some((entry) => entry.user_id === userId && dateOf(entry.timestamp_started) === yearAgo)) {
        return [{ userId, kind: "year_ago", today, writtenOn: [yearAgo] }];
      }
    }
    return [];
  });
}
