// -----------------------------------------------------------------------------
// The SolisCloud client against the fake API (tools/fake-soliscloud.mjs), which
// checks the signature, the Content-MD5, the Date and the request rate like
// the real one: a signed call, a wrong key, a 429, a clock off by 20 minutes,
// a timeout, an error code, and the documented signature example.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { SolisCloudClient, SolisCloudError, contentMd5, httpDate, sign } from '../src/client.js';
import {
  FAKE_KEY_ID,
  FAKE_SECRET,
  FakeSolisCloud,
  sampleDetails,
} from '../tools/fake-soliscloud.mjs';

async function withServer(t, options = {}) {
  const server = await new FakeSolisCloud({ details: sampleDetails(), ...options }).start();
  t.after(() => server.stop());
  return server;
}

const client = (server, options = {}) =>
  new SolisCloudClient({
    keyId: FAKE_KEY_ID,
    secret: FAKE_SECRET,
    baseUrl: server.url,
    spacingMs: 0,
    timeoutMs: 500,
    ...options,
  });

test('the Content-MD5 and the date follow the API document', () => {
  // The example of the document, section 2.5.
  assert.equal(contentMd5('{"pageNo":1,"pageSize":10}'), 'kxdxk7rbAsrzSIWgEwhH4w==');
  assert.equal(
    httpDate(new Date(Date.UTC(2019, 6, 26, 6, 0, 46))),
    'Fri, 26 Jul 2019 06:00:46 GMT',
  );
  const signature = sign('secret', {
    md5: 'kxdxk7rbAsrzSIWgEwhH4w==',
    date: 'Fri, 26 Jul 2019 06:00:46 GMT',
    path: '/v1/api/userStationList',
  });
  assert.match(signature, /^[A-Za-z0-9+/]{27}=$/); // base64 of a 20-byte SHA-1
});

test('a signed call lists the inverters and reads a detail', async (t) => {
  const server = await withServer(t, { rateLimit: false });
  const api = client(server);
  const records = await api.inverterList();
  assert.deepEqual(
    records.map((r) => r.sn),
    ['1031000000000002', '1031000000000001'],
  );
  const detail = await api.inverterDetail({ id: '100001', sn: '1031000000000001' });
  assert.equal(detail.eTotalStr, 'MWh');
  assert.deepEqual(JSON.parse(server.requests[0].body), { pageNo: 1, pageSize: 100 });
});

test('the list follows the pages', async (t) => {
  const [hybrid] = sampleDetails();
  const details = Array.from({ length: 150 }, (_, i) => ({
    ...hybrid,
    id: String(200000 + i),
    sn: `SN${i}`,
  }));
  const server = await withServer(t, { details, rateLimit: false });
  const records = await client(server).inverterList();
  assert.equal(records.length, 150);
  assert.equal(server.requests.length, 2);
});

test('a wrong secret or KeyId is an auth error, without the secret in it', async (t) => {
  const server = await withServer(t, { rateLimit: false });
  for (const options of [{ secret: 'wrong-secret' }, { keyId: '1300000000000000999' }]) {
    const api = client(server, options);
    await assert.rejects(api.inverterList(), (err) => {
      assert.ok(err instanceof SolisCloudError);
      assert.equal(err.kind, 'auth');
      assert.equal(err.status, 403);
      assert.equal(err.code, 'R0000');
      assert.ok(!err.message.includes('wrong-secret'));
      return true;
    });
    assert.ok(!inspect(api).includes(options.secret ?? FAKE_SECRET), 'secret hidden');
    assert.ok(!JSON.stringify(api).includes(options.secret ?? FAKE_SECRET), 'secret hidden');
  }
});

test('more than 2 requests per second get a 429, the default spacing avoids it', async (t) => {
  const server = await withServer(t, { rateLimit: true });
  const hasty = client(server, { spacingMs: 0 });
  const results = await Promise.allSettled([
    hasty.inverterDetail({ id: '100001', sn: '1031000000000001' }),
    hasty.inverterDetail({ id: '100001', sn: '1031000000000001' }),
    hasty.inverterDetail({ id: '100001', sn: '1031000000000001' }),
  ]);
  assert.equal(results[2].status, 'rejected');
  assert.equal(results[2].reason.kind, 'rate');

  await new Promise((resolve) => setTimeout(resolve, 1100));
  const polite = client(server, { spacingMs: undefined });
  const started = Date.now();
  for (let i = 0; i < 3; i += 1) {
    await polite.inverterDetail({ id: '100001', sn: '1031000000000001' });
  }
  assert.ok(Date.now() - started >= 1100, 'calls spaced');
});

test('a clock 20 minutes off is refused with 408', async (t) => {
  const server = await withServer(t, { rateLimit: false });
  const api = client(server, { now: () => new Date(Date.now() - 20 * 60 * 1000) });
  await assert.rejects(api.inverterList(), (err) => err.kind === 'clock');
});

test('a silent server is a timeout, a server error and an error code are api errors', async (t) => {
  const server = await withServer(t, { rateLimit: false });
  server.silent = true;
  await assert.rejects(client(server).inverterList(), (err) => err.kind === 'timeout');
  server.silent = false;
  server.forceStatus = 502;
  await assert.rejects(client(server).inverterList(), (err) => err.kind === 'server');
  server.forceStatus = null;
  await assert.rejects(
    client(server).inverterDetail({ id: '9', sn: 'unknown' }),
    (err) => err.kind === 'api' && err.code === 'B0049',
  );
});

test('an unreachable host is a network error', async () => {
  const api = new SolisCloudClient({
    keyId: FAKE_KEY_ID,
    secret: FAKE_SECRET,
    baseUrl: 'http://127.0.0.1:9',
    spacingMs: 0,
    timeoutMs: 500,
  });
  await assert.rejects(api.inverterList(), (err) => err.kind === 'network');
});
