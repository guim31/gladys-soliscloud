// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake SolisCloud API (a real
// HTTP server on the loopback interface, tools/fake-soliscloud.mjs), and the
// integration wired on top through registerHandlers. No timer runs unless
// asked: the tests read with `world.hub.refresh()`.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { deviceIds } from '../../src/devices.js';
import {
  FAKE_KEY_ID,
  FAKE_SECRET,
  FakeSolisCloud,
  sampleDetails,
} from '../../tools/fake-soliscloud.mjs';

process.env.LOG_LEVEL ??= 'silent';

export const HYBRID = '1031000000000002';
export const STRING = '1031000000000001';

/**
 * @param {object} [options]
 * @param {object} [options.config] raw config merged over a working one
 * @param {boolean|string[]} [options.created] add every inverter (true) or these serials in Gladys
 * @param {object[]} [options.details] inverter details served by the fake API
 * @param {object} [options.server] FakeSolisCloud options
 */
export async function createWorld({
  config = {},
  created = false,
  details = sampleDetails(),
  server: serverOptions = {},
  timers = false,
  intervalMs,
} = {}) {
  const server = await new FakeSolisCloud({ details, rateLimit: false, ...serverOptions }).start();
  const fullConfig = {
    key_id: FAKE_KEY_ID,
    key_secret: FAKE_SECRET,
    language: 'en',
    ...config,
  };
  const gladys = createFakeGladys({ config: fullConfig });
  const app = registerHandlers(gladys, {
    timers,
    client: { baseUrl: server.url, spacingMs: 0, timeoutMs: 500 },
    intervalMs,
  });
  const world = { gladys, fake: gladys.fake, app, hub: app.hub, server };
  world.ids = (sn) => deviceIds(gladys, sn);
  world.device = (sn) =>
    world.fake.discoveredDevices.find((device) => device.external_id === world.ids(sn).device);
  world.stop = async () => {
    await app.stop();
    await server.stop();
  };
  await gladys.connect();
  await app.ready;
  if (created) {
    const serials = created === true ? world.fake.discoveredDevices.map((d) => d) : created;
    for (const entry of serials) {
      await world.fake.deviceCreated(typeof entry === 'string' ? world.device(entry) : entry);
    }
  }
  return world;
}

/** The last state published for a feature key of an inverter (number, or text). */
export function lastValue(world, sn, key) {
  return world.fake.lastState(world.ids(sn).feature(key));
}
