import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearKeyCache, decryptJournalEntry, decryptText, DecryptionError,
  encryptJournalEntry, encryptText, EncryptionError,
} from '@/utils/encryption';

afterEach(() => {
  vi.restoreAllMocks();
  clearKeyCache();
});

describe('encryptText', () => {
  it.each([1, 100, 130, 500])('encrypts %i KB of text', async (kilobytes) => {
    const text = 'a b '.repeat(kilobytes * 256);
    const stored = await encryptText(text, 'u1');
    expect(stored).not.toContain('a b ');
    expect(await decryptText(stored, 'u1')).toBe(text);
  });

  it('throws instead of returning the plain text', async () => {
    vi.spyOn(window.crypto.subtle, 'encrypt').mockRejectedValue(new Error('nope'));
    await expect(encryptText('secret', 'u1')).rejects.toBeInstanceOf(EncryptionError);
    await expect(encryptText('secret', '')).rejects.toBeInstanceOf(EncryptionError);
  });

  it('tries again after a failed key derivation', async () => {
    vi.spyOn(window.crypto.subtle, 'deriveKey').mockRejectedValueOnce(new Error('transient'));
    await expect(encryptText('secret', 'u1')).rejects.toBeInstanceOf(EncryptionError);
    expect(await decryptText(await encryptText('secret', 'u1'), 'u1')).toBe('secret');
  });
});

describe('decryptText', () => {
  it('throws instead of returning ciphertext', async () => {
    const stored = await encryptText('secret', 'u1');
    await expect(decryptText(stored, 'someone-else')).rejects.toBeInstanceOf(DecryptionError);
  });

  it('reads text from before encryption as it is', async () => {
    expect(await decryptText('<p>Dear diary</p>', 'u1')).toBe('<p>Dear diary</p>');
    expect(await decryptText('Hello', 'u1')).toBe('Hello');
  });

  // Written by the original version of this module. If this fails, existing
  // entries can no longer be opened.
  it('opens an entry saved by an earlier version', async () => {
    const stored = 'kR2R2GRFqK1rRsj4gcZX7gS4fPtpWmxnUC4CjR6yooKi0OXkaFHtl5hjbPSrOAvHZ/HFf5h3OwVHczn2RlPkfDfCvKnWYTuuC5+7qQ==';
    expect(await decryptText(stored, '00000000-0000-4000-8000-000000000001')).toBe('{"content":"<p>old entry ✨</p>","comments":[]}');
  });
});

describe('journal entries', () => {
  it('keeps content and comments', async () => {
    const comments = [{ id: 'c', content: 'a note', createdAt: 1 }];
    const encrypted = await encryptJournalEntry({ content: '<p>x</p>', comments }, 'u1');
    expect(encrypted.comments).toBeUndefined();
    expect(await decryptJournalEntry(encrypted, 'u1')).toEqual({ content: '<p>x</p>', comments });
  });

  it('keeps comments when the content is empty', async () => {
    const comments = [{ id: 'c', content: 'a note', createdAt: 1 }];
    const decrypted = await decryptJournalEntry(await encryptJournalEntry({ content: '', comments }, 'u1'), 'u1');
    expect(decrypted.comments).toEqual(comments);
  });
});
