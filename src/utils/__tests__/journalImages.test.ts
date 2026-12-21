import { expect, it, vi } from 'vitest';
import { getImagePath, isImageLinkExpired, ORIGINAL_SRC_ATTR, refreshImageElement } from '@/utils/journalImages';

vi.mock('@/integrations/supabase/client', () => import('@/test/fakeSupabase'));
vi.mock('@/lib/analytics', () => ({ reportError: vi.fn(), trackEvent: vi.fn() }));

const link = (exp: number) =>
  `https://fake.supabase.co/storage/v1/object/sign/journal-images/u1/my%20cat.png?token=h.${btoa(JSON.stringify({ exp }))}.s`;

it('finds the photo in a signed link', () => {
  expect(getImagePath(link(1))).toBe('u1/my cat.png');
  expect(getImagePath('https://fake.supabase.co/storage/v1/object/public/journal-images/u1/old.png')).toBe('u1/old.png');
  expect(getImagePath('https://example.com/a.png')).toBeNull();
});

it('knows when a link has expired', () => {
  const now = Date.parse('2027-01-17T00:00:00Z');
  expect(isImageLinkExpired(link(now / 1000 - 60), now)).toBe(true);
  expect(isImageLinkExpired(link(now / 1000 + 86_400), now)).toBe(false);
  expect(isImageLinkExpired('https://example.com/a.png', now)).toBe(true);
});

it('shows a fresh link and remembers the saved one', async () => {
  const img = document.createElement('img');
  img.setAttribute('src', link(1));
  await refreshImageElement(img);
  expect(img.getAttribute('src')).toContain('token=fresh');
  expect(img.getAttribute(ORIGINAL_SRC_ATTR)).toBe(link(1));
});
