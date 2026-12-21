import { beforeEach, describe, expect, it, vi } from 'vitest';
import { control, db, resetFake } from '@/test/fakeSupabase';
import { decryptText } from '@/utils/encryption';
import { deliveryDate } from '../delivery';
import { hasUnsealedLetter, hasWords, processPendingFutureLetters, saveLetterReply, withoutSalutation } from '../letters';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const chip = (attributes: string) => `<p>hi</p><div data-future-letter data-kind="note" ${attributes}></div>`;

beforeEach(() => {
  resetFake();
  vi.unstubAllEnvs();
});

describe('processPendingFutureLetters', () => {
  it('sends a sealed letter once', async () => {
    const content = chip(`data-sealed="true" data-letter-id="${ID}" data-message="hello"`);
    const first = await processPendingFutureLetters(content, 'e1', 'u1');
    expect(first.created).toHaveLength(1);
    expect(first.content).not.toContain('hello');
    expect(await decryptText(db.future_letters[0].message_encrypted as string, 'u1')).toBe('hello');

    await processPendingFutureLetters(first.content, 'e1', 'u1');
    // A retry after the response was lost starts from the old content.
    const retry = await processPendingFutureLetters(content, 'e1', 'u1');
    expect(retry.failed).toBe(0);
    expect(db.future_letters).toHaveLength(1);
  });

  it('sends both copies of a pasted letter', async () => {
    const one = chip(`data-sealed="true" data-letter-id="${ID}" data-message="hello"`);
    expect((await processPendingFutureLetters(one + one, 'e1', 'u1')).created).toHaveLength(2);
    expect(db.future_letters).toHaveLength(2);
  });

  it('sends a letter copied into another entry', async () => {
    const content = chip(`data-sealed="true" data-letter-id="${ID}" data-message="hello"`);
    await processPendingFutureLetters(content, 'e1', 'u1');
    const copy = await processPendingFutureLetters(content, 'e2', 'u1');
    expect(copy).toMatchObject({ failed: 0 });
    // A retry doesn't send it a third time.
    await processPendingFutureLetters(content, 'e2', 'u1');
    expect(db.future_letters.map((l) => l.source_entry_id)).toEqual(['e1', 'e2']);
    expect(copy.content).toContain(db.future_letters[1].id);
    expect(copy.content).not.toContain(ID);
  });

  it('keeps unsealed and failed letters in the entry', async () => {
    const draft = chip('data-sealed="false" data-message="not yet"');
    expect(await processPendingFutureLetters(draft, 'e1', 'u1')).toMatchObject({ content: draft, created: [], failed: 0 });

    control.failWrites = true;
    const sealed = chip(`data-sealed="true" data-letter-id="${ID}" data-message="hello"`);
    expect(await processPendingFutureLetters(sealed, 'e1', 'u1')).toMatchObject({ content: sealed, failed: 1 });
  });
});

it('never replaces a reply saved somewhere else', async () => {
  db.future_letters = [{ id: ID, user_id: 'u1' }];
  await saveLetterReply(ID, 'first', 'u1');
  await saveLetterReply(ID, 'first', 'u1'); // A retry after a lost response.
  await expect(saveLetterReply(ID, 'second', 'u1')).rejects.toThrow('already replied');
  expect(await decryptText(db.future_letters[0].reply_encrypted as string, 'u1')).toBe('first');
});

it('sends a letter for the date that was picked', async () => {
  vi.stubEnv('DEV', false);
  const letter = (delay: string) => chip(`data-sealed="true" data-message="hello" ${delay}`);
  const { created } = await processPendingFutureLetters(letter('data-deliver-in="1y"') + letter(''), 'e1', 'u1');
  // Letters sealed before there was a choice arrive in 6 months.
  expect(created.map((l) => l.deliverAt)).toEqual([deliveryDate('1y'), deliveryDate('6m')]);
});

it('notices a letter that has words but no delivery date', () => {
  expect(hasUnsealedLetter(chip('data-sealed="false" data-message="not yet"'))).toBe(true);
  expect(hasUnsealedLetter(chip('data-sealed="false"'))).toBe(false);
  expect(hasUnsealedLetter(chip('data-sealed="true" data-message="hello"'))).toBe(false);
});

describe('a letter that was sent before its entry could be saved', () => {
  const sealed = (message: string) => chip(`data-sealed="true" data-letter-id="${ID}" data-message="${message}"`);
  const messages = () => Promise.all(db.future_letters.map((l) => decryptText(l.message_encrypted as string, 'u1')));

  it('takes an edit instead of being sent twice', async () => {
    await processPendingFutureLetters(sealed('hello'), 'e1', 'u1');
    await processPendingFutureLetters(sealed('hello again'), 'e1', 'u1');
    expect(await messages()).toEqual(['hello again']);
  });

  it('sends an edit as a new letter once the first has been read', async () => {
    await processPendingFutureLetters(sealed('hello'), 'e1', 'u1');
    db.future_letters[0].opened_at = new Date().toISOString();
    await processPendingFutureLetters(sealed('hello again'), 'e1', 'u1');
    await processPendingFutureLetters(sealed('hello again'), 'e1', 'u1');
    expect(await messages()).toEqual(['hello', 'hello again']);
  });
});

it.each([
  ['Dear future me, hi', 'hi'],
  ['dear future me\n\nhi', 'hi'],
  ['Dear future me I hope so', 'I hope so'],
  ['Dear future me and my sister, hi', 'Dear future me and my sister, hi'],
  ["Dear future me's cat", "Dear future me's cat"],
  ['Dear future mechanic', 'Dear future mechanic'],
])('leaves out only the greeting of "%s"', (message, shown) => {
  expect(withoutSalutation(message)).toBe(shown);
});

it('needs more than a greeting', () => {
  expect(hasWords('Dear future me,\n')).toBe(false);
  expect(hasWords('Dear future me, hi')).toBe(true);
});
