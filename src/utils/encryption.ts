/**
 * Encryption utilities for securing user data.
 * Uses AES-GCM with a key derived from the user's ID via PBKDF2.
 */
import type { JournalComment } from '@/types';
import { logger } from '@/lib/logger';

// Cache derived keys per user session to avoid 100K PBKDF2 iterations on every
// call. Holds the promise, so concurrent first calls share one derivation.
const keyCache = new Map<string, Promise<CryptoKey>>();

/** Thrown when stored ciphertext can't be turned back into text. */
export class DecryptionError extends Error {
  constructor(cause?: unknown) {
    super("This couldn't be unlocked. Please reload the page and try again.");
    this.name = 'DecryptionError';
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

/** Thrown when text can't be encrypted. Nothing is ever stored in its place. */
export class EncryptionError extends Error {
  constructor(cause?: unknown) {
    super("This couldn't be encrypted, so it wasn't saved. Please try again.");
    this.name = 'EncryptionError';
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

async function deriveKey(userId: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(userId),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey'],
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: encoder.encode('journal-encryption-salt'),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export const deriveKeyFromUserId = (userId: string): Promise<CryptoKey> => {
  const cached = keyCache.get(userId);
  if (cached) return cached;

  const key = deriveKey(userId);
  keyCache.set(userId, key);
  // Don't remember a failure: the next call should try again.
  key.catch(() => keyCache.delete(userId));
  return key;
};

export const clearKeyCache = () => keyCache.clear();

const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
// Spreading a whole entry into String.fromCharCode overflows the call stack at
// roughly 110 KB, so bytes are converted a slice at a time.
const BASE64_CHUNK_BYTES = 0x8000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK_BYTES));
  }
  return btoa(binary);
}

/**
 * Whether a stored value has the shape encryptText produces: base64 that is
 * long enough to hold an IV and an auth tag. Anything else is text from before
 * encryption existed (or from the old plaintext fallback) and is read as is.
 */
function looksEncrypted(value: string): boolean {
  if (value.length % 4 !== 0 || !BASE64_PATTERN.test(value)) return false;
  return (value.length / 4) * 3 >= IV_BYTES + GCM_TAG_BYTES;
}

/**
 * Encrypts text using AES-GCM and returns base64(IV + ciphertext).
 *
 * Throws EncryptionError on failure. It must never hand back the original
 * text: callers store the result, so that would save a private entry in the
 * clear without anyone knowing.
 */
export const encryptText = async (text: string, userId: string): Promise<string> => {
  if (!text) return text;
  if (!userId) throw new EncryptionError('missing user id');

  try {
    const key = await deriveKeyFromUserId(userId);
    const iv = window.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const encrypted = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(text),
    );

    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(encrypted), iv.length);
    return bytesToBase64(combined);
  } catch (error) {
    logger.error('encryption', 'encryptText failed:', error);
    throw new EncryptionError(error);
  }
};

/**
 * Decrypts a value written by encryptText. Values that were never encrypted
 * are returned unchanged.
 *
 * Throws DecryptionError on failure. It must never hand back the ciphertext:
 * callers that re-encrypt and save the result would replace the real entry
 * with scrambled text.
 */
export const decryptText = async (encryptedText: string, userId: string): Promise<string> => {
  if (!encryptedText || !looksEncrypted(encryptedText)) return encryptedText;
  if (!userId) throw new DecryptionError('missing user id');

  try {
    const key = await deriveKeyFromUserId(userId);
    const bytes = Uint8Array.from(atob(encryptedText), (char) => char.charCodeAt(0));
    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) },
      key,
      bytes.slice(IV_BYTES),
    );
    return new TextDecoder().decode(decrypted);
  } catch (error) {
    logger.error('encryption', 'decryptText failed:', error);
    throw new DecryptionError(error);
  }
};

/**
 * Minimal shape required for entry-level encrypt/decrypt.
 * Generic over the concrete entry type so callers (JournalEntry, draft rows,
 * etc.) get their original type back from these functions instead of a widened
 * `Record<string, unknown>`.
 */
type EncryptableEntry = { content: string; comments?: JournalComment[] };

/**
 * Encrypts the content field of an entry (and folds comments into the
 * encrypted blob). Returns the same shape with `content` replaced by ciphertext
 * and `comments` removed.
 */
export const encryptJournalEntry = async <T extends EncryptableEntry>(
  entry: T,
  userId: string,
): Promise<T> => {
  if (!entry) return entry;
  if (!entry.content && !entry.comments?.length) return { ...entry };

  const dataToEncrypt = JSON.stringify({
    content: entry.content,
    comments: entry.comments ?? [],
  });

  const { comments: _comments, ...rest } = entry;
  void _comments;

  return {
    ...(rest as T),
    content: await encryptText(dataToEncrypt, userId),
  };
};

/**
 * Decrypts the content field of an entry. Supports both the legacy plain-text
 * format and the current JSON-wrapped `{ content, comments }` format.
 * Throws DecryptionError if the content can't be unlocked.
 */
export const decryptJournalEntry = async <T extends EncryptableEntry>(
  entry: T,
  userId: string,
): Promise<T> => {
  if (!entry) return entry;
  if (!entry.content) return { ...entry };

  const decryptedText = await decryptText(entry.content, userId);

  try {
    const parsed = JSON.parse(decryptedText);
    if (parsed && typeof parsed === 'object' && typeof parsed.content === 'string') {
      return {
        ...entry,
        content: parsed.content,
        comments: Array.isArray(parsed.comments) ? parsed.comments : [],
      };
    }
  } catch {
    // Not JSON: legacy plain-text format.
  }

  return { ...entry, content: decryptedText, comments: [] };
};
