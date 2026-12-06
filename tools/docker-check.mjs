// -----------------------------------------------------------------------------
// Check run INSIDE the integration image, in the Gladys sandbox constraints
// (read-only rootfs, no capability, 256 MB), against the fake SolisCloud API
// running in another container (FAKE_URL): the real client and its failures,
// then the whole integration against the SDK's fake Gladys.
// -----------------------------------------------------------------------------

import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { SolisCloudClient } from '../src/client.js';
import { capabilities, readDetail } from '../src/reading.js';
import { FAKE_KEY_ID, FAKE_SECRET } from './fake-soliscloud.mjs';

process.env.LOG_LEVEL ??= 'silent';
const baseUrl = process.env.FAKE_URL;
const step = (text) => console.log(`- ${text}`);

// 1. The client, as is (default spacing: 2 requests per second at most).
const client = new SolisCloudClient({ keyId: FAKE_KEY_ID, secret: FAKE_SECRET, baseUrl });
const records = await client.inverterList();
step(`inverterList: ${records.map((r) => r.sn).join(', ')}`);
const detail = await client.inverterDetail(records[0]);
const reading = readDetail(detail, capabilities(detail));
assert.equal(reading.pvPower, 3210);
assert.equal(reading.gridPower, -350);
step(`inverterDetail: ${JSON.stringify(reading)}`);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failure = async (options, expected) => {
  await pause(600); // one client per case: keep under 2 requests per second
  const c = new SolisCloudClient({ keyId: FAKE_KEY_ID, secret: FAKE_SECRET, baseUrl, ...options });
  await assert.rejects(c.inverterList(), (err) => err.kind === expected);
  step(`${JSON.stringify(Object.keys(options))} -> ${expected}`);
};
await failure({ secret: 'wrong' }, 'auth');
await failure({ now: () => new Date(Date.now() - 30 * 60_000) }, 'clock');
await failure({ baseUrl: 'http://127.0.0.1:9' }, 'network');
// Three calls without spacing: the third one is refused with a 429.
await pause(1100);
const hasty = new SolisCloudClient({
  keyId: FAKE_KEY_ID,
  secret: FAKE_SECRET,
  baseUrl,
  spacingMs: 0,
});
const results = await Promise.allSettled([1, 2, 3].map(() => hasty.inverterDetail(records[0])));
assert.equal(results[2].reason?.kind, 'rate');
step('3 calls in a row -> rate');

// 2. The integration against the SDK's fake Gladys.
await pause(1100);
const gladys = createFakeGladys({
  config: { key_id: FAKE_KEY_ID, key_secret: FAKE_SECRET, language: 'fr' },
});
const app = registerHandlers(gladys, { timers: false, client: { baseUrl } });
await gladys.connect();
await app.ready;
for (const device of gladys.fake.discoveredDevices) {
  await gladys.fake.deviceCreated(device);
}
step(
  `${gladys.fake.discoveredDevices.map((d) => `"${d.name}" (${d.features.length})`).join(', ')}, ${gladys.fake.states.length} states`,
);
const ack = await gladys.fake.sceneAction('read_status', {});
assert.equal(ack.success, true);
step(`read_status: ${ack.data.outputs.summary}`);
const widget = await gladys.fake.widgetGet('solar', { settings: {}, language: 'fr' });
assert.equal(widget.success, true);
const test = await gladys.fake.action('test_connection', {});
assert.equal(test.success, true);
await app.stop();

const { rss, heapUsed } = process.memoryUsage();
step(`memory: rss ${Math.round(rss / 1e6)} MB, heap ${Math.round(heapUsed / 1e6)} MB`);
console.log('Docker check OK');
process.exit(0);
