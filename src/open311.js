// -----------------------------------------------------------------------------
// Open311 GeoReport v2, the public API of FixMyStreet (mySociety) and of many
// city services: GET <server>/requests.json, optionally between `start_date`
// and `end_date` (ISO 8601), newest first, a page capped by the server (1000
// on FixMyStreet). The standard has no geographic filter: the reports of the
// whole server are read, and the radius is applied here.
//
// Two shapes of answer exist: the bare array of the specification (San
// Francisco…) and FixMyStreet's `{ "service_requests": [...] }`. Coordinates
// are numbers or strings. XML is not read.
// -----------------------------------------------------------------------------

import { getJson } from './http.js';

// FixMyStreet takes about 12 s for a page of 1000 reports.
const TIMEOUT_MS = 60000;

/** "2026-12-05T08:52:19Z", the form every server reads. */
export const isoDate = (time) => new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z');

const number = (value) => {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isFinite(parsed) ? parsed : null;
};

const clean = (text, max) => {
  if (typeof text !== 'string') {
    return null;
  }
  const value = text.replace(/\s+/g, ' ').trim();
  if (!value) {
    return null;
  }
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
};

/** The page of a report on a FixMyStreet server ("/report/<id>"), else null. */
export function reportUrl(serverUrl, id) {
  const url = new URL(serverUrl);
  return url.protocol === 'https:' && /fixmystreet/i.test(url.hostname)
    ? `${url.origin}/report/${encodeURIComponent(id)}`
    : null;
}

/** An Open311 request as a report of the integration (null if unusable). */
export function toReport(request, serverUrl) {
  const id = request?.service_request_id;
  const time = Date.parse(request?.requested_datetime ?? '');
  if (id === undefined || id === null || id === '' || !Number.isFinite(time)) {
    return null;
  }
  const service = clean(request.service_name, 80) ?? clean(request.service_code, 80);
  return {
    id: String(id),
    type: 'open311',
    service,
    serviceCode: clean(request.service_code, 120),
    // FixMyStreet gives a title and no address; the specification an address.
    detail: clean(request.title, 120) ?? clean(request.description, 120),
    address: clean(request.address, 120),
    status: clean(request.status, 20),
    date: null,
    time,
    dayOnly: false,
    latitude: number(request.lat),
    longitude: number(request.long),
    url: reportUrl(serverUrl, String(id)),
  };
}

export class Open311Client {
  constructor({ fetch: fetchImpl, now = Date.now } = {}) {
    this.fetch = fetchImpl ?? ((...args) => fetch(...args));
    this.now = now;
    // Per server, the longest page seen: a shorter page is the last of its window.
    this.caps = new Map();
  }

  /**
   * One page of reports requested between two times (ms), newest first.
   * @returns {Promise<{reports: object[], size: number}>}
   */
  async page(serverUrl, { start, end } = {}) {
    const url = new URL(serverUrl);
    if (start !== undefined) {
      url.searchParams.set('start_date', isoDate(start));
    }
    if (end !== undefined) {
      url.searchParams.set('end_date', isoDate(end));
    }
    const body = await getJson(this.fetch, url.toString(), {
      timeoutMs: TIMEOUT_MS,
      now: this.now,
    });
    const list = Array.isArray(body) ? body : (body?.service_requests ?? body?.requests);
    if (!Array.isArray(list)) {
      throw new Error(`${url.host} did not answer an Open311 list`);
    }
    this.caps.set(serverUrl, Math.max(this.caps.get(serverUrl) ?? 0, list.length));
    const reports = list
      .map((request) => toReport(request, serverUrl))
      .filter(Boolean)
      .sort((a, b) => b.time - a.time);
    return { reports, size: list.length };
  }

  /**
   * The reports requested between `start` and `end`, page after page from the
   * newest, `maxPages` at most.
   * @returns {Promise<{reports: object[], complete: boolean, oldest: number|null}>}
   *   `complete`: the window is read to its start; else `oldest` is where to go on.
   */
  async range(serverUrl, { start, end, maxPages }) {
    const reports = [];
    let cursor = end;
    for (let index = 0; index < maxPages; index += 1) {
      const { reports: got, size } = await this.page(serverUrl, { start, end: cursor });
      const page = got.filter(
        (report) => report.time >= start && (cursor === undefined || report.time <= cursor),
      );
      reports.push(...page);
      // Empty, or shorter than a full page (a cap of 50 at least is known): the end.
      const cap = this.caps.get(serverUrl) ?? 0;
      if (page.length === 0 || (cap >= 50 && size < cap)) {
        return { reports, complete: true, oldest: null };
      }
      const oldest = page[page.length - 1].time;
      // A server that ignores the dates gives the same page again: stop there.
      if (cursor !== undefined && oldest >= cursor) {
        return { reports, complete: true, oldest: null };
      }
      // The reports of the oldest second are read again on the next page (ids dedupe).
      cursor = oldest;
      if (oldest <= start) {
        return { reports, complete: true, oldest: null };
      }
    }
    return { reports, complete: false, oldest: cursor };
  }
}
