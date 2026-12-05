// -----------------------------------------------------------------------------
// What the integration writes to `docker logs`: at info, only the lifecycle
// (the start, a source lost and back, a user action), never one line per
// refresh cycle nor per report; a failure that repeats at every cycle is
// logged once, plus one line when it is over. Never the coordinates of the
// centre: the location of the home is the sensitive data here.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN311, captureLogs, createAll, createWorld, cycle } from './helpers/world.js';

const strip = (line) => line.text.replace(/^\[[^\]]+\] /, '');

async function world(t, config = {}, options = {}) {
  const w = await createWorld({ config, ...options });
  t.after(() => w.app.stop());
  return w;
}

test('the start is one info line', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t);
  assert.deepEqual(lines.map(strip), [
    '[INFO] [dansmarue-fixmystreet] Started: DansMaRue reports read every 30 min',
  ]);
});

test('normal refresh cycles write nothing at info, new reports included', async (t) => {
  const w = await world(t);
  await createAll(w);
  const lines = captureLogs(t, 'info');
  w.dmr.addReport(0, { date: '2026-09-04' });
  w.dmr.rebuild();
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.equal(w.fake.sceneEvents.length, 1);
  assert.deepEqual(lines, []);
});

test('a failing source: one warning, one line when it is back', async (t) => {
  const w = await world(t, OPEN311);
  const lines = captureLogs(t, 'info');
  w.open311.down = 503;
  for (let i = 0; i < 3; i += 1) {
    await cycle(w);
  }
  w.open311.down = false;
  await cycle(w);
  assert.deepEqual(lines.map(strip), [
    '[WARN] [dansmarue-fixmystreet] www.fixmystreet.com unreachable: www.fixmystreet.com answered HTTP 503',
    '[INFO] [dansmarue-fixmystreet] www.fixmystreet.com answers again',
  ]);
});

test('LOG_LEVEL=debug shows the cycles, never the coordinates of the centre', async (t) => {
  const lines = captureLogs(t, 'debug');
  const w = await world(t, { latitude: '48.85301', longitude: '2.34987' });
  await cycle(w);
  const open311 = await world(t, OPEN311);
  await cycle(open311);
  w.dmr.down = 'network';
  await cycle(w);
  const all = lines.map((line) => line.text).join('\n');
  assert.match(all, /DansMaRue read: data up to 2026-09-03/);
  assert.match(all, /Open311 read: /);
  assert.doesNotMatch(all, /48[.,]85|2[.,]34|51[.,]55|0[.,]279/);
});
