const TIMEOUT_MS = 30_000;
/** Uploads can take a while on a slow connection. */
const UPLOAD_TIMEOUT_MS = 120_000;
/** Browsers refuse `keepalive` requests with a body over 64 KB. */
const MAX_KEEPALIVE_BYTES = 60_000;

/**
 * `fetch` for the database client. A request that never gets an answer fails
 * instead of holding up every save behind it, and one sent while the page is
 * being closed is allowed to finish.
 */
export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const abort = () => controller.abort(init?.signal?.reason);
  if (init?.signal?.aborted) abort();
  init?.signal?.addEventListener('abort', abort);

  const isText = typeof init?.body === 'string';
  const timer = setTimeout(
    () => controller.abort(new Error('The request timed out.')),
    init?.body && !isText ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS,
  );
  const keepalive = isText
    && document.visibilityState === 'hidden'
    && new TextEncoder().encode(init.body as string).length < MAX_KEEPALIVE_BYTES;

  try {
    return await fetch(input, { ...init, signal: controller.signal, ...(keepalive && { keepalive }) });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
};
