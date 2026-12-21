/** Database errors describe tables and constraints, which means nothing to a user. */
const isDatabaseError = (error: object) => 'details' in error && 'hint' in error;

/** What each browser says when a request never reached the server. */
const NETWORK_FAILURE = /^(TypeError: )?(Failed to fetch|NetworkError|Load failed|fetch failed)/i;

/**
 * Pull a user-readable message out of a thrown value of unknown shape.
 * Handles `Error`, plain strings, and `{ message: string }` objects (the
 * shape Supabase + many third-party SDKs throw with). Technical messages are
 * replaced by the fallback.
 */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (typeof error === 'string') return error;
  if (typeof error !== 'object' || error === null || !('message' in error)) return fallback;

  const { message } = error;
  if (typeof message !== 'string' || !message) return fallback;
  return isDatabaseError(error) || NETWORK_FAILURE.test(message) ? fallback : message;
}

/** The stored text isn't what this tab started from, so saving would overwrite newer writing. */
export class EntryChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EntryChangedError';
  }
}
