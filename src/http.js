// -----------------------------------------------------------------------------
// One JSON GET, with a timeout, an identifying User-Agent and errors that say
// what went wrong without the query (the coordinates of the home are in it).
// -----------------------------------------------------------------------------

export const USER_AGENT =
  'gladys-dansmarue-fixmystreet (+https://github.com/guim31/gladys-dansmarue-fixmystreet)';

// A server asking to wait longer is asked again after this.
const MAX_RETRY_AFTER_MS = 6 * 60 * 60 * 1000;

export class HttpError extends Error {
  constructor(message, { status = null, retryAfterMs = null } = {}) {
    super(message);
    this.status = status;
    this.rateLimited = status === 429;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Retry-After in ms (seconds or an HTTP date), null if absent or unreadable. */
export function retryAfterMs(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(MAX_RETRY_AFTER_MS, seconds * 1000);
  }
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.min(MAX_RETRY_AFTER_MS, Math.max(0, date - now)) : null;
}

/**
 * @param {Function} fetchImpl
 * @param {string} url
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {Function} [options.now]
 */
export async function getJson(fetchImpl, url, { timeoutMs = 30000, now = Date.now } = {}) {
  const host = new URL(url).host;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.message);
    throw new HttpError(`${host} unreachable (${reason})`);
  }
  if (response.status !== 200) {
    throw new HttpError(`${host} answered HTTP ${response.status}`, {
      status: response.status,
      retryAfterMs: retryAfterMs(response.headers?.get?.('retry-after'), now()),
    });
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(`${host} did not answer JSON`, { status: response.status });
  }
}
