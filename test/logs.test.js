// -----------------------------------------------------------------------------
// What the integration writes at the default level (LOG_LEVEL=info): the life
// cycle only. A normal run (readings, states, scene events) writes nothing; a
// cloud that stops answering is written once, then once when it is back. The
// secret never appears.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAKE_SECRET } from '../tools/fake-soliscloud.mjs';
import { HYBRID, createWorld } from './helpers/world.js';

/** Every line the SDK logger writes from now on, at the default level. */
function captureLogs(t) {
  const lines = [];
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'info';
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    t.mock.method(console, name, (...args) => lines.push(args.join(' ')));
  }
  return lines;
}

test('a normal run writes nothing at the info level', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const lines = captureLogs(t);
  const sent = world.fake.states.length;
  for (const soc of [40, 28, 19, 35]) {
    world.server.update(HYBRID, { batteryCapacitySoc: soc, psum: soc / 100 });
    await world.hub.refresh();
  }
  assert.ok(world.fake.states.length > sent, 'states were published');
  assert.ok(world.fake.sceneEvents.length > 0, 'scene events were sent');
  assert.deepEqual(lines, []);
});

test('a cloud down for an hour is written once, and once when back', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const lines = captureLogs(t);
  world.server.forceStatus = 502;
  for (let i = 0; i < 12; i += 1) {
    await world.hub.refresh();
  }
  world.server.forceStatus = null;
  await world.hub.refresh();
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], /SolisCloud not read: .*HTTP 502/);
  assert.match(lines[1], /answers again/);
});

test('a refused key is written once, without the secret', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const lines = captureLogs(t);
  world.server.secret = 'changed';
  for (let i = 0; i < 3; i += 1) {
    await world.hub.refresh();
  }
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /key refused/);
  assert.ok(lines.every((line) => !line.includes(FAKE_SECRET)));
});
