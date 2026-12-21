import { supabase } from '@/integrations/supabase/client';
import type { JournalEntry } from '@/types';
import { logger } from '@/lib/logger';

/**
 * Photos live in a private bucket, so an entry stores a signed link that
 * expires. The link also contains the photo's storage path, which is what lets
 * an expired link be swapped for a new one when the entry is shown.
 */
const BUCKET = 'journal-images';
const SIGNED_PATH_MARKER = `/storage/v1/object/sign/${BUCKET}/`;
const STORED_LINK_SECONDS = 365 * 24 * 60 * 60;
const DISPLAY_LINK_SECONDS = 24 * 60 * 60;
const EXPIRY_MARGIN_MS = 5 * 60 * 1000;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Holds the link saved in the entry while a fresh one is on screen. */
export const ORIGINAL_SRC_ATTR = 'data-original-src';

/** The photo's path in the bucket, or null if this isn't one of our links. */
export function getImagePath(src: string | null | undefined): string | null {
  const start = src?.indexOf(SIGNED_PATH_MARKER) ?? -1;
  if (!src || start === -1) return null;
  const path = src.slice(start + SIGNED_PATH_MARKER.length).split(/[?#]/)[0];
  try {
    return decodeURIComponent(path) || null;
  } catch {
    return path || null;
  }
}

/** Whether a signed link has expired or is about to. Unreadable tokens count as expired. */
export function isImageLinkExpired(src: string, now = Date.now()): boolean {
  try {
    const token = new URL(src).searchParams.get('token') ?? '';
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload)) as { exp: number };
    return !(exp * 1000 > now + EXPIRY_MARGIN_MS);
  } catch {
    return true;
  }
}

export async function signImagePath(path: string, forStorage = false): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, forStorage ? STORED_LINK_SECONDS : DISPLAY_LINK_SECONDS);
  if (error) throw error;
  return data.signedUrl;
}

/** Uploads a photo and returns the link to store in the entry. */
export async function uploadJournalImage(file: File, userId: string): Promise<string> {
  const extension = file.name.includes('.') ? file.name.split('.').pop() : file.type.split('/')[1];
  const path = `${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  const { data, error } = await supabase.storage.from(BUCKET).upload(path, file);
  if (error) throw error;
  return signImagePath(data.path, true);
}

/** Puts a fresh link on an image element, remembering the stored one. */
export async function refreshImageElement(img: HTMLImageElement): Promise<void> {
  const src = img.getAttribute('src');
  const path = getImagePath(src);
  if (!src || !path) return;
  try {
    const fresh = await signImagePath(path);
    if (!img.hasAttribute(ORIGINAL_SRC_ATTR)) img.setAttribute(ORIGINAL_SRC_ATTR, src);
    img.setAttribute('src', fresh);
  } catch (error) {
    logger.error('journalImages', 'failed to refresh image link:', error);
  }
}

export function getImagePaths(html: string): string[] {
  if (!html?.includes(SIGNED_PATH_MARKER)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('img'))
    .map((img) => getImagePath(img.getAttribute('src')))
    .filter((path): path is string => path !== null);
}

/**
 * Deletes the photos of an entry that was just deleted. Photos that another
 * entry or draft also uses are kept, and if any other entry can't be read we
 * can't tell, so nothing is deleted. Never throws: a leftover file is harmless.
 */
export async function removeUnusedImages(
  deleted: JournalEntry,
  remaining: JournalEntry[],
  userId: string,
): Promise<void> {
  const others = remaining.filter((entry) => entry.id !== deleted.id);
  if (others.some((entry) => entry.decryptionFailed)) return;

  const stillUsed = new Set(others.flatMap((entry) => getImagePaths(entry.content)));
  const unused = getImagePaths(deleted.content).filter(
    (path) => path.startsWith(`${userId}/`) && !stillUsed.has(path),
  );
  if (unused.length === 0) return;

  const { error } = await supabase.storage.from(BUCKET).remove(unused);
  if (error) logger.warn('journalImages', 'failed to delete images:', error);
}
