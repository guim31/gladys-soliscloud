// -----------------------------------------------------------------------------
// The `solar` widget: valid for the core (SDK validator: budget, sizes), in
// every state (not configured, nothing added, live, cloud down), its bound
// features existing on the device, its blocks hidden by the settings.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { LANGUAGES } from '../src/config.js';
import { OFFLINE_AFTER } from '../src/hub.js';
import { HYBRID, STRING, createWorld } from './helpers/world.js';

async function content(world, settings = {}, language = 'en') {
  const ack = await world.fake.widgetGet('solar', { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  return ack.data.content;
}

function check(world, widget, where) {
  assert.deepEqual(validateWidgetContent(widget), [], where);
  const ids = new Set(
    world.fake.discoveredDevices.flatMap((device) => device.features.map((f) => f.external_id)),
  );
  for (const component of widget.components) {
    if (component.device_feature) {
      assert.ok(ids.has(component.device_feature), `${where}: ${component.device_feature}`);
    }
  }
}

test('the widget is valid in every language, before and after adding, and offline', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  for (const language of LANGUAGES) {
    check(world, await content(world, {}, language), `not added (${language})`);
  }
  assert.match((await content(world)).components[0].text, /Discovery tab/);

  await world.fake.deviceCreated(world.device(HYBRID));
  await world.fake.deviceCreated(world.device(STRING));
  for (const language of LANGUAGES) {
    for (const sn of [HYBRID, STRING]) {
      const live = await content(world, { inverter: world.ids(sn).device }, language);
      check(world, live, `${sn} live (${language})`);
    }
  }
  const live = await content(world, { inverter: world.ids(HYBRID).device });
  assert.equal(live.components[0].device_feature, world.ids(HYBRID).feature('pv_power'));
  const labels = live.components.map((c) => `${c.label}:${c.value ?? 'live'}`);
  assert.ok(labels.includes('Grid export:350'), labels.join());
  assert.ok(labels.includes('Charging:1650'), labels.join());
  const status = live.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].label, 'Solis inverter Maison');

  world.server.forceStatus = 500;
  for (let i = 0; i < OFFLINE_AFTER; i += 1) {
    await world.hub.refresh();
  }
  const offline = await content(world);
  check(world, offline, 'offline');
  assert.match(offline.components.at(-1).text, /not answering/);
});

test('the settings hide the optional blocks', async (t) => {
  const world = await createWorld({ created: [HYBRID] });
  t.after(() => world.stop());
  const full = await content(world);
  const bare = await content(world, { show_grid: false, show_battery: false, show_status: false });
  check(world, bare, 'bare');
  assert.equal(full.components.length, 7);
  assert.deepEqual(
    bare.components.map((c) => c.device_feature?.split(':').at(-1)),
    ['pv_power', 'production_today'],
  );
});

test('the widget asks for the configuration first', async (t) => {
  const world = await createWorld({ config: { key_id: '' } });
  t.after(() => world.stop());
  const widget = await content(world, {}, 'de');
  assert.deepEqual(validateWidgetContent(widget), []);
  assert.match(widget.components[0].text, /Gib den SolisCloud/);
});
