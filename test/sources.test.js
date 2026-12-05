// -----------------------------------------------------------------------------
// The two clients against answers recorded from the real APIs on 05/12/2026
// (test/fixtures): DansMaRue (opendata.paris.fr) and Open311 (FixMyStreet,
// San Francisco 311, which answers the bare array of the specification).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, parseKeywords, parseOpen311Url } from '../src/config.js';
import { DansMaRueClient, minusDays, whereClause } from '../src/dansmarue.js';
import { retryAfterMs } from '../src/http.js';
import { Open311Client, isoDate, toReport } from '../src/open311.js';
import { fixture } from './helpers/world.js';

const answer =
  (body, status = 200) =>
  async (url) => ({
    status,
    url,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  });

test('DansMaRue: version, newest date, counts per type and reports', async () => {
  const seen = [];
  const routes = {
    '': fixture('dansmarue/dataset.json'),
    newest: fixture('dansmarue/newest.json'),
    group: fixture('dansmarue/types-30d.json'),
    recent: fixture('dansmarue/recent.json'),
  };
  const client = new DansMaRueClient({
    fetch: async (input) => {
      const url = new URL(input);
      seen.push(url);
      const params = url.searchParams;
      let body = routes[''];
      if (params.get('select')?.startsWith('max(')) body = routes.newest;
      else if (params.get('group_by')) body = routes.group;
      else if (params.get('order_by')) body = routes.recent;
      return answer(body)(input);
    },
  });
  assert.equal(await client.version(), '2026-12-04T07:01:26+00:00');
  assert.equal(await client.newestDate(), '2026-09-03');
  const zone = { center: { latitude: 48.8566, longitude: 2.3522 }, radiusM: 500, types: [] };
  const counts = await client.countByType(zone, '2026-08-05');
  assert.equal(counts.graffiti, 452);
  assert.equal(counts.abandoned_objects, 312);
  assert.equal(
    Object.values(counts).reduce((a, b) => a + b),
    1197,
  );
  const reports = await client.recent(zone, '2026-08-28');
  assert.equal(reports.length, 100);
  assert.deepEqual(reports[0], {
    id: 'A2026I019085',
    type: 'graffiti',
    service: 'Graffitis, tags, affiches et autocollants',
    detail: "Graffitis et autocollants sur mur, façade sur rue, pont et descente d'eau pluviale",
    address: '2 Rue Jean du Bellay, 75004 PARIS',
    date: '2026-09-03',
    time: Date.parse('2026-09-03T12:00:00Z'),
    dayOnly: true,
    latitude: 48.8528439991168,
    longitude: 2.353155900440803,
    url: null,
  });
  assert.equal(seen.at(-1).searchParams.get('limit'), '100');
});

test('DansMaRue: the ODSQL condition of a zone', () => {
  const zone = {
    center: { latitude: 48.8566, longitude: 2.3522 },
    radiusM: 300,
    types: ['water', 'vehicles'],
  };
  assert.equal(
    whereClause(zone, '2026-08-28'),
    `within_distance(geo_point_2d, geom'POINT(2.3522 48.8566)', 300m) AND datedecl >= date'2026-08-28' AND type IN ("Autos, motos, vélos, trottinettes...", "Eau")`,
  );
  assert.equal(minusDays('2026-09-03', 29), '2026-08-05');
  assert.equal(minusDays('2026-03-01', 1), '2026-02-28');
});

test('DansMaRue: an error answer is an error, never zero reports', async () => {
  const client = new DansMaRueClient({ fetch: answer({ error: 'x' }, 500) });
  await assert.rejects(client.version(), /opendata\.paris\.fr answered HTTP 500/);
  const empty = new DansMaRueClient({ fetch: answer({ results: 'none' }) });
  const zone = { center: { latitude: 48.8, longitude: 2.3 }, radiusM: 100, types: [] };
  await assert.rejects(empty.recent(zone, '2026-01-01'), /no reports/);
});

test('Open311: FixMyStreet and the bare array of the specification', async () => {
  const fms = new Open311Client({ fetch: answer(fixture('open311/fixmystreet-requests.json')) });
  const { reports, size } = await fms.page(
    'https://www.fixmystreet.com/open311/v2/requests.json?jurisdiction_id=fixmystreet',
  );
  assert.equal(size, 198);
  assert.ok(reports.every((report, i) => i === 0 || reports[i - 1].time >= report.time));
  const first = reports[0];
  assert.equal(typeof first.latitude, 'number');
  assert.equal(first.address, null);
  assert.ok(first.detail);
  assert.match(first.url, /^https:\/\/www\.fixmystreet\.com\/report\/\d+$/);

  const sf = new Open311Client({ fetch: answer(fixture('open311/sf311-requests.json')) });
  const page = await sf.page('https://mobile311.sfgov.org/open311/v2/requests.json');
  assert.equal(page.reports.length, 4);
  assert.ok(page.reports[0].address);
  assert.equal(page.reports[0].url, null);
});

test('Open311: unusable requests are left out, the dates are ISO without milliseconds', () => {
  assert.equal(toReport({ service_request_id: 1 }, 'https://x.org/requests.json'), null);
  assert.equal(
    toReport({ requested_datetime: '2026-12-05T08:00:00Z' }, 'https://x.org/r.json'),
    null,
  );
  const report = toReport(
    { service_request_id: 7, requested_datetime: '2026-12-05T08:00:00Z', lat: '', long: 'x' },
    'https://x.org/requests.json',
  );
  assert.equal(report.latitude, null);
  assert.equal(report.longitude, null);
  assert.equal(isoDate(Date.parse('2026-12-05T08:00:00.123Z')), '2026-12-05T08:00:00Z');
});

test('Open311: an answer that is not a list is an error', async () => {
  const client = new Open311Client({ fetch: answer({ error: 'jurisdiction_id required' }) });
  await assert.rejects(client.page('https://x.org/requests.json'), /not answer an Open311 list/);
});

test('configuration: Open311 address, keywords, defaults', () => {
  assert.equal(
    parseOpen311Url('https://city.example/open311/v2/'),
    'https://city.example/open311/v2/requests.json',
  );
  assert.equal(
    parseOpen311Url('https://city.example/georeport/v2/requests.json?jurisdiction_id=a#x'),
    'https://city.example/georeport/v2/requests.json?jurisdiction_id=a',
  );
  assert.equal(parseOpen311Url('ftp://city.example/requests.json'), null);
  assert.equal(parseOpen311Url('https://user:pw@city.example/requests.json'), null);
  assert.equal(parseOpen311Url('not a url'), null);
  assert.deepEqual(
    parseKeywords('Fly-tip ; pothole, FLY TIP,, Éclairage').map((k) => k.key),
    ['fly_tip', 'pothole', 'eclairage'],
  );
  assert.equal(parseKeywords('a,b,c,d,e,f,g,h,i,j').length, 8);
  const config = normalizeConfig({});
  assert.equal(config.source, 'dansmarue');
  assert.equal(config.radiusM, 500);
  assert.equal(config.refreshMinutes, 30);
  assert.equal(config.language, 'fr');
  assert.match(config.open311Url, /fixmystreet\.com.*jurisdiction_id=fixmystreet/);
  assert.deepEqual(normalizeConfig({ dansmarue_types: ['water', 'nope', 'graffiti'] }).types, [
    'graffiti',
    'water',
  ]);
  assert.equal(normalizeConfig({ refresh_interval: '1' }).refreshMinutes, 30);
});

test('Retry-After in seconds or as a date', () => {
  assert.equal(retryAfterMs('120'), 120000);
  assert.equal(
    retryAfterMs('Sat, 05 Dec 2026 09:10:00 GMT', Date.parse('2026-12-05T09:00:00Z')),
    600000,
  );
  assert.equal(retryAfterMs(null), null);
});

test('Open311: a FixMyStreet link only over https (the core drops other links)', () => {
  const request = { service_request_id: 7, requested_datetime: '2026-12-05T08:00:00Z' };
  assert.equal(
    toReport(request, 'https://www.fixmystreet.com/open311/v2/requests.json').url,
    'https://www.fixmystreet.com/report/7',
  );
  assert.equal(toReport(request, 'http://fixmystreet.example/requests.json').url, null);
});
