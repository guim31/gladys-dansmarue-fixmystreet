// -----------------------------------------------------------------------------
// The monitor against the fake DansMaRue and Open311 servers: states, the
// "new report" trigger, the Open311 history, the centre, failures, and the
// container's own timer (should_poll is false: nothing else refreshes).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRIGGER } from '../src/monitor.js';
import {
  DAY,
  HOUR,
  OPEN311,
  PARIS,
  START,
  WEMBLEY,
  createAll,
  createClock,
  createDansMaRue,
  createOpen311,
  createWorld,
  cycle,
  featureId,
  lastState,
} from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const device = (w) => w.fake.discoveredDevices[0];
const state = (w, key) => lastState(w, featureId(device(w), key));

// --- DansMaRue --------------------------------------------------------------------

test('DansMaRue: the counts and the latest report of the zone, dated by the data', async (t) => {
  const w = await world(t);
  await createAll(w);
  // 100 recorded reports within 500 m, from 28/08 to 03/09/2026.
  assert.equal(state(w, 'reports_7d'), 100);
  assert.equal(state(w, 'reports_30d'), 100);
  assert.equal(state(w, 'data_date'), '03/09/2026');
  assert.match(
    state(w, 'latest_report'),
    /^Graffitis et affiches · 2 Rue Jean du Bellay, 75004 PARIS · 03\/09\/2026 · 4\d0 m$/,
  );
  assert.equal(w.fake.sceneEvents.length, 0, 'the first reading fires nothing');
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('DansMaRue: the followed types filter everything and get their own counter', async (t) => {
  const w = await world(t, { config: { dansmarue_types: ['lighting', 'graffiti'] } });
  await createAll(w);
  const keys = device(w).features.map((f) => f.external_id.split(':').at(-1));
  assert.deepEqual(keys, [
    'reports_7d',
    'reports_30d',
    'latest_report',
    'data_date',
    'type_graffiti',
    'type_lighting',
  ]);
  const graffiti = state(w, 'type_graffiti');
  const lighting = state(w, 'type_lighting');
  assert.ok(graffiti > 0);
  assert.equal(state(w, 'reports_30d'), graffiti + lighting);
  const where = w.dmr.requests.at(-1).searchParams.get('where');
  assert.match(where, /type IN \("Graffitis, tags, affiches et autocollants", "Éclairage/);
});

test('DansMaRue: a cycle without rebuild asks one small request', async (t) => {
  const w = await world(t);
  const before = w.dmr.requests.length;
  await cycle(w);
  assert.equal(w.dmr.requests.length, before + 1);
  assert.equal(w.dmr.requests.at(-1).pathname.endsWith('/dans-ma-rue'), true);
});

test('DansMaRue: a rebuild with new reports fires the trigger for the fresh ones in the zone', async (t) => {
  const w = await world(t);
  await createAll(w);
  const fresh = w.dmr.addReport(0, { date: '2026-09-04' });
  w.dmr.addReport(1, { date: '2026-09-04', lat: 48.87, lon: 2.36 }); // 1.6 km away
  w.dmr.addReport(2, { date: '2026-08-20' }); // listed late, long past
  w.dmr.rebuild();
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 1);
  const [event] = w.fake.sceneEvents;
  assert.equal(event.key, TRIGGER);
  assert.equal(event.data.source, 'dansmarue');
  assert.equal(event.data.type, 'graffiti');
  assert.equal(event.data.date, '04/09/2026');
  assert.equal(typeof event.data.distance_m, 'number');
  assert.equal(event.data.url, '');
  assert.equal(state(w, 'data_date'), '04/09/2026');
  assert.ok(fresh);
  // The same data again: nothing more.
  w.dmr.rebuild();
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 1);
});

test('DansMaRue: a wider radius reads again without firing for the reports it brings', async (t) => {
  const w = await world(t, { config: { radius: '300' } });
  const at300 = w.monitor.view().total7;
  await w.fake.configUpdated({ radius: '1000' });
  assert.ok(w.monitor.view().total7 > at300);
  assert.equal(w.fake.sceneEvents.length, 0);
});

test('DansMaRue down: one status with the reason, the last values kept, back on recovery', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.dmr.down = 503;
  await cycle(w);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /DansMaRue ne répond pas/);
  assert.match(w.fake.connectionStatus.message.de, /DansMaRue antwortet nicht/);
  assert.equal(state(w, 'reports_7d'), 100);
  w.dmr.down = false;
  await cycle(w);
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.equal(w.fake.connectionStatus.message, undefined);
});

test('a 429 pauses the requests for the Retry-After time', async (t) => {
  const w = await world(t);
  w.dmr.down = 429;
  await cycle(w);
  assert.match(w.fake.connectionStatus.message.en, /asks to wait/);
  w.dmr.down = false;
  const before = w.dmr.requests.length;
  await cycle(w, 5); // within the 10 minutes asked
  assert.equal(w.dmr.requests.length, before);
  await cycle(w, 6);
  assert.ok(w.dmr.requests.length > before);
  assert.equal(w.fake.connectionStatus.connected, true);
});

// --- Centre ---------------------------------------------------------------------

test('without coordinates nor located house: no request, the status says why', async (t) => {
  const w = await world(t, { houses: [{ ...PARIS, latitude: null, longitude: null }] });
  assert.equal(w.dmr.requests.length, 0);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /position de votre maison/);
});

test('typed coordinates win over the house; invalid ones fall back on it, said', async (t) => {
  const w = await world(t, { config: { latitude: '48,8530', longitude: '2,3499' } });
  assert.match(w.dmr.requests.at(-1).searchParams.get('where'), /POINT\(2\.3499 48\.853\)/);
  const bad = await world(t, { config: { latitude: 'north', longitude: '2' } });
  assert.match(bad.dmr.requests.at(-1).searchParams.get('where'), /POINT\(2\.3522 48\.8566\)/);
  assert.match(bad.fake.connectionStatus.message.en, /coordinates are not valid/);
});

// --- Open311 ------------------------------------------------------------------------

test('Open311: the reports of the whole server, kept within the radius', async (t) => {
  const w = await world(t, { config: OPEN311 });
  await createAll(w);
  assert.equal(device(w).name, 'Signalements FixMyStreet');
  assert.equal(
    device(w).features.some((f) => f.external_id.endsWith(':data_date')),
    false,
  );
  const kept = w.monitor.data.reports;
  assert.ok(kept.length > 5, `${kept.length} reports kept`);
  assert.ok(kept.every((report) => report.distanceM <= 2000));
  assert.equal(state(w, 'reports_7d'), kept.length);
  assert.match(state(w, 'latest_report'), / k?m$/);
  assert.equal(w.fake.sceneEvents.length, 0, 'the first reading fires nothing');
  assert.equal(w.open311.requests[0].searchParams.get('jurisdiction_id'), 'fixmystreet');
});

test('Open311: a new report near home fires the trigger; far or old ones do not', async (t) => {
  const w = await world(t, { config: OPEN311 });
  await createAll(w);
  const someId = Number(w.monitor.data.reports[0].id);
  const near = w.open311.addReport(someId, {
    time: START + 20 * 60 * 1000,
    lat: WEMBLEY.latitude + 0.002,
    long: WEMBLEY.longitude,
  });
  w.open311.addReport(someId, { time: START + 21 * 60 * 1000, lat: 52.0, long: -1.0 });
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 1);
  const { data } = w.fake.sceneEvents[0];
  assert.equal(data.source, 'open311');
  assert.equal(data.type, 'other');
  assert.equal(data.distance_m, 222);
  assert.equal(data.url, `https://www.fixmystreet.com/report/${near}`);
  // After a long outage, a report requested hours ago is counted, not announced.
  const late = w.open311.addReport(someId, {
    time: START + HOUR,
    lat: WEMBLEY.latitude,
    long: WEMBLEY.longitude,
  });
  w.open311.down = 503;
  await cycle(w, 60 * 4);
  w.open311.down = false;
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 1);
  assert.ok(w.monitor.data.reports.some((r) => r.id === String(late)));
});

test('Open311: keywords filter the reports and get their own counter', async (t) => {
  const w = await world(t, { config: { ...OPEN311, open311_keywords: 'Fly-tip, pothole' } });
  await createAll(w);
  const keys = device(w).features.map((f) => f.external_id.split(':').at(-1));
  assert.deepEqual(keys.slice(3), ['kw_fly_tip', 'kw_pothole']);
  assert.ok(w.monitor.data.reports.every((r) => /fly-tip|pothole/i.test(r.service)));
  assert.equal(state(w, 'reports_30d'), state(w, 'kw_fly_tip') + state(w, 'kw_pothole'));
});

test('Open311: the history is read a few pages a cycle; the counters wait for it', async (t) => {
  const open311 = createOpen311();
  open311.cap = 10;
  const w = await world(t, { config: OPEN311, open311 });
  await createAll(w);
  assert.notEqual(w.monitor.data.backfillCursor, null);
  assert.equal(state(w, 'reports_7d'), undefined, 'no partial count');
  assert.ok(state(w, 'latest_report'));
  for (let i = 0; i < 10 && w.monitor.data.backfillCursor !== null; i += 1) {
    await cycle(w, 5);
  }
  assert.equal(w.monitor.data.backfillCursor, null);
  const full = await world(t, { config: OPEN311 });
  assert.equal(
    w.monitor.data.reports.length,
    full.monitor.data.reports.length,
    'paged history = one-page history',
  );
  assert.equal(state(w, 'reports_7d'), w.monitor.data.reports.length);
  assert.equal(w.fake.sceneEvents.length, 0, 'the history fires nothing');
});

test('Open311: a server that ignores the dates is read once, without looping', async (t) => {
  const open311 = createOpen311();
  open311.ignoreDates = true;
  open311.cap = 50;
  const w = await world(t, { config: OPEN311, open311 });
  assert.equal(w.monitor.data.backfillCursor, null);
  assert.ok(open311.requests.length <= 3);
});

test('Open311: an invalid address is said, nothing is asked', async (t) => {
  const w = await world(t, { config: { ...OPEN311, open311_url: 'ftp://example.org/x' } });
  assert.equal(w.open311.requests.length, 0);
  assert.match(w.fake.connectionStatus.message.fr, /adresse Open311/);
});

test('Open311: reports older than 30 days are dropped', async (t) => {
  const w = await world(t, { config: OPEN311 });
  const count = w.monitor.data.reports.length;
  assert.ok(count > 0);
  w.clock.advance(31 * DAY);
  await w.monitor.runCycle();
  assert.equal(w.monitor.data.reports.length, 0);
});

// --- Lifecycle ------------------------------------------------------------------------

test('the container refreshes on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const clock = createClock();
  const dmr = createDansMaRue();
  const w = await world(t, { timers: true, clock, dmr });
  await createAll(w);
  const before = dmr.requests.length;
  clock.advance(30 * 60 * 1000);
  t.mock.timers.tick(30 * 60 * 1000);
  await w.monitor.running;
  assert.equal(dmr.requests.length, before + 1);
  assert.equal(device(w).should_poll, false);
});

test('a restart keeps what was seen: no trigger for known reports, no rereading', async (t) => {
  const first = await world(t);
  await first.app.stop();
  const dmr = createDansMaRue();
  const again = await world(t, { dataDir: first.dataDir, dmr });
  assert.equal(dmr.requests.length, 1, 'same dataset version: one request');
  dmr.addReport(0, { date: '2026-09-04' });
  dmr.rebuild();
  await createAll(again);
  await cycle(again);
  assert.equal(again.fake.sceneEvents.length, 1);
});

test('onDeviceCreated publishes every state again and nudges the widget', async (t) => {
  const w = await world(t);
  const refreshes = w.fake.widgetRefreshes.length;
  w.clock.advance(11000); // the core takes one nudge every 10 s
  await createAll(w);
  assert.equal(state(w, 'reports_7d'), 100);
  assert.ok(w.fake.widgetRefreshes.length > refreshes);
});

// --- Review findings ----------------------------------------------------------------

test('Open311: a report dated in the future is left out and does not stop the reading', async (t) => {
  const w = await world(t, { config: OPEN311 });
  await createAll(w);
  const id = Number(w.monitor.data.reports[0].id);
  w.open311.addReport(id, {
    time: START + 400 * DAY,
    lat: WEMBLEY.latitude,
    long: WEMBLEY.longitude,
  });
  await cycle(w);
  assert.ok(w.monitor.data.newestTime <= w.clock.now());
  const near = w.open311.addReport(id, {
    time: w.clock.now() - 60000,
    lat: WEMBLEY.latitude,
    long: WEMBLEY.longitude,
  });
  await cycle(w);
  assert.equal(w.monitor.data.reports[0].id, String(near));
  assert.equal(w.fake.sceneEvents.length, 1);
});

test('Open311: a history page that fails keeps the new reports read before it', async (t) => {
  const open311 = createOpen311();
  open311.cap = 10;
  const w = await world(t, { config: OPEN311, open311 });
  await createAll(w);
  const id = Number(w.monitor.data.reports[0].id);
  const near = open311.addReport(id, {
    time: START + 20 * 60000,
    lat: WEMBLEY.latitude,
    long: WEMBLEY.longitude,
  });
  const fetch = open311.fetch;
  open311.fetch = async (input) => {
    const start = Date.parse(new URL(input).searchParams.get('start_date'));
    if (start < START - 2 * DAY) {
      throw new TypeError('fetch failed');
    }
    return fetch(input);
  };
  await cycle(w);
  assert.ok(w.monitor.data.reports.some((r) => r.id === String(near)));
  assert.notEqual(w.monitor.data.backfillCursor, null);
});

test('Open311: the page size is learnt per server', async (t) => {
  const w = await world(t, { config: OPEN311 });
  const other = createOpen311();
  other.cap = 20;
  w.open311.fetch = other.fetch;
  await w.fake.configUpdated({
    ...OPEN311,
    open311_url: 'https://www.fixmystreet.com/open311/v2/requests.json?jurisdiction_id=other',
  });
  assert.notEqual(w.monitor.data.backfillCursor, null, 'a full page of 20 is not the last');
});

test('a reading restored from /data is shown even when the source is down at boot', async (t) => {
  const first = await world(t);
  await first.app.stop();
  const dmr = createDansMaRue();
  dmr.down = 503;
  const again = await world(t, { dataDir: first.dataDir, dmr });
  await createAll(again);
  assert.equal(state(again, 'reports_7d'), 100);
  assert.equal(again.fake.connectionStatus.connected, false);
  const ack = await again.fake.sceneAction('read_reports', {});
  assert.equal(ack.success, false, 'old figures are not given as fresh');
  assert.match(ack.error.fr, /DansMaRue ne répond pas/);
});
