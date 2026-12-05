// -----------------------------------------------------------------------------
// The Gladys device: one, for the source followed (`dansmarue` or `open311`).
//
// Features (couples checked against the Gladys front, see
// test/gladys-rules.test.js):
//   - reports_7d     counter-sensor/integer: reports of the last 7 days;
//   - reports_30d    counter-sensor/integer: reports of the last 30 days;
//   - latest_report  text/text: the newest report, in words (type, place,
//                    date, distance);
//   - data_date      text/text, DansMaRue only: the newest date of the data
//                    (three months behind);
//   - type_<key>     counter-sensor/integer, 30 days, one per DansMaRue type
//                    followed (src/types.js);
//   - kw_<key>       counter-sensor/integer, 30 days, one per Open311 keyword.
// For DansMaRue the days end at the newest date of the data, not today.
//
// Published with should_poll: false: the refresh runs in the container
// (src/monitor.js). The platform id is the source: changing the radius, the
// types or the server keeps the device and its history.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
} from '@gladysassistant/integration-sdk';
import { typeOfKey } from './types.js';

export const DEVICE_TYPE = 'source';
export const FEATURE_KEYS = {
  WEEK: 'reports_7d',
  MONTH: 'reports_30d',
  LATEST: 'latest_report',
  DATA_DATE: 'data_date',
};
export const typeFeature = (key) => `type_${key}`;
export const keywordFeature = (key) => `kw_${key}`;

// A radius of 5 km around the centre of Paris holds about 90,000 reports a month.
export const MAX_COUNT = 200000;
// A text feature holds a short sentence.
export const MAX_TEXT = 200;

// Feature names, frozen at creation in Gladys (language of the configuration).
export const NAMES = {
  en: {
    dansmarue: 'DansMaRue reports',
    open311: 'Open311 reports',
    fixmystreet: 'FixMyStreet reports',
    reports_7d: 'Reports (7 days)',
    reports_30d: 'Reports (30 days)',
    latest_report: 'Latest report',
    data_date: 'Date of the data',
    per_type: '{name} (30 days)',
  },
  fr: {
    dansmarue: 'Signalements DansMaRue',
    open311: 'Signalements Open311',
    fixmystreet: 'Signalements FixMyStreet',
    reports_7d: 'Signalements (7 jours)',
    reports_30d: 'Signalements (30 jours)',
    latest_report: 'Dernier signalement',
    data_date: 'Date des données',
    per_type: '{name} (30 j)',
  },
  de: {
    dansmarue: 'DansMaRue-Meldungen',
    open311: 'Open311-Meldungen',
    fixmystreet: 'FixMyStreet-Meldungen',
    reports_7d: 'Meldungen (7 Tage)',
    reports_30d: 'Meldungen (30 Tage)',
    latest_report: 'Neueste Meldung',
    data_date: 'Datenstand',
    per_type: '{name} (30 T.)',
  },
  es: {
    dansmarue: 'Avisos DansMaRue',
    open311: 'Avisos Open311',
    fixmystreet: 'Avisos FixMyStreet',
    reports_7d: 'Avisos (7 días)',
    reports_30d: 'Avisos (30 días)',
    latest_report: 'Último aviso',
    data_date: 'Fecha de los datos',
    per_type: '{name} (30 d)',
  },
};

/** The name of the device: FixMyStreet when the Open311 server is one. */
export function sourceKey(config) {
  if (config.source === 'dansmarue') {
    return 'dansmarue';
  }
  return config.open311Url && /fixmystreet/i.test(new URL(config.open311Url).hostname)
    ? 'fixmystreet'
    : 'open311';
}

/** External ids of the device of a source and of its features. */
export function deviceIds(gladys, source) {
  const ids = gladys.externalIds(DEVICE_TYPE, source);
  return {
    device: ids.device,
    feature: (key) => ids.feature(key),
  };
}

const sensor = (name, externalId, category, type, extra) => ({
  name,
  external_id: externalId,
  category,
  type,
  read_only: true,
  has_feedback: false,
  ...extra,
});

const counter = (name, externalId) =>
  sensor(name, externalId, DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR, TYPES.SENSOR.INTEGER, {
    keep_history: true,
    min: 0,
    max: MAX_COUNT,
  });

const text = (name, externalId) =>
  sensor(name, externalId, DEVICE_FEATURE_CATEGORIES.TEXT, TYPES.TEXT.TEXT, {
    keep_history: false,
    min: 0,
    max: 0,
  });

/** The per-type features of a configuration: [{ feature key, name }]. */
export function perTypeFeatures(config, language) {
  const names = NAMES[language] ?? NAMES.fr;
  const named = (name) => names.per_type.replace('{name}', name);
  if (config.source === 'dansmarue') {
    return config.types.map((key) => ({
      key: typeFeature(key),
      group: key,
      name: named(typeOfKey(key).names[language] ?? typeOfKey(key).names.fr),
    }));
  }
  return config.keywords.map((keyword) => ({
    key: keywordFeature(keyword.key),
    group: keyword.key,
    name: named(keyword.label.slice(0, 25)),
  }));
}

/** The discovery payload of the device of a configuration. */
export function buildDevice(gladys, config) {
  const language = config.language;
  const names = NAMES[language] ?? NAMES.fr;
  const ids = deviceIds(gladys, config.source);
  const features = [
    counter(names.reports_7d, ids.feature(FEATURE_KEYS.WEEK)),
    counter(names.reports_30d, ids.feature(FEATURE_KEYS.MONTH)),
    text(names.latest_report, ids.feature(FEATURE_KEYS.LATEST)),
  ];
  if (config.source === 'dansmarue') {
    features.push(text(names.data_date, ids.feature(FEATURE_KEYS.DATA_DATE)));
  }
  const taken = new Set(features.map((feature) => feature.name));
  for (const { key, name } of perTypeFeatures(config, language)) {
    // Two keywords cut to the same 25 characters keep distinct names.
    let unique = name;
    for (let n = 2; taken.has(unique); n += 1) {
      unique = `${name} ${n}`;
    }
    taken.add(unique);
    features.push(counter(unique, ids.feature(key)));
  }
  return {
    name: names[sourceKey(config)],
    external_id: ids.device,
    model: config.source === 'dansmarue' ? 'DansMaRue (Ville de Paris)' : 'Open311 GeoReport v2',
    should_poll: false,
    params: [],
    features,
  };
}
