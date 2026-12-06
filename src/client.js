// -----------------------------------------------------------------------------
// SolisCloud Platform API client (API document V2.0).
//
// - Every call is a POST of a JSON body to https://www.soliscloud.com:13333,
//   signed with the API key: Content-MD5 = base64(md5(body)),
//   Authorization = "API <KeyId>:" + base64(HMAC-SHA1(secret,
//   "POST\n<Content-MD5>\n<Content-Type>\n<Date>\n<path>")). The Date header
//   (RFC 1123, GMT) must be within 15 minutes of the server clock.
// - Answers are `{ success, code, msg, data }`, code "0" meaning success.
// - The API allows 2 requests per second per key: calls go out one at a time,
//   MIN_SPACING_MS apart. A 429 is reported as such, never retried in a loop.
// - The secret never leaves this file: it is not logged and not part of any
//   error message.
// -----------------------------------------------------------------------------

import { createHash, createHmac } from 'node:crypto';

export const DEFAULT_BASE_URL = 'https://www.soliscloud.com:13333';
export const CONTENT_TYPE = 'application/json';
export const MIN_SPACING_MS = 600;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

// Answer codes of the API that mean "this key is not allowed" (appendix 1).
const AUTH_CODES = new Set(['R0000', 'I0012', 'B0011']);

/**
 * A failed call. `kind` is a key of PROBLEM_TEXT: auth, rate, clock, network,
 * timeout, server (HTTP error), api (error code of one call), format.
 */
export class SolisCloudError extends Error {
  constructor(kind, message, { status, code } = {}) {
    super(message);
    this.name = 'SolisCloudError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export function contentMd5(body) {
  return createHash('md5').update(body, 'utf8').digest('base64');
}

/** The RFC 1123 date the API expects: "Fri, 26 Jul 2019 06:00:46 GMT". */
export function httpDate(date) {
  return date.toUTCString();
}

export function sign(secret, { md5, date, path, contentType = CONTENT_TYPE }) {
  const text = `POST\n${md5}\n${contentType}\n${date}\n${path}`;
  return createHmac('sha1', secret).update(text, 'utf8').digest('base64');
}

/** The headers of a signed call. */
export function signedHeaders({ keyId, secret, path, body, now }) {
  const md5 = contentMd5(body);
  const date = httpDate(now);
  return {
    'Content-MD5': md5,
    'Content-Type': CONTENT_TYPE,
    Date: date,
    Authorization: `API ${keyId}:${sign(secret, { md5, date, path })}`,
  };
}

export class SolisCloudClient {
  /**
   * @param {object} options
   * @param {string} options.keyId
   * @param {string} options.secret
   * @param {string} [options.baseUrl] test seam (the fake server)
   * @param {number} [options.timeoutMs]
   * @param {number} [options.spacingMs] delay between two calls (2 per second allowed)
   * @param {() => Date} [options.now] clock, for the Date header
   */
  constructor({
    keyId,
    secret,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = 15_000,
    spacingMs = MIN_SPACING_MS,
    now = () => new Date(),
  }) {
    this.keyId = keyId;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.spacingMs = spacingMs;
    this.now = now;
    this.queue = Promise.resolve();
    this.lastCallAt = 0;
    // Not enumerable: never shows up in a JSON.stringify or a util.inspect.
    Object.defineProperty(this, 'secret', { value: secret, enumerable: false });
  }

  /** One signed call, queued behind the others; resolves to `data`. */
  call(path, payload) {
    const run = this.queue.then(() => this.#send(path, payload));
    this.queue = run.catch(() => {});
    return run;
  }

  async #send(path, payload) {
    const wait = this.lastCallAt + this.spacingMs - Date.now();
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    this.lastCallAt = Date.now();
    const body = JSON.stringify(payload);
    const headers = signedHeaders({
      keyId: this.keyId,
      secret: this.secret,
      path,
      body,
      now: this.now(),
    });
    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new SolisCloudError('timeout', `${path}: no answer within ${this.timeoutMs} ms`);
      }
      throw new SolisCloudError('network', `${path}: ${err?.cause?.code ?? err?.message}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new SolisCloudError('timeout', `${path}: answer cut after ${this.timeoutMs} ms`);
      }
      text = '';
    }
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    const status = response.status;
    const code = json && typeof json.code === 'string' ? json.code : undefined;
    if (status === 429) {
      throw new SolisCloudError('rate', `${path}: HTTP 429, too many requests`, { status });
    }
    if (status === 408) {
      throw new SolisCloudError('clock', `${path}: HTTP 408, clock too far from the server`, {
        status,
      });
    }
    if (status === 401 || status === 403 || AUTH_CODES.has(code)) {
      throw new SolisCloudError('auth', `${path}: key refused (HTTP ${status}, ${code ?? '-'})`, {
        status,
        code,
      });
    }
    if (status !== 200) {
      throw new SolisCloudError('server', `${path}: HTTP ${status}`, { status, code });
    }
    if (!json || typeof json !== 'object') {
      throw new SolisCloudError('format', `${path}: the answer is not JSON`, { status });
    }
    if (code !== '0') {
      const msg = typeof json.msg === 'string' ? json.msg.slice(0, 120) : '';
      throw new SolisCloudError('api', `${path}: code ${code ?? '-'} ${msg}`.trim(), {
        status,
        code,
      });
    }
    return json.data;
  }

  /**
   * Every inverter of the account (POST /v1/api/inverterList, 100 per page).
   * @returns {Promise<object[]>} the records
   */
  async inverterList() {
    const records = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await this.call('/v1/api/inverterList', {
        pageNo: page,
        pageSize: PAGE_SIZE,
      });
      const list = data?.page?.records;
      if (!Array.isArray(list)) {
        throw new SolisCloudError('format', '/v1/api/inverterList: no record list');
      }
      records.push(...list);
      const total = Number(data.page.total);
      if (list.length < PAGE_SIZE || (Number.isFinite(total) && records.length >= total)) {
        break;
      }
    }
    return records;
  }

  /**
   * The details of one inverter (POST /v1/api/inverterDetail).
   * @returns {Promise<object>}
   */
  async inverterDetail({ id, sn }) {
    const data = await this.call('/v1/api/inverterDetail', { id: String(id), sn: String(sn) });
    if (!data || typeof data !== 'object') {
      throw new SolisCloudError('format', '/v1/api/inverterDetail: no data');
    }
    return data;
  }
}
