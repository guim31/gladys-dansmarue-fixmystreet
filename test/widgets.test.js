// -----------------------------------------------------------------------------
// The `reports` widget and the `read_reports` scene action, through the fake
// Gladys: content valid for the core, its budget, its settings, and the
// colour of the action messages (thrown = red, returned = green).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { SCENE_ACTION } from '../src/actions.js';
import { WIDGET_KEY } from '../src/monitor.js';
import { OPEN311, PARIS, createOpen311, createWorld } from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const content = async (w, options = {}) => {
  const ack = await w.fake.widgetGet(WIDGET_KEY, options);
  assert.equal(ack.success, true, ack.error);
  return ack.data.content;
};

test('DansMaRue widget: heading, 8 reports, the date of the data and the site', async (t) => {
  const w = await world(t);
  const { components } = await content(w, { language: 'fr' });
  assert.deepEqual(validateWidgetContent({ components }), []);
  assert.deepEqual(
    components.map((c) => c.type),
    ['text', 'card-list', 'text', 'button'],
  );
  assert.equal(components[0].text, '100 signalements en 7 jours · 500 m');
  assert.equal(components[1].items.length, 8);
  assert.equal(components[1].items[0].title, 'Graffitis et affiches');
  assert.match(
    components[1].items[0].subtitle,
    /^03\/09\/2026 · \d+ m · 2 Rue Jean du Bellay, 75004 PARIS$/,
  );
  assert.match(components[1].items[0].description, /^Graffitis et autocollants sur mur/);
  assert.equal(components[2].text, 'Source : DansMaRue · Données au 03/09/2026');
  assert.equal(components[3].link.url, 'https://www.paris.fr/dansmarue');
  const en = await content(w, { language: 'en' });
  assert.equal(en.components[2].text, 'Source: DansMaRue · Data up to 03/09/2026');
});

test('the source can be hidden', async (t) => {
  const w = await world(t);
  const { components } = await content(w, { settings: { show_source: false } });
  assert.deepEqual(
    components.map((c) => c.type),
    ['text', 'card-list'],
  );
});

test('Open311 widget: FixMyStreet links, and a waiting heading while the history is read', async (t) => {
  const w = await world(t, { config: OPEN311 });
  const { components } = await content(w, { language: 'de' });
  assert.deepEqual(validateWidgetContent({ components }), []);
  assert.match(components[0].text, /^\d+ Meldungen in 7 Tagen · 2 km$/);
  assert.match(
    components[1].items[0].links[0].url,
    /^https:\/\/www\.fixmystreet\.com\/report\/\d+$/,
  );
  assert.equal(components[3].link.url, 'https://www.fixmystreet.com');
  const open311 = createOpen311();
  open311.cap = 10;
  const partial = await world(t, { config: OPEN311, open311 });
  const waiting = await content(partial, { language: 'en' });
  assert.equal(waiting.components[0].text, 'Reading the last 30 days…');
});

test('read_reports: one sentence and the counts (green)', async (t) => {
  const w = await world(t);
  const ack = await w.fake.sceneAction(SCENE_ACTION, {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.count_7d, 100);
  assert.match(
    ack.data.outputs.text,
    /^100 signalements en 7 jours et 100 en 30 jours dans un rayon de 500 m\. Le dernier : Graffitis et affiches · 2 Rue Jean du Bellay/,
  );
});

test('read_reports fails in red, in every language, when nothing can be read', async (t) => {
  const noHouse = await world(t, { houses: [{ ...PARIS, latitude: null, longitude: null }] });
  const ack = await noHouse.fake.sceneAction(SCENE_ACTION, {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /position de votre maison/);
  assert.match(ack.error.es, /ubicación de su casa/);

  const down = await world(t, { connect: false });
  down.dmr.down = 503;
  await down.gladys.connect();
  await down.app.ready;
  await down.monitor.running;
  const failed = await down.fake.sceneAction(SCENE_ACTION, {});
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /DansMaRue ne répond pas/);

  const open311 = createOpen311();
  open311.cap = 10;
  const partial = await world(t, { config: OPEN311, open311 });
  const history = await partial.fake.sceneAction(SCENE_ACTION, {});
  assert.equal(history.success, false);
  assert.match(history.error.en, /still being read/);
});
