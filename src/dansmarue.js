// -----------------------------------------------------------------------------
// DansMaRue, the reports of the "Dans Ma Rue" app of the City of Paris, read
// from the open data portal (Opendatasoft Explore API v2.1, no key):
// https://opendata.paris.fr/explore/dataset/dans-ma-rue/
//
// The dataset holds the reports of the previous and current years **three
// months late** ("à J - 3 mois"), dated by day only, and is rebuilt every
// morning. Hence:
//   - `version()` reads the time of the last rebuild (`data_processed`), one
//     small request per cycle: nothing else is asked while it does not change;
//   - the windows (7 and 30 days) end at the newest date of the whole dataset
//     (`newestDate()`), not today, which would always count zero.
// The radius and the types are filtered by the server (`within_distance`,
// `type IN`); counts come from `group_by`, never from downloading the reports.
// Licence: ODbL, Ville de Paris.
// -----------------------------------------------------------------------------

import { getJson } from './http.js';
import { DMR_TYPES, typeOfLabel } from './types.js';

export const DATASET_URL =
  'https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/dans-ma-rue';
export const SITE_URL = 'https://www.paris.fr/dansmarue';
// The newest reports of the 7-day window read at most (the API pages by 100).
export const RECENT_LIMIT = 100;

const DAY = 24 * 60 * 60 * 1000;

/** "2026-09-03" minus `days` days. */
export function minusDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
}

/** ODSQL string literal. */
const quote = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The ODSQL condition of a zone and a first date. */
export function whereClause({ center, radiusM, types }, since) {
  const parts = [
    `within_distance(geo_point_2d, geom'POINT(${center.longitude} ${center.latitude})', ${radiusM}m)`,
    `datedecl >= date'${since}'`,
  ];
  if (types.length > 0) {
    const labels = DMR_TYPES.filter((type) => types.includes(type.key)).map((type) => type.label);
    parts.push(`type IN (${labels.map(quote).join(', ')})`);
  }
  return parts.join(' AND ');
}

/** A record of the dataset as a report of the integration (null if unusable). */
export function toReport(record) {
  const id = record?.id_dmr ?? (record?.numero === undefined ? null : String(record.numero));
  const date = typeof record?.datedecl === 'string' ? record.datedecl.slice(0, 10) : null;
  if (!id || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }
  const point = record.geo_point_2d;
  return {
    id: String(id),
    type: typeOfLabel(record.type).key,
    service: record.type ?? null,
    detail: record.soustype ?? null,
    address: record.adresse ?? null,
    date,
    // Noon, so the date stays the same in every time zone of Europe.
    time: Date.parse(`${date}T12:00:00Z`),
    dayOnly: true,
    latitude: Number.isFinite(point?.lat) ? point.lat : null,
    longitude: Number.isFinite(point?.lon) ? point.lon : null,
    url: null,
  };
}

export class DansMaRueClient {
  constructor({ fetch: fetchImpl, now = Date.now } = {}) {
    this.fetch = fetchImpl ?? ((...args) => fetch(...args));
    this.now = now;
  }

  get(path, params = {}) {
    const url = new URL(`${DATASET_URL}${path}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return getJson(this.fetch, url.toString(), { now: this.now });
  }

  /** The time of the last rebuild of the dataset (a string), null if unknown. */
  async version() {
    const body = await this.get('');
    const meta = body?.metas?.default ?? {};
    return meta.data_processed ?? meta.modified ?? null;
  }

  /** The newest date of the dataset ("2026-09-03"). */
  async newestDate() {
    const body = await this.get('/records', { select: 'max(datedecl) as newest', limit: '1' });
    const value = body?.results?.[0]?.newest;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) {
      throw new Error('DansMaRue gave no newest date');
    }
    return value.slice(0, 10);
  }

  /** Reports per type key since a date, in the zone. */
  async countByType(zone, since) {
    const body = await this.get('/records', {
      where: whereClause(zone, since),
      group_by: 'type',
      select: 'type, count(*) as count',
      limit: '100',
    });
    if (!Array.isArray(body?.results)) {
      throw new Error('DansMaRue gave no counts');
    }
    const counts = {};
    for (const row of body.results) {
      const key = typeOfLabel(row.type).key;
      counts[key] = (counts[key] ?? 0) + (Number(row.count) || 0);
    }
    return counts;
  }

  /** The newest reports since a date, in the zone, newest first. */
  async recent(zone, since) {
    const body = await this.get('/records', {
      where: whereClause(zone, since),
      order_by: 'datedecl desc, numero desc',
      select: 'id_dmr, numero, type, soustype, adresse, datedecl, geo_point_2d',
      limit: String(RECENT_LIMIT),
    });
    if (!Array.isArray(body?.results)) {
      throw new Error('DansMaRue gave no reports');
    }
    return body.results.map(toReport).filter(Boolean);
  }
}
