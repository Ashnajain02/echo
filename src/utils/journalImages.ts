import { supabase } from '@/integrations/supabase/client';
import type { JournalEntry } from '@/types';
import { decryptJournalEntry } from '@/utils/encryption';
import { fetchAllRows } from '@/utils/supabaseRows';
import { logger } from '@/lib/logger';

/**
 * Photos live in a private bucket, so an entry stores a signed link that
 * expires. The link also contains the photo's storage path, which is what lets
 * an expired link be swapped for a new one when the entry is shown.
 */
const BUCKET = 'journal-images';
// Photos from the feature's first two hours have public links, which stopped
// working when the bucket was made private.
const LINK_PATH = new RegExp(`/storage/v1/object/(?:sign|public)/${BUCKET}/([^?#]+)`);
const STORED_LINK_SECONDS = 365 * 24 * 60 * 60;
const DISPLAY_LINK_SECONDS = 24 * 60 * 60;
const EXPIRY_MARGIN_MS = 5 * 60 * 1000;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Holds the link saved in the entry while a fresh one is on screen. */
export const ORIGINAL_SRC_ATTR = 'data-original-src';

/** The photo's path in the bucket, or null if this isn't one of our links. */
export function getImagePath(src: string | null | undefined): string | null {
  const path = src?.match(LINK_PATH)?.[1];
  if (!path) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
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
  // From the type, not the name, which can hold anything.
  const extension = file.type.split('/')[1].replace(/\W.*$/, '');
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
  if (!html || !LINK_PATH.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('img'))
    .map((img) => getImagePath(img.getAttribute('src')))
    .filter((path): path is string => path !== null);
}

/**
 * Deletes the photos of an entry that was just deleted, except any that another
 * entry or draft uses. That's checked against the server, since this tab may
 * not have loaded everything. If any other entry can't be read we can't tell,
 * so nothing is deleted. Never throws: a leftover file is harmless.
 */
export async function removeUnusedImages(deleted: Pick<JournalEntry, 'id' | 'content'>, userId: string): Promise<void> {
  const paths = getImagePaths(deleted.content).filter((path) => path.startsWith(`${userId}/`));
  if (paths.length === 0) return;

  try {
    const rows = await fetchAllRows((from, to) =>
      supabase
        .from('journal_entries')
        .select('id, entry_text')
        .eq('user_id', userId)
        .neq('id', deleted.id)
        .order('id')
        .range(from, to),
    );
    const others = await Promise.all(rows.map((row) => decryptJournalEntry({ content: row.entry_text }, userId)));
    const stillUsed = new Set(others.flatMap((entry) => getImagePaths(entry.content)));
    const unused = paths.filter((path) => !stillUsed.has(path));
    if (unused.length === 0) return;

    const { error } = await supabase.storage.from(BUCKET).remove(unused);
    if (error) throw error;
  } catch (error) {
    logger.warn('journalImages', 'failed to clean up images:', error);
  }
}
