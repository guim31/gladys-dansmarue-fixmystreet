// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake DansMaRue (Opendatasoft
// API) and a fake Open311 server serving the reports recorded in
// test/fixtures (filtered and paged the way the real APIs do), a manual clock,
// a temporary /data, and the integration wired on top through
// registerHandlers. Nothing touches the network.
// -----------------------------------------------------------------------------

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { distanceKm } from '../../src/geo.js';
import { Store } from '../../src/store.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Paris';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

// The reports were recorded on 05/12/2026 around 09:00 UTC.
export const START = Date.parse('2026-12-05T09:00:00Z');
const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// Public places: the Hôtel de Ville of Paris, and Wembley Stadium (London).
export const PARIS = {
  id: 'house-1',
  name: 'Maison',
  selector: 'maison',
  latitude: 48.8566,
  longitude: 2.3522,
};
export const WEMBLEY = { latitude: 51.556, longitude: -0.2796 };

export const OPEN311 = {
  source: 'open311',
  latitude: '51.556',
  longitude: '-0.2796',
  radius: '2000',
};

const json = (body, status = 200, headers = {}) => ({
  status,
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

/** Fake DansMaRue. `api.down`: 'network', a status (503, 429) or false. */
export function createDansMaRue() {
  const recorded = fixture('dansmarue/recent.json').results;
  const api = {
    records: structuredClone(recorded),
    version: '2026-12-04T07:01:26+00:00',
    down: false,
    requests: [],

    newest() {
      return api.records
        .map((record) => record.datedecl)
        .sort()
        .at(-1);
    },

    /**
     * A new report, copied from a recorded one, dated `date` and optionally
     * moved or retyped; the dataset is then rebuilt (new version).
     */
    addReport(fromIndex, { date, lat, lon, type } = {}) {
      const record = structuredClone(recorded[fromIndex]);
      const numero = Math.max(...api.records.map((r) => r.numero)) + 1;
      record.numero = numero;
      record.id_dmr = `T2026X${String(numero).padStart(6, '0')}`;
      record.datedecl = date ?? record.datedecl;
      if (lat !== undefined) {
        record.geo_point_2d = { lat, lon };
      }
      if (type) {
        record.type = type;
      }
      api.records.push(record);
      return record.id_dmr;
    },

    rebuild() {
      api.version = new Date(Date.parse(api.version) + DAY).toISOString();
    },

    /** The records an ODSQL `where` of the integration selects. */
    select(where) {
      const point = /POINT\(([-\d.]+) ([-\d.]+)\)', (\d+)m\)/.exec(where);
      const since = /datedecl >= date'([\d-]+)'/.exec(where);
      const types = /type IN \((.+)\)$/.exec(where);
      const labels = types ? [...types[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]) : null;
      return api.records.filter((record) => {
        const { lat, lon } = record.geo_point_2d;
        const metres = distanceKm(Number(point[2]), Number(point[1]), lat, lon) * 1000;
        return (
          metres <= Number(point[3]) &&
          record.datedecl >= since[1] &&
          (!labels || labels.includes(record.type))
        );
      });
    },

    async fetch(input) {
      const url = new URL(input);
      api.requests.push(url);
      if (api.down === 'network') {
        throw new TypeError('fetch failed');
      }
      if (api.down) {
        return json('Unavailable', api.down, api.down === 429 ? { 'retry-after': '600' } : {});
      }
      const base = '/api/explore/v2.1/catalog/datasets/dans-ma-rue';
      if (url.pathname === base) {
        const meta = fixture('dansmarue/dataset.json');
        meta.metas.default.data_processed = api.version;
        return json(meta);
      }
      if (url.pathname !== `${base}/records`) {
        return json({ error: 'not found' }, 404);
      }
      const params = url.searchParams;
      if (params.get('select') === 'max(datedecl) as newest') {
        return json({
          total_count: api.records.length,
          results: [{ newest: `${api.newest()}T00:00:00+00:00` }],
        });
      }
      const selected = api.select(params.get('where'));
      if (params.get('group_by') === 'type') {
        const counts = {};
        for (const record of selected) {
          counts[record.type] = (counts[record.type] ?? 0) + 1;
        }
        const results = Object.entries(counts).map(([type, count]) => ({ type, count }));
        return json({ total_count: results.length, results });
      }
      const sorted = [...selected].sort(
        (a, b) => b.datedecl.localeCompare(a.datedecl) || b.numero - a.numero,
      );
      return json({
        total_count: sorted.length,
        results: sorted.slice(0, Number(params.get('limit'))),
      });
    },
  };
  return api;
}

/** Fake Open311 server (FixMyStreet's shape). `api.cap`: page size; `api.ignoreDates`. */
export function createOpen311() {
  const recorded = fixture('open311/fixmystreet-requests.json').service_requests;
  const api = {
    requestsList: structuredClone(recorded),
    cap: 1000,
    ignoreDates: false,
    down: false,
    requests: [],

    request(id) {
      return api.requestsList.find((r) => r.service_request_id === id);
    },

    /** A new report copied from a recorded one, requested at `time`, optionally moved. */
    addReport(fromId, { time, lat, long, service } = {}) {
      const request = structuredClone(api.request(fromId));
      request.service_request_id =
        Math.max(...api.requestsList.map((r) => r.service_request_id)) + 1;
      request.requested_datetime = new Date(time).toISOString().replace('.000Z', '+00:00');
      if (lat !== undefined) {
        request.lat = String(lat);
        request.long = String(long);
      }
      if (service) {
        request.service_name = service;
        request.service_code = service;
      }
      api.requestsList.push(request);
      return request.service_request_id;
    },

    async fetch(input) {
      const url = new URL(input);
      api.requests.push(url);
      if (api.down === 'network') {
        throw new TypeError('fetch failed');
      }
      if (api.down) {
        return json('Unavailable', api.down);
      }
      if (url.pathname !== '/open311/v2/requests.json') {
        return json({ error: 'not found' }, 404);
      }
      const start = Date.parse(url.searchParams.get('start_date') ?? '1970-01-01T00:00:00Z');
      const end = Date.parse(url.searchParams.get('end_date') ?? '2999-01-01T00:00:00Z');
      const list = api.requestsList
        .filter((r) => {
          const time = Date.parse(r.requested_datetime);
          return api.ignoreDates || (time >= start && time <= end);
        })
        .sort((a, b) => Date.parse(b.requested_datetime) - Date.parse(a.requested_datetime))
        .slice(0, api.cap);
      return json({ service_requests: list });
    },
  };
  return api;
}

/** Both fakes behind one fetch, routed by host. */
function router(dmr, open311) {
  return (input, init) =>
    new URL(input).hostname === 'opendata.paris.fr'
      ? dmr.fetch(input, init)
      : open311.fetch(input, init);
}

/** A manual clock. */
export function createClock(start = START) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {Array} [options.houses] houses of Gladys
 * @param {boolean} [options.connect]
 * @param {boolean} [options.timers] true: the monitor's own timers run (mock them)
 */
export async function createWorld({
  config = {},
  devices = [],
  houses = [PARIS],
  dmr = createDansMaRue(),
  open311 = createOpen311(),
  connect = true,
  timers = false,
  clock = createClock(),
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-dansmarue-')),
} = {}) {
  const gladys = createFakeGladys({ config, devices, houses });
  const store = new Store(dataDir);
  const app = registerHandlers(gladys, {
    store,
    fetch: router(dmr, open311),
    timers,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
    await app.monitor.running;
  }
  return {
    gladys,
    fake: gladys.fake,
    app,
    monitor: app.monitor,
    dmr,
    open311,
    clock,
    store,
    dataDir,
  };
}

/** Create every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
  return world.fake.discoveredDevices;
}

/** External id of one feature of a device. */
export const featureId = (device, key) =>
  device.features.find((feature) => feature.external_id.endsWith(`:${key}`))?.external_id;

/** The last state published on a feature (number or text). */
export function lastState(world, externalId) {
  const state = world.fake.states.findLast((s) => s.device_feature_external_id === externalId);
  return state === undefined ? undefined : (state.text ?? state.state);
}

/** Run one refresh cycle, `minutes` later. */
export async function cycle(world, minutes = 30) {
  world.clock.advance(minutes * MINUTE);
  await world.monitor.runCycle();
}

/**
 * Capture the integration's log lines at `level` and above (LOG_LEVEL is read
 * at every call). Returns the lines as `{ level, text }`.
 */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => {
    const text = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
    const match = /^\[[^\]]+\] \[(\w+)\]/.exec(text);
    lines.push({ level: match ? match[1].toLowerCase() : 'raw', text });
  };
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}
