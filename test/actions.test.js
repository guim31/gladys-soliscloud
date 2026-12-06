// -----------------------------------------------------------------------------
// The "Test the connection" action and the "Read an inverter" scene action:
// a success is returned (green in Gladys), every failure is thrown with the
// four languages (red).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HYBRID, STRING, createWorld } from './helpers/world.js';

function failed(ack, pattern) {
  assert.equal(ack.success, false);
  assert.deepEqual(Object.keys(ack.error).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(ack.error.fr, pattern);
}

test('test_connection: counts the inverters, or says why it failed', async (t) => {
  const world = await createWorld({ config: { stations: 'Garage' } });
  t.after(() => world.stop());
  const ok = await world.fake.action('test_connection', {});
  assert.equal(ok.success, true, JSON.stringify(ok.error));

  world.server.secret = 'changed';
  failed(await world.fake.action('test_connection', {}), /refuse la clé API/);
  world.server.forceStatus = 429;
  failed(await world.fake.action('test_connection', {}), /ralentir/);
});

test('test_connection: asks for the key first', async (t) => {
  const world = await createWorld({ config: { key_id: '' } });
  t.after(() => world.stop());
  failed(await world.fake.action('test_connection', {}), /KeyId/);
});

test('read_status: a sentence and the values of the chosen inverter', async (t) => {
  const world = await createWorld({ created: true, config: { language: 'fr' } });
  t.after(() => world.stop());
  const ack = await world.fake.sceneAction('read_status', { inverter: world.ids(HYBRID).device });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  const outputs = ack.data.outputs;
  assert.match(outputs.summary, /^Onduleur Solis Maison : Solaire 3\u202f210 W/);
  assert.equal(outputs.online, true);
  assert.equal(outputs.production, 3210);
  assert.equal(outputs.grid_power, -350);
  assert.equal(outputs.battery_level, 85);

  const string = await world.fake.sceneAction('read_status', {
    inverter: world.ids(STRING).device,
  });
  assert.equal(string.data.outputs.battery_level, undefined, 'no battery, no value');
});

test('read_status: an unknown inverter or a failing cloud fails', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  failed(
    await world.fake.sceneAction('read_status', { inverter: 'soliscloud:inverter:gone' }),
    /plus suivi/,
  );
  // A reading younger than a minute is used as is: make it old.
  world.hub.readAt.clear();
  world.server.forceStatus = 503;
  failed(await world.fake.sceneAction('read_status', {}), /erreur/);
});
