const AUTH_TOKEN = /\b((?:access|refresh|provider|provider_refresh)_token|token_hash)=[^&\s"']+/g;
const URL_HASH = /(https?:\/\/[^\s#"']*)#[^\s"']*/g;

/** Whether an address carries sign-in tokens, as links from Google or our emails do. */
export function hasAuthTokens(url: string): boolean {
  return url.search(AUTH_TOKEN) !== -1;
}

function scrub(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(URL_HASH, '$1').replace(AUTH_TOKEN, '$1=removed');
  }
  if (Array.isArray(value)) return value.map(scrub);
  // Plain objects only: dates and the like are passed through as they are.
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]));
  }
  return value;
}

/**
 * A copy of an analytics event without the part of any address after `#`, or
 * any sign-in token, at any depth.
 */
export function scrubUrls<T extends object>(event: T): T {
  return scrub(event) as T;
}
