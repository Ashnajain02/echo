/**
 * Where to go after signing in with Google, which leaves the site and always
 * comes back to the home page.
 */
const KEY = 'echo:return-path';

export function rememberReturnPath(path: string): void {
  try {
    sessionStorage.setItem(KEY, path);
  } catch { /* private mode */ }
}

/** Reads the path once and forgets it. */
export function takeReturnPath(): string | null {
  try {
    const path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    // Only pages of this site.
    return path && /^\/(?!\/)/.test(path) ? path : null;
  } catch {
    return null;
  }
}
