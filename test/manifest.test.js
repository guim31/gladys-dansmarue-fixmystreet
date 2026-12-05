// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, LANGUAGES, RADII, REFRESH_INTERVALS, SOURCES } from '../src/config.js';
import { SCENE_ACTION } from '../src/actions.js';
import { TRIGGER, WIDGET_KEY } from '../src/monitor.js';
import { DMR_TYPES, DMR_TYPE_KEYS } from '../src/types.js';
import { WIDGETS } from '../src/widgets.js';
import { OPEN311, START, WEMBLEY, createAll, createWorld, cycle } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

// Every list of form fields the manifest can declare (same field grammar).
const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

// The handlers the integration actually registers on the SDK.
const { gladys: registered, app } = await createWorld({ connect: false });
await app.stop();
const handlerKeys = (prefix) =>
  Object.keys(registered.handlers)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));

const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const optionValues = (field) => field.options.map((option) => option.value);
const field = (list, key) => list.find((entry) => entry.key === key);

test('identity: name, image, cover, cloud transport, category, countries', () => {
  assert.equal(manifest.name, 'DansMaRue / FixMyStreet');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-dansmarue-fixmystreet:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-dansmarue-fixmystreet/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['cloud']);
  assert.deepEqual(manifest.categories, ['services']);
  assert.deepEqual(manifest.countries, ['FR', 'GB']);
  assert.match(manifest.gladys_version, /^>=\s*5\.3\.0$/, 'countries needs Gladys 5.3.0');
});

test('the centre defaults to the house: the manifest declares the location', () => {
  assert.equal(manifest.location, true);
});

test('every scene action and widget has its handler, and vice versa; no config action', () => {
  assert.equal(manifest.actions, undefined);
  assert.deepEqual(handlerKeys('action:'), []);
  assert.deepEqual(keysOf(manifest.scene_actions), [SCENE_ACTION]);
  assert.deepEqual(handlerKeys('sceneAction:'), [SCENE_ACTION]);
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  assert.deepEqual(Object.keys(WIDGETS), [WIDGET_KEY]);
  assert.deepEqual(handlerKeys('widget:'), [WIDGET_KEY]);
});

test('the outputs of read_reports are the declared ones', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const { data } = await world.fake.sceneAction(SCENE_ACTION, {});
  const declared = field(manifest.scene_actions, SCENE_ACTION).outputs;
  assert.deepEqual(Object.keys(data.outputs).sort(), keysOf(declared).sort());
  for (const output of declared) {
    assert.equal(typeof data.outputs[output.key], output.type, output.key);
  }
});

async function firedEvents(t, config, add) {
  const world = await createWorld({ config });
  t.after(() => world.app.stop());
  await createAll(world);
  add(world);
  await cycle(world);
  return world.fake.sceneEvents;
}

test('the scene trigger the monitor fires is declared, with its filter and variables', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_triggers), [TRIGGER]);
  const trigger = field(manifest.scene_triggers, TRIGGER);
  assert.deepEqual(optionValues(field(trigger.fields, 'type')), [...DMR_TYPE_KEYS, 'other']);
  const events = [
    ...(await firedEvents(t, {}, (w) => {
      w.dmr.addReport(0, { date: '2026-09-04' });
      w.dmr.rebuild();
    })),
    ...(await firedEvents(t, OPEN311, (w) => {
      const id = Number(w.monitor.data.reports[0].id);
      w.open311.addReport(id, {
        time: START + 600000,
        lat: WEMBLEY.latitude,
        long: WEMBLEY.longitude,
      });
    })),
  ];
  assert.equal(events.length, 2);
  for (const event of events) {
    const keys = [...new Set([...keysOf(trigger.fields), ...keysOf(trigger.variables)])];
    assert.deepEqual(Object.keys(event.data).sort(), keys.sort(), 'data keys');
    for (const variable of trigger.variables) {
      assert.equal(typeof event.data[variable.key], variable.type, variable.key);
    }
    assert.ok(optionValues(field(trigger.fields, 'type')).includes(event.data.type));
  }
});

test('config_schema defaults and options are the ones of the code', () => {
  for (const entry of manifest.config_schema) {
    if (entry.default !== undefined) {
      assert.deepEqual(DEFAULT_CONFIG[entry.key], entry.default, entry.key);
    }
  }
  assert.deepEqual(
    Object.keys(DEFAULT_CONFIG).sort(),
    manifest.config_schema
      .filter((entry) => entry.type !== 'section')
      .map((entry) => entry.key)
      .sort(),
  );
  const schema = manifest.config_schema;
  assert.deepEqual(optionValues(field(schema, 'language')), LANGUAGES);
  assert.deepEqual(optionValues(field(schema, 'source')), SOURCES);
  assert.deepEqual(optionValues(field(schema, 'radius')), RADII);
  assert.deepEqual(optionValues(field(schema, 'refresh_interval')), REFRESH_INTERVALS);
  assert.ok(REFRESH_INTERVALS.every((minutes) => Number(minutes) >= 15));
  assert.deepEqual(optionValues(field(schema, 'dansmarue_types')), DMR_TYPE_KEYS);
  for (const option of field(schema, 'dansmarue_types').options) {
    const type = DMR_TYPES.find((entry) => entry.key === option.value);
    assert.deepEqual(option.label, type.names, option.value);
  }
});

test('section fields are purely presentational', () => {
  for (const section of manifest.config_schema.filter((entry) => entry.type === 'section')) {
    assert.equal(section.required, undefined);
    assert.equal(section.default, undefined);
    for (const link of section.links ?? []) {
      assert.match(link.url, /^https:\/\//);
    }
  }
});

test('no number field (the form has no step): coordinates are parsed strings', () => {
  assert.deepEqual(
    allFields.filter((entry) => entry.type === 'number'),
    [],
  );
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});
