import posthog from 'posthog-js';
import { hasAuthTokens, scrubUrls } from './scrubUrls';

/**
 * Product analytics (PostHog). Deliberately conservative given Echo's core
 * promise that a journal is private:
 *
 *   - Session recording is explicitly disabled, full stop. Not left to the
 *     PostHog project's dashboard toggle.
 *   - Autocapture records that a control was clicked, never what it says.
 *     Button labels can hold the user's own words (a draft's first line, a
 *     song title, a habit name), so all text and attributes are masked.
 *   - Sign-in links put session tokens in the address. Nothing starts until
 *     Supabase has removed them, and `before_send` strips them as a backstop.
 *   - Feature flags are off: their requests carry saved addresses and don't
 *     go through `before_send`.
 *   - No PII beyond the Supabase user id is ever sent as an identify trait.
 *
 * No-ops entirely if VITE_POSTHOG_KEY isn't set (e.g. local dev before
 * it's configured) — every export here is safe to call unconditionally.
 */

const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';

let initialized = false;
/** Calls made while waiting for a sign-in link to be processed. */
let waiting: (() => void)[] | null = null;

function whenReady(action: () => void): void {
  if (initialized) action();
  else waiting?.push(action);
}

export function initAnalytics(): void {
  if (initialized || waiting || !POSTHOG_KEY) return;

  // PostHog remembers the first address it sees, so it mustn't see this one.
  // If the link never gets processed, analytics stays off for this page load.
  if (hasAuthTokens(window.location.href)) {
    waiting = [];
    const startOnceClean = () => {
      if (hasAuthTokens(window.location.href)) return;
      window.removeEventListener('hashchange', startOnceClean);
      start();
    };
    window.addEventListener('hashchange', startOnceClean);
    return;
  }
  start();
}

function start(): void {
  if (!POSTHOG_KEY) return;

  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    person_profiles: 'identified_only', // don't create profiles for anonymous/logged-out visitors
    capture_pageview: 'history_change', // every page, not only the first one loaded
    capture_pageleave: true, // required for accurate time-on-page
    disable_session_recording: true, // see file header — non-negotiable for this app
    autocapture: {
      element_allowlist: ['a', 'button', 'input', 'select', 'textarea', 'label'],
    },
    mask_all_text: true,
    mask_all_element_attributes: true,
    advanced_disable_flags: true,
    before_send: (event) => event && scrubUrls(event),
  });

  initialized = true;
  waiting?.forEach((action) => action());
  waiting = null;
}

/** Ties subsequent events to the Supabase user id. Call on sign-in. */
export function identifyUser(userId: string): void {
  whenReady(() => posthog.identify(userId));
}

/** Clears the identified user. Call on sign-out. */
export function resetAnalyticsIdentity(): void {
  whenReady(() => posthog.reset());
}

/** Fires a custom product event. Never pass anything the user wrote. */
export function trackEvent(name: string, properties?: Record<string, unknown>): void {
  whenReady(() => posthog.capture(name, properties));
}

/**
 * Forwards an application error to PostHog as a queryable event — the one
 * sink `logger.error` calls (see src/lib/logger.ts). Before this, every
 * `logger.error` call went to `console.error` and nowhere else: not
 * recoverable from production, not visible to anyone unless a user had
 * their devtools open and filed a bug report with a screenshot. PostHog was
 * chosen over standing up something like Sentry because it's already
 * installed and already identifying users (see identifyUser below) — this
 * is the zero-new-infra first step, not a replacement for a real error
 * monitor if/when one gets set up.
 *
 * Throttled per (scope + message): a broken retry loop turning into a
 * PostHog event-quota incident would be a worse outcome than the silence
 * this replaces.
 */
const ERROR_REPORT_THROTTLE_MS = 10_000;
const recentErrorReports = new Map<string, number>();

export function reportError(scope: string, message: string, error?: unknown): void {
  if (!initialized && !waiting) return;

  const key = `${scope}:${message}`;
  const now = Date.now();
  const last = recentErrorReports.get(key);
  if (last !== undefined && now - last < ERROR_REPORT_THROTTLE_MS) return;
  recentErrorReports.set(key, now);

  const errorMessage = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof (error as { message: unknown }).message === 'string'
      ? (error as { message: string }).message
      : undefined;
  // Supabase (PostgREST/Auth/Storage) errors carry a `code` — useful for
  // grouping ('23505' unique violation, '429' rate limited, etc.); plain
  // network failures (TypeError: Failed to fetch) won't have one.
  const errorCode = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;

  const properties = {
    scope,
    message,
    error_message: errorMessage,
    error_name: error instanceof Error ? error.name : undefined,
    error_code: errorCode,
    path: typeof window !== 'undefined' ? window.location.pathname : undefined,
  };
  whenReady(() => posthog.capture('app_error', properties));
}
