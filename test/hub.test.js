// -----------------------------------------------------------------------------
// The integration end to end: the SDK's fake Gladys, the fake SolisCloud API.
// Discovery, filters, states, the container's own timer, failures (wrong key,
// 429, cloud down) and the scene triggers.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE_AFTER } from '../src/hub.js';
import { FAKE_SECRET } from '../tools/fake-soliscloud.mjs';
import { HYBRID, STRING, createWorld, lastValue } from './helpers/world.js';

const detailCalls = (world) =>
  world.server.requests.filter((r) => r.path === '/v1/api/inverterDetail').length;

test('one device per inverter of the account, named after its plant', async (t) => {
  const world = await createWorld({ config: { language: 'fr' } });
  t.after(() => world.stop());
  const names = world.fake.discoveredDevices.map((d) => d.name);
  assert.deepEqual(names, ['Onduleur Solis Maison', 'Onduleur Solis Garage']);
  assert.equal(world.device(HYBRID).should_poll, false);
  assert.equal(world.device(HYBRID).features.length, 17);
  assert.equal(world.device(STRING).features.length, 5);
  assert.equal(world.fake.connectionStatus.connected, true);
  // Nothing read before the user adds a device.
  await world.hub.refresh();
  assert.equal(detailCalls(world), 0);
});

test('the plants and inverters followed filter the devices', async (t) => {
  for (const [config, expected] of [
    [{ stations: 'garage' }, [STRING]],
    [{ stations: '500002, nowhere' }, [HYBRID]],
    [{ inverters: '1031000000000001' }, [STRING]],
    [{ stations: 'Maison', inverters: '1031000000000001' }, []],
  ]) {
    const world = await createWorld({ config });
    t.after(() => world.stop());
    const ids = world.fake.discoveredDevices.map((d) => d.external_id);
    assert.deepEqual(
      ids,
      expected.map((sn) => world.ids(sn).device),
      JSON.stringify(config),
    );
    if (expected.length === 0) {
      assert.match(world.fake.connectionStatus.message.en, /No inverter found/);
    }
  }
});

test('two inverters on one plant get their serial number in the name', async (t) => {
  const [hybrid] = (await import('../tools/fake-soliscloud.mjs')).sampleDetails();
  const world = await createWorld({
    details: [hybrid, { ...hybrid, id: '100003', sn: '1031000000000003' }],
  });
  t.after(() => world.stop());
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.name),
    ['Solis inverter Maison 1031000000000002', 'Solis inverter Maison 1031000000000003'],
  );
});

test('an added inverter gets every state, then only the changes', async (t) => {
  const world = await createWorld({ created: [HYBRID] });
  t.after(() => world.stop());
  assert.equal(lastValue(world, HYBRID, 'pv_power'), 3210);
  assert.equal(lastValue(world, HYBRID, 'grid_power'), -350);
  assert.equal(lastValue(world, HYBRID, 'battery_charge_power'), 1650);
  assert.equal(lastValue(world, HYBRID, 'battery_discharge_power'), 0);
  assert.equal(lastValue(world, HYBRID, 'production_total'), 15678);
  assert.equal(lastValue(world, HYBRID, 'state'), 'Normal');
  assert.equal(detailCalls(world), 1, 'the string inverter, not added, is not read');

  const sent = world.fake.states.length;
  await world.hub.refresh();
  assert.equal(world.fake.states.length, sent, 'nothing changed, nothing sent');

  world.server.update(HYBRID, { psum: -1.2, eTotal: 15.677 });
  await world.hub.refresh();
  assert.equal(lastValue(world, HYBRID, 'grid_power'), 1200);
  assert.equal(lastValue(world, HYBRID, 'production_total'), 15678, 'a total never goes down');
});

test('adding an inverter publishes every state again and refreshes the widget', async (t) => {
  const world = await createWorld({ created: [HYBRID] });
  t.after(() => world.stop());
  const before = world.fake.states.length;
  await world.fake.deviceCreated(world.device(HYBRID));
  assert.ok(world.fake.states.length - before >= 15, 'every state sent again');
  assert.ok(world.fake.widgetRefreshes.includes('solar'));
});

test('the container reads by its own timer, without onPoll', async (t) => {
  const world = await createWorld({ created: [HYBRID], timers: true, intervalMs: 150 });
  t.after(() => world.stop());
  const before = detailCalls(world);
  await new Promise((resolve) => setTimeout(resolve, 2600));
  assert.ok(detailCalls(world) > before, `${detailCalls(world)} reads`);
});

test('a battery seen only in the detail adds the battery features', async (t) => {
  const [, string] = (await import('../tools/fake-soliscloud.mjs')).sampleDetails();
  const world = await createWorld({ details: [string] });
  t.after(() => world.stop());
  world.server.update(STRING, { batteryCapacitySoc: 64, storageBatteryVoltage: 51.2 });
  await world.fake.deviceCreated(world.device(STRING));
  const keys = world.device(STRING).features.map((f) => f.external_id.split(':').at(-1));
  assert.ok(keys.includes('battery_level'), keys.join());
});

test('a wrong key shows at once, a cloud down after two cycles, both come back', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.server.secret = 'changed';
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.fr, /refuse la clé API/);
  world.server.secret = (await import('../tools/fake-soliscloud.mjs')).FAKE_SECRET;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);

  world.server.forceStatus = 429;
  for (let i = 0; i < OFFLINE_AFTER; i += 1) {
    await world.hub.refresh();
  }
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /does not answer/);
  world.server.forceStatus = null;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('a missing key shows in Gladys, without a call', async (t) => {
  const world = await createWorld({ config: { key_secret: '' } });
  t.after(() => world.stop());
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.de, /Secret/);
  assert.equal(world.server.requests.length, 0);
  assert.deepEqual(world.fake.discoveredDevices, []);
});

test('fault, offline and battery triggers fire on a change, never at start', async (t) => {
  const [hybrid, string] = (await import('../tools/fake-soliscloud.mjs')).sampleDetails();
  const world = await createWorld({
    created: true,
    details: [{ ...hybrid, state: 2 }, string],
  });
  t.after(() => world.stop());
  assert.deepEqual(world.fake.sceneEvents, [], 'already offline at start: nothing');

  world.server.update(HYBRID, { state: 1, batteryCapacitySoc: 32 });
  await world.hub.refresh();
  assert.deepEqual(world.fake.sceneEvents, [], 'back online: nothing');
  world.server.update(HYBRID, { state: 3, batteryCapacitySoc: 18 });
  world.server.update(STRING, { state: 2, stateExceptionFlag: 1 });
  await world.hub.refresh();
  const events = world.fake.sceneEvents.map(
    (e) => `${e.key}:${e.data.threshold ?? e.data.kind ?? ''}`,
  );
  assert.deepEqual(events.sort(), [
    'battery_below:20',
    'battery_below:25',
    'battery_below:30',
    'inverter_fault:',
    'inverter_offline:abnormal',
  ]);
  const fault = world.fake.sceneEvents.find((e) => e.key === 'inverter_fault');
  assert.equal(fault.data.inverter, world.ids(HYBRID).device);
  assert.equal(fault.data.serial, HYBRID);
  assert.equal(fault.data.inverter_name, 'Solis inverter Maison');

  await world.hub.refresh();
  assert.equal(world.fake.sceneEvents.length, 5, 'no repeat');
});

test('an inverter refused on its own does not stop the others nor disconnect', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  // The hybrid, read first, disappears from the account (B0049).
  world.server.details = world.server.details.filter((d) => d.sn !== HYBRID);
  world.server.update(STRING, { inverterTemperature: 31.5 });
  for (let i = 0; i < OFFLINE_AFTER + 1; i += 1) {
    await world.hub.refresh();
  }
  assert.equal(lastValue(world, STRING, 'inverter_temperature'), 31.5);
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('a clock off shows its own message', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.server.now = () => Date.now() + 30 * 60 * 1000;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /clock/);
});

test('a reconfiguration during a cycle leaves a single cycle', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const first = world.hub.refresh();
  await world.fake.configUpdated({ key_id: world.hub.config.key_id, key_secret: FAKE_SECRET });
  await first;
  const second = world.hub.refresh();
  assert.equal(world.hub.inFlight, second);
  await second;
  assert.equal(world.hub.inFlight, null);
});
