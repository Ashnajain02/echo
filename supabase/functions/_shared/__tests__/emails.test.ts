import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseAudience } from '../audience';
import { findDueEmails, type EmailSettings } from '../dueEmails';
import { renderEmail } from '../emailContent';
import { sendEmail } from '../resend';

const ON: EmailSettings = { email_letters: true, email_year_ago: true, email_token: 'token' };
type Input = Parameters<typeof findDueEmails>[0];

// 9:05 am on 23 December in New York.
const MORNING = new Date('2026-12-23T14:05:00Z');
const letter = { user_id: 'ann', created_at: '2026-06-21T02:00:00Z', deliver_at: '2026-12-23T11:00:00Z' };
// 10 pm on the 23rd in New York, already the 24th in UTC.
const entry = { user_id: 'ann', timestamp_started: '2025-12-24T03:00:00Z' };

const find = (input: Partial<Input>) => findDueEmails({
  now: MORNING, letters: [], entries: [], sends: [],
  settings: new Map([['ann', ON]]), timezones: new Map([['ann', 'America/New_York']]), ...input,
});

describe('findDueEmails', () => {
  it('finds an arrived letter and an entry from a year ago, by the date where the person is', () => {
    expect(find({ letters: [letter] })).toEqual([
      { userId: 'ann', kind: 'letter', today: '2026-12-23', writtenOn: ['2026-06-20'] },
    ]);
    expect(find({ entries: [entry] })).toEqual([
      { userId: 'ann', kind: 'year_ago', today: '2026-12-23', writtenOn: ['2025-12-23'] },
    ]);
    expect(find({ entries: [{ ...entry, timestamp_started: '2025-12-24T06:00:00Z' }] })).toEqual([]);
  });

  it('sends one email when both are due, and the letter wins', () => {
    expect(find({ letters: [letter, letter], entries: [entry] })).toMatchObject([
      { kind: 'letter', writtenOn: ['2026-06-20', '2026-06-20'] },
    ]);
  });

  it('waits for the morning and stops at night', () => {
    expect(find({ letters: [letter], now: new Date('2026-12-23T12:59:00Z') })).toEqual([]);
    expect(find({ letters: [letter], now: new Date('2026-12-23T13:00:00Z') })).toHaveLength(1);
    expect(find({ letters: [letter], now: new Date('2026-12-24T02:00:00Z') })).toEqual([]);
    // The same moment is evening in Tokyo.
    expect(find({ letters: [letter], timezones: new Map([['ann', 'Asia/Tokyo']]) })).toEqual([]);
  });

  it('respects each setting', () => {
    const settings = new Map([['ann', { ...ON, email_letters: false }]]);
    expect(find({ letters: [letter], entries: [entry], settings })).toMatchObject([{ kind: 'year_ago' }]);
    expect(find({ entries: [entry], settings: new Map([['ann', { ...ON, email_year_ago: false }]]) })).toEqual([]);
    expect(find({ letters: [letter], settings: new Map() })).toEqual([]);
  });

  it('never sends twice in a day, or twice about one letter', () => {
    const sent = { user_id: 'ann', sent_on: '2026-12-23', kind: 'year_ago' as const, created_at: '2026-12-23T13:05:00Z' };
    expect(find({ letters: [letter], sends: [sent] })).toEqual([]);

    const tomorrow = new Date('2026-12-24T13:05:00Z');
    // Held back by the year-ago email, so it goes out the next day.
    expect(find({ letters: [letter], sends: [sent], now: tomorrow })).toHaveLength(1);
    expect(find({ letters: [letter], sends: [{ ...sent, kind: 'letter' }], now: tomorrow })).toEqual([]);
    expect(find({ letters: [letter], sends: [{ ...sent, user_id: 'bob' }] })).toHaveLength(1);
  });
});

describe('renderEmail', () => {
  it('says when it was written, and links to the app and to the off switch', () => {
    const one = renderEmail({ userId: 'ann', kind: 'letter', today: '2026-12-23', writtenOn: ['2026-06-20'] }, 'tok');
    expect(one.subject).toBe('A letter from you has arrived');
    expect(one.text).toContain('On June 20, 2026, you sealed');
    expect(one.html).toContain('#kind=letter&amp;token=tok');

    const two = renderEmail({ userId: 'ann', kind: 'letter', today: '2026-12-23', writtenOn: ['2026-06-20', '2026-06-21'] }, 'tok');
    expect(two.subject).toBe('2 letters from you have arrived');

    const entryEmail = renderEmail({ userId: 'ann', kind: 'year_ago', today: '2026-12-23', writtenOn: ['2025-12-23'] }, 'tok');
    expect(entryEmail.html).toContain('December 23, 2025');
    expect(entryEmail.text).toContain('/memories?day=2026-12-23');
  });
});

describe('parseAudience', () => {
  it('includes nobody unless told to', () => {
    expect(parseAudience(undefined).includes('ann@echo.test')).toBe(false);
    expect(parseAudience(' ').includes('')).toBe(false);
    const some = parseAudience('Ann@echo.test, bob@echo.test');
    expect(some.addresses).toEqual(['ann@echo.test', 'bob@echo.test']);
    expect(some.includes('ANN@echo.test')).toBe(true);
    expect(some.includes('eve@echo.test')).toBe(false);
    expect(parseAudience('everyone').includes('eve@echo.test')).toBe(true);
  });
});

describe('sendEmail', () => {
  const message = { to: 'ann@echo.test', subject: 's', html: 'h', text: 't', idempotencyKey: 'k', oneClickUnsubscribeUrl: 'https://echo.test/u' };
  const reply = (status: number, name = '') =>
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ name }), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [200, '', 'sent'],
    [409, 'invalid_idempotent_request', 'sent'],
    [409, 'concurrent_idempotent_requests', 'unavailable'],
    [422, 'validation_error', 'rejected'],
    [429, 'daily_quota_exceeded', 'unavailable'],
    [401, 'missing_api_key', 'unavailable'],
    [500, '', 'unavailable'],
  ])('reads a %s %s reply as %s', async (status, name, result) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reply(status, name);
    expect(await sendEmail('key', message)).toBe(result);
  });
});
