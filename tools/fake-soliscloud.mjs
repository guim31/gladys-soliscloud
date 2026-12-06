// -----------------------------------------------------------------------------
// A fake SolisCloud Platform API, faithful to its document (V2.0): a real HTTP
// server (plain HTTP, the real one is HTTPS on port 13333) that checks what
// the real one checks on every call:
// - POST only, `Content-Type: application/json`;
// - `Content-MD5` = base64(md5(body));
// - `Date` within 15 minutes of its clock (HTTP 408 otherwise, as the
//   community clients observe);
// - `Authorization: API <KeyId>:<base64(HMAC-SHA1(secret, POST\nmd5\ntype\ndate\npath))>`
//   (HTTP 403, code R0000 "No authority" otherwise: what the real server answers
//   to a wrong key is not documented);
// - 2 requests per second per key (HTTP 429 beyond).
// Answers `{ success, code, msg, data }` with the records it was given.
//
// Used by the tests (loopback, random port) and by the Docker check, run as a
// program: `node tools/fake-soliscloud.mjs [port]` serves the test fixtures
// with the key FAKE_KEY_ID / FAKE_SECRET.
// -----------------------------------------------------------------------------

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const FAKE_KEY_ID = '1300000000000000001';
export const FAKE_SECRET = 'fake-secret-0123456789abcdef';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** The list record of an inverter, from its detail (the fields the list carries). */
export function listRecord(detail) {
  const keys = [
    'id',
    'sn',
    'stationId',
    'stationName',
    'productModel',
    'model',
    'inverterMeterModel',
    'state',
    'stateExceptionFlag',
    'pac',
    'pacStr',
    'psum',
    'psumStr',
    'batteryCapacitySoc',
    'batteryPower',
    'batteryPowerStr',
    'dataTimestamp',
  ];
  return Object.fromEntries(keys.filter((k) => k in detail).map((k) => [k, detail[k]]));
}

export class FakeSolisCloud {
  /**
   * @param {object} [options]
   * @param {object[]} [options.details] inverter details (`id`, `sn` required)
   * @param {string} [options.keyId]
   * @param {string} [options.secret]
   * @param {() => number} [options.now] clock (ms)
   * @param {boolean} [options.rateLimit] enforce 2 requests per second
   */
  constructor({
    details = [],
    keyId = FAKE_KEY_ID,
    secret = FAKE_SECRET,
    now = () => Date.now(),
    rateLimit = true,
  } = {}) {
    this.details = details.map((detail) => structuredClone(detail));
    this.keyId = keyId;
    this.secret = secret;
    this.now = now;
    this.rateLimit = rateLimit;
    this.requests = []; // { path, body, at }
    this.recent = []; // timestamps of the last second
    this.forceStatus = null; // e.g. 429, 500: every call answers it
    this.silent = false; // accept and never answer
    this.server = createServer((req, res) => this.#handle(req, res));
  }

  /** Replaces fields of the detail of an inverter. */
  update(sn, fields) {
    const detail = this.details.find((d) => d.sn === sn);
    Object.assign(detail, fields);
  }

  async start(port = 0, host = '127.0.0.1') {
    await new Promise((resolve) => this.server.listen(port, host, resolve));
    this.port = this.server.address().port;
    this.url = `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${this.port}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections?.();
    await new Promise((resolve) => this.server.close(resolve));
  }

  #answer(res, status, payload) {
    res.writeHead(status, { 'Content-Type': 'application/json;charset=UTF-8' });
    res.end(JSON.stringify(payload));
  }

  #fail(res, status, code, msg) {
    this.#answer(res, status, { success: false, code, msg, data: null });
  }

  #handle(req, res) {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const path = new URL(req.url, 'http://x').pathname;
      const at = this.now();
      this.requests.push({ path, body, at });
      if (this.silent) {
        return;
      }
      if (this.forceStatus) {
        this.#fail(res, this.forceStatus, String(this.forceStatus), 'forced');
        return;
      }
      if (req.method !== 'POST') {
        this.#fail(res, 405, 'I0000', 'Method not allowed');
        return;
      }
      if (this.rateLimit) {
        this.recent = this.recent.filter((t) => at - t < 1000);
        if (this.recent.length >= 2) {
          this.#fail(res, 429, '429', 'Too Many Requests');
          return;
        }
        this.recent.push(at);
      }
      const md5 = createHash('md5').update(body, 'utf8').digest('base64');
      const type = req.headers['content-type'] ?? '';
      const date = req.headers.date ?? '';
      const time = Date.parse(date);
      if (!Number.isFinite(time) || Math.abs(time - at) > FIFTEEN_MINUTES) {
        this.#fail(res, 408, '408', 'Request Timeout');
        return;
      }
      const match = /^API ([^:]+):(.+)$/.exec(req.headers.authorization ?? '');
      const expected = createHmac('sha1', this.secret)
        .update(`POST\n${md5}\n${type}\n${date}\n${path}`, 'utf8')
        .digest();
      const given = Buffer.from(match?.[2] ?? '', 'base64');
      const signed =
        match &&
        match[1] === this.keyId &&
        req.headers['content-md5'] === md5 &&
        type.startsWith('application/json') &&
        given.length === expected.length &&
        timingSafeEqual(given, expected);
      if (!signed) {
        this.#fail(res, 403, 'R0000', 'No authority');
        return;
      }
      let params;
      try {
        params = JSON.parse(body || '{}');
      } catch {
        this.#fail(res, 400, 'I0000', 'The necessary parameters are empty');
        return;
      }
      this.#route(res, path, params);
    });
  }

  #route(res, path, params) {
    const ok = (data) => this.#answer(res, 200, { success: true, code: '0', msg: 'success', data });
    if (path === '/v1/api/inverterList') {
      const size = Math.min(100, Number(params.pageSize) || 20);
      const page = Math.max(1, Number(params.pageNo) || 1);
      const records = this.details.slice((page - 1) * size, page * size).map(listRecord);
      ok({
        inverterStatusVo: {
          all: this.details.length,
          normal: this.details.filter((d) => d.state === 1).length,
          offline: this.details.filter((d) => d.state === 2).length,
          fault: this.details.filter((d) => d.state === 3).length,
        },
        page: {
          records,
          total: this.details.length,
          size,
          current: page,
          pages: Math.ceil(this.details.length / size),
        },
      });
      return;
    }
    if (path === '/v1/api/inverterDetail') {
      if (!params.id && !params.sn) {
        this.#fail(res, 200, 'I0000', 'The necessary parameters are empty');
        return;
      }
      const detail = this.details.find(
        (d) => (params.sn && d.sn === params.sn) || (params.id && String(d.id) === params.id),
      );
      if (!detail) {
        this.#fail(res, 200, 'B0049', 'The device no exists or has no permissions');
        return;
      }
      ok(detail);
      return;
    }
    this.#fail(res, 404, '404', 'Not Found');
  }
}

/** The fixtures of the tests: a string inverter (real answer) and a hybrid one. */
export function sampleDetails() {
  const read = (name) =>
    JSON.parse(readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8'));
  return [read('inverter-detail-hybrid.json'), read('inverter-detail-string.json')];
}

// Run as a program: serve the fixtures (Docker check).
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 13333);
  const fake = await new FakeSolisCloud({ details: sampleDetails() }).start(port, '0.0.0.0');
  console.log(`Fake SolisCloud listening on port ${fake.port}`);
}
