import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasAuthTokens, scrubUrls } from '../scrubUrls';

const posthog = vi.hoisted(() => ({ init: vi.fn(), identify: vi.fn(), capture: vi.fn(), reset: vi.fn() }));
vi.mock('posthog-js', () => ({ default: posthog }));

const SIGN_IN_HASH = '#access_token=AAA&expires_in=3600&refresh_token=RRR&token_type=bearer';

describe('scrubUrls', () => {
  it('removes tokens at any depth and keeps the rest', () => {
    const timestamp = new Date();
    const event = {
      event: '$identify',
      timestamp,
      properties: { $current_url: `https://echo.test/auth?x=1${SIGN_IN_HASH}`, count: 2, list: [`https://echo.test/${SIGN_IN_HASH}`] },
      $set_once: { $initial_current_url: `https://echo.test/${SIGN_IN_HASH}` },
    };
    const clean = scrubUrls(event);

    expect(JSON.stringify(clean)).not.toMatch(/AAA|RRR/);
    expect(clean.properties.$current_url).toBe('https://echo.test/auth?x=1');
    expect(clean.properties.count).toBe(2);
    expect(clean.timestamp).toBe(timestamp);
  });

  it('removes tokens that are not inside a full address', () => {
    expect(scrubUrls({ m: `failed for ${SIGN_IN_HASH}` }).m).not.toMatch(/AAA|RRR/);
  });

  it('recognises only addresses with tokens', () => {
    expect(hasAuthTokens(`https://echo.test/${SIGN_IN_HASH}`)).toBe(true);
    expect(hasAuthTokens('https://echo.test/#error=access_denied')).toBe(false);
    expect(hasAuthTokens('https://echo.test/')).toBe(false);
  });
});

describe('initAnalytics', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('VITE_POSTHOG_KEY', 'test-key');
    window.history.replaceState(null, '', '/');
  });

  it('starts right away on an ordinary address, with text masked', async () => {
    const { initAnalytics } = await import('../analytics');
    initAnalytics();
    expect(posthog.init).toHaveBeenCalledWith('test-key', expect.objectContaining({
      mask_all_text: true,
      mask_all_element_attributes: true,
      advanced_disable_flags: true,
      disable_session_recording: true,
    }));
  });

  it('waits until sign-in tokens leave the address, then sends what was held', async () => {
    window.history.replaceState(null, '', `/${SIGN_IN_HASH}`);
    const { initAnalytics, identifyUser } = await import('../analytics');
    initAnalytics();
    identifyUser('user-1');
    window.dispatchEvent(new Event('hashchange'));
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.identify).not.toHaveBeenCalled();

    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new Event('hashchange'));
    window.dispatchEvent(new Event('hashchange'));
    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.identify).toHaveBeenCalledWith('user-1');
  });
});
