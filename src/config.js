// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// One source at a time:
//   - `dansmarue`: the reports of the DansMaRue app of the City of Paris (open
//     data, published three months late);
//   - `open311`:   any GeoReport v2 (Open311) server, FixMyStreet by default.
// -----------------------------------------------------------------------------

import { DMR_TYPE_KEYS } from './types.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];
export const SOURCES = ['dansmarue', 'open311'];

// Metres around the centre.
export const RADII = ['100', '200', '300', '500', '1000', '2000', '5000'];

// Minutes between two readings: 15 at least (the brief of the series, and
// DansMaRue changes once a day anyway).
export const REFRESH_INTERVALS = ['15', '30', '60', '180'];

export const FIXMYSTREET_URL =
  'https://www.fixmystreet.com/open311/v2/requests.json?jurisdiction_id=fixmystreet';

export const DEFAULT_CONFIG = {
  source: 'dansmarue',
  open311_url: FIXMYSTREET_URL,
  latitude: '',
  longitude: '',
  radius: '500',
  dansmarue_types: [],
  open311_keywords: '',
  refresh_interval: '30',
  language: 'fr',
};

// Keywords followed on an Open311 server, each one a feature: kept few.
export const MAX_KEYWORDS = 8;

/** Lower case, without diacritics: "Éclairage" and "eclairage" are the same word. */
export const fold = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** A stable key of a keyword typed by the user ("Fly-tip" → "fly_tip"). */
export const slug = (text) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);

/** A coordinate typed by the user (decimal comma accepted), null if blank or invalid. */
export function parseCoordinate(value, limit) {
  const text = String(value ?? '')
    .trim()
    .replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) {
    return null;
  }
  const number = Number(text);
  return Math.abs(number) <= limit ? number : null;
}

/**
 * The requests.json URL of an Open311 server, or null. The base of the API
 * ("…/open311/v2") is completed; the query (jurisdiction_id) is kept.
 */
export function parseOpen311Url(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    return null;
  }
  if (!/\/requests\.json$/.test(url.pathname)) {
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/requests.json`;
  }
  url.hash = '';
  return url.toString();
}

/** Keywords of a free text, separated by commas or semicolons, deduplicated. */
export function parseKeywords(text) {
  const keywords = [];
  for (const token of String(text ?? '').split(/[,;\n]+/)) {
    const label = token.replace(/\s+/g, ' ').trim().slice(0, 40);
    const key = slug(label);
    if (key && !keywords.some((keyword) => keyword.key === key)) {
      keywords.push({ key, label, folded: fold(label) });
    }
  }
  return keywords.slice(0, MAX_KEYWORDS);
}

const pick = (value, allowed, fallback) =>
  allowed.includes(String(value)) ? Number(value) : Number(fallback);

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const latitude = parseCoordinate(source.latitude, 90);
  const longitude = parseCoordinate(source.longitude, 180);
  // Both or none: half a centre falls back on the house.
  const center = latitude !== null && longitude !== null ? { latitude, longitude } : null;
  const typed = String(source.latitude ?? '').trim() + String(source.longitude ?? '').trim();
  let types = source.dansmarue_types;
  if (typeof types === 'string') {
    types = types.split(/[\s,;]+/);
  }
  const typedUrl = String(source.open311_url ?? '').trim();
  const open311Url = parseOpen311Url(typedUrl || FIXMYSTREET_URL);
  return {
    source: SOURCES.includes(source.source) ? source.source : DEFAULT_CONFIG.source,
    open311Url,
    invalidUrl: open311Url === null,
    center,
    // Something was typed but is not a pair of coordinates: said in the status.
    invalidCenter: center === null && typed !== '',
    radiusM: pick(source.radius, RADII, DEFAULT_CONFIG.radius),
    // In the order of the manifest, whatever the order of the form.
    types: DMR_TYPE_KEYS.filter((key) => Array.isArray(types) && types.includes(key)),
    keywords: parseKeywords(source.open311_keywords),
    refreshMinutes: pick(
      source.refresh_interval,
      REFRESH_INTERVALS,
      DEFAULT_CONFIG.refresh_interval,
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}

/**
 * What the reports read depend on: a change starts the reading again, without
 * firing the trigger for reports that were simply outside the old zone.
 */
export function zoneSignature(config, center) {
  const round = (value) => Math.round(value * 1e4) / 1e4;
  return JSON.stringify([
    config.source,
    config.source === 'open311' ? config.open311Url : null,
    center ? [round(center.latitude), round(center.longitude)] : null,
    config.radiusM,
    config.source === 'dansmarue' ? config.types : config.keywords.map((k) => k.key),
  ]);
}
