// -----------------------------------------------------------------------------
// The SolisCloud account: lists its inverters, publishes one device per
// followed inverter, reads them, publishes their states, fires the scene
// triggers, answers the actions and the widget.
//
// - Discovery: /v1/api/inverterList (100 inverters per call), at start, on a
//   scan, on a configuration change, and at the next cycle while it fails.
// - Reading: one /v1/api/inverterDetail per inverter added in Gladys, at the
//   configured interval (5 minutes minimum: SolisCloud refreshes its data every
//   5 minutes), by the container's own timer (devices published with
//   should_poll: false, see CLAUDE.md). The client spaces the calls (2 per
//   second allowed). A cycle asked while another runs joins it.
// - Only changed states are published, with a heartbeat; an energy index is
//   never published lower than the last one.
// - A failing cloud is written once in the logs, once when it is back. After
//   OFFLINE_AFTER failed cycles, Gladys shows the integration as disconnected;
//   a refused key shows at once.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { SolisCloudClient } from './client.js';
import { configProblem, isFollowed } from './config.js';
import { INDEX_KEYS, buildDevice, deviceIds, featureValues } from './devices.js';
import { capabilities, describeInverter, readDetail } from './reading.js';
import { CONNECTION_TEXT, stateText } from './texts.js';
import { evaluate, initialTriggerState } from './triggers.js';

const logger = createLogger({ name: 'soliscloud' });

export const WIDGET_KEY = 'solar';
export const OFFLINE_AFTER = 2;
const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
const FIRST_CYCLE_MS = 2000;
// Errors of one inverter only: the cycle goes on with the next one.
const PER_INVERTER = new Set(['api', 'format']);

export class SolisCloudHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {boolean} [options.timers] run the reading timer (off in tests)
   * @param {object} [options.client] client options merged in (tests: baseUrl, spacingMs)
   * @param {number} [options.intervalMs] reading period override (tests)
   * @param {() => Date} [options.now] clock
   */
  constructor({ gladys, timers = true, client = {}, intervalMs, now = () => new Date() }) {
    this.gladys = gladys;
    this.timers = timers;
    this.intervalMs = intervalMs;
    this.clientOptions = client;
    this.now = now;
    this.config = null;
    this.client = null;
    this.timer = null;
    this.stopped = false;
    this.#reset();
  }

  #reset() {
    this.inverters = new Map(); // sn -> inverter (describeInverter)
    this.accountCount = 0;
    this.discovered = false;
    this.readings = new Map(); // sn -> reading
    this.readAt = new Map(); // sn -> Date
    this.memories = new Map(); // sn -> trigger memory
    this.indexes = new Map(); // sn -> { key: last index }
    this.failures = 0;
    this.lastProblem = null;
    this.reportedStatus = null;
    this.lastCycleAt = null;
    this.inFlight = null;
    this.discovering = null;
    this.badInverters = new Set(); // serials whose detail fails on their own
  }

  get configured() {
    return this.config !== null && configProblem(this.config) === null;
  }

  get online() {
    return this.failures < OFFLINE_AFTER;
  }

  get periodMs() {
    return this.intervalMs ?? this.config.poll_interval * 60_000;
  }

  ids(sn) {
    return deviceIds(this.gladys, sn);
  }

  /** The followed inverter of a device external_id, or null. */
  inverterOf(externalId) {
    for (const inverter of this.inverters.values()) {
      if (this.ids(inverter.sn).device === externalId) {
        return inverter;
      }
    }
    return null;
  }

  /** The name the user gave the device in Gladys, else the published one. */
  displayName(inverter) {
    const id = this.ids(inverter.sn).device;
    const device = (this.gladys.devices ?? []).find((d) => d.external_id === id);
    return device?.name ?? this.#build(inverter).name;
  }

  isCreated(inverter) {
    const id = this.ids(inverter.sn).device;
    return (this.gladys.devices ?? []).some((device) => device.external_id === id);
  }

  /** The followed inverters added in Gladys, in the list order. */
  createdInverters() {
    return [...this.inverters.values()].filter((inverter) => this.isCreated(inverter));
  }

  async start(config) {
    await this.#apply(config);
    logger.info(
      this.configured
        ? `Started: ${this.inverters.size} inverter(s) followed`
        : 'Started without API key: waiting for the configuration',
    );
  }

  async reconfigure(config) {
    await this.#apply(config);
    logger.info('Configuration updated');
  }

  /** A scan, or Gladys restarted: list the inverters again, publish every state again. */
  async resync() {
    if (!this.configured) {
      return;
    }
    this.reportedStatus = null; // Gladys may have lost it: send it again

    await this.discover();
    for (const inverter of this.inverters.values()) {
      this.gladys.forgetPublishedStates(this.ids(inverter.sn).device);
      await this.#publishStates(inverter);
    }
  }

  async #apply(config) {
    this.#stopTimer();
    this.config = config;
    this.client = null;
    this.#reset();
    const problem = configProblem(config);
    if (problem) {
      await this.gladys.publishDiscoveredDevices([]);
      await this.#setStatus(false, CONNECTION_TEXT[problem], problem);
      return;
    }
    this.client = new SolisCloudClient({
      keyId: config.key_id,
      secret: config.key_secret,
      ...this.clientOptions,
    });
    // The timer first: a failed discovery is tried again at the next cycle.
    // The first cycle soon: after a restart, the added inverters are read at once.
    this.#schedule(FIRST_CYCLE_MS);
    await this.discover();
  }

  async #setStatus(connected, message, key) {
    const status = connected ? 'ok' : key;
    if (this.reportedStatus === status) {
      return;
    }
    this.reportedStatus = status;
    await (
      connected
        ? this.gladys.setConnectionStatus(true)
        : this.gladys.setConnectionStatus(false, message)
    ).catch(() => {});
  }

  #build(inverter) {
    const sameStation = [...this.inverters.values()].filter(
      (other) => other.stationName && other.stationName === inverter.stationName,
    );
    return buildDevice(this.gladys, inverter, {
      language: this.config.language,
      withSerial: sameStation.length > 1,
    });
  }

  async #publishDevices() {
    const devices = [...this.inverters.values()].map((inverter) => this.#build(inverter));
    await this.gladys.publishDiscoveredDevices(devices);
  }

  // --- Discovery ---------------------------------------------------------------

  /**
   * Lists the inverters of the account and publishes the followed ones.
   * @returns {Promise<{ ok: boolean, problem?: string }>}
   */
  discover() {
    // One discovery at a time (the first cycle may start while the one of
    // #apply still runs).
    if (!this.discovering) {
      const run = this.#discover().finally(() => {
        if (this.discovering === run) {
          this.discovering = null;
        }
      });
      this.discovering = run;
    }
    return this.discovering;
  }

  async #discover() {
    const client = this.client;
    let records;
    try {
      records = await client.inverterList();
    } catch (err) {
      if (client !== this.client) {
        return { ok: false, problem: 'format' };
      }
      await this.#failed(err);
      return { ok: false, problem: err.kind ?? 'format' };
    }
    if (client !== this.client || this.stopped) {
      return { ok: false, problem: 'format' };
    }
    const all = records.map(describeInverter).filter(Boolean);
    const followed = all.filter((inverter) => isFollowed(this.config, inverter));
    const previous = this.inverters;
    this.inverters = new Map();
    for (const inverter of followed) {
      const known = previous.get(inverter.sn);
      // A capability seen once (in a detail) stays: no feature comes and goes.
      this.inverters.set(inverter.sn, {
        ...inverter,
        battery: inverter.battery || Boolean(known?.battery),
        grid: inverter.grid || Boolean(known?.grid),
      });
    }
    this.accountCount = all.length;
    this.discovered = true;
    await this.#succeeded();
    if (followed.length === 0) {
      await this.#setStatus(false, CONNECTION_TEXT.none, 'none');
    }
    await this.#publishDevices();
    return { ok: true };
  }

  // --- Reading -----------------------------------------------------------------

  /**
   * One cycle: discovery if it never succeeded, then every inverter added in
   * Gladys. Joins the cycle in progress.
   * @returns {Promise<{ ok: boolean, problem?: string }>}
   */
  refresh() {
    if (!this.configured) {
      return Promise.resolve({ ok: false, problem: 'config' });
    }
    if (!this.inFlight) {
      const run = this.#cycle().finally(() => {
        // A reconfiguration may have started another cycle meanwhile.
        if (this.inFlight === run) {
          this.inFlight = null;
        }
      });
      this.inFlight = run;
    }
    return this.inFlight;
  }

  async #cycle() {
    const client = this.client;
    this.lastCycleAt = this.now();
    if (!this.discovered) {
      const result = await this.discover();
      if (!result.ok) {
        return result;
      }
    }
    let last = { ok: true };
    for (const inverter of this.createdInverters()) {
      if (client !== this.client || this.stopped) {
        return { ok: false, problem: 'format' }; // reconfigured meanwhile
      }
      last = await this.#readInverter(inverter);
      if (!last.ok && !PER_INVERTER.has(last.problem)) {
        return last; // the next ones would fail the same way (key, quota, network, clock)
      }
    }
    return last;
  }

  /** Reads one inverter now (an action, a scene, the onPoll fallback). */
  async readOne(inverter) {
    return this.#readInverter(inverter);
  }

  async #readInverter(inverter) {
    const client = this.client;
    let detail;
    try {
      detail = await client.inverterDetail(inverter);
    } catch (err) {
      const problem = err.kind ?? 'format';
      if (client !== this.client || this.stopped) {
        return { ok: false, problem };
      }
      if (PER_INVERTER.has(problem)) {
        // This inverter only (deleted, no permission, odd answer): the others
        // are still read, and the integration stays connected.
        if (!this.badInverters.has(inverter.sn)) {
          this.badInverters.add(inverter.sn);
          logger.warn(`Inverter ${inverter.sn} not read: ${err.message}`);
        }
      } else {
        await this.#failed(err);
      }
      return { ok: false, problem };
    }
    if (client !== this.client || this.stopped) {
      return { ok: false, problem: 'format' };
    }
    if (this.badInverters.delete(inverter.sn)) {
      logger.info(`Inverter ${inverter.sn} read again`);
    }
    await this.#succeeded();
    const caps = capabilities(detail);
    if ((caps.battery && !inverter.battery) || (caps.grid && !inverter.grid)) {
      // Seen in the detail only: the device gains the features (Gladys offers "Update").
      inverter.battery ||= caps.battery;
      inverter.grid ||= caps.grid;
      logger.info(`Inverter ${inverter.sn}: battery ${inverter.battery}, grid ${inverter.grid}`);
      await this.#publishDevices().catch((err) => logger.warn(`Devices not published: ${err}`));
    }
    const reading = readDetail(detail, inverter);
    logger.debug(`Read ${inverter.sn}: ${JSON.stringify(reading)}`);
    this.readings.set(inverter.sn, reading);
    this.readAt.set(inverter.sn, this.now());
    await this.#publishStates(inverter);
    await this.#fireTriggers(inverter, reading);
    return { ok: true };
  }

  async #succeeded() {
    if (this.failures > 0 || this.lastProblem) {
      logger.info('SolisCloud answers again');
    }
    const wasOffline = !this.online;
    this.failures = 0;
    this.lastProblem = null;
    await this.#setStatus(true);
    if (wasOffline) {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  async #failed(error) {
    const problem = error?.kind ?? 'format';
    this.failures += 1;
    if (problem !== this.lastProblem) {
      logger.warn(`SolisCloud not read: ${error?.message ?? problem}`);
    } else {
      logger.debug(`SolisCloud still not read: ${error?.message ?? problem}`);
    }
    this.lastProblem = problem;
    if (problem === 'auth' || problem === 'clock') {
      await this.#setStatus(false, CONNECTION_TEXT[problem], problem);
    } else if (this.failures >= OFFLINE_AFTER) {
      await this.#setStatus(false, CONNECTION_TEXT.unreachable, 'unreachable');
    }
    if (this.failures === OFFLINE_AFTER) {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  /** The states of the last reading of an inverter. */
  currentValues(inverter) {
    const reading = this.readings.get(inverter.sn);
    if (!reading) {
      return {};
    }
    const language = this.config.language;
    const values = featureValues(inverter, reading, (state) => stateText(language, state));
    const last = this.indexes.get(inverter.sn) ?? {};
    for (const key of INDEX_KEYS) {
      if (values[key] === undefined) {
        continue;
      }
      // A total never goes down: a lower value is a rounding of the cloud (a
      // total in MWh has three decimals) or a glitch, never kept.
      if (values[key] <= 0 || (last[key] !== undefined && values[key] < last[key])) {
        logger.debug(`Index ${key} skipped: ${values[key]} after ${last[key]}`);
        delete values[key];
      } else {
        last[key] = values[key];
      }
    }
    this.indexes.set(inverter.sn, last);
    return values;
  }

  async #publishStates(inverter) {
    if (!this.isCreated(inverter)) {
      return;
    }
    const ids = this.ids(inverter.sn);
    const states = Object.entries(this.currentValues(inverter)).map(([key, value]) =>
      typeof value === 'object'
        ? { device_feature_external_id: ids.feature(key), text: value.text }
        : { device_feature_external_id: ids.feature(key), state: value },
    );
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    } catch (err) {
      logger.warn(`States not published: ${err.message}`);
    }
  }

  async #fireTriggers(inverter, reading) {
    if (!this.memories.has(inverter.sn)) {
      this.memories.set(inverter.sn, initialTriggerState());
    }
    const events = evaluate(this.memories.get(inverter.sn), reading, {
      inverter: this.ids(inverter.sn).device,
      inverter_name: this.displayName(inverter),
      serial: inverter.sn,
    });
    for (const event of events) {
      try {
        await this.gladys.publishSceneEvent(event.key, event.data);
      } catch (err) {
        logger.warn(`Scene event ${event.key} not published: ${err.message}`);
      }
    }
  }

  // --- Gladys events -----------------------------------------------------------

  /** The user added a device: its features exist now, every state is sent again. */
  async onDeviceCreated(device) {
    const inverter = this.inverterOf(device?.external_id);
    if (!this.configured || !inverter) {
      return;
    }
    this.gladys.forgetPublishedStates(device.external_id);
    this.indexes.delete(inverter.sn);
    if (this.readings.has(inverter.sn)) {
      await this.#publishStates(inverter);
    } else {
      await this.#readInverter(inverter);
    }
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  /** onPoll fallback: the devices are published with should_poll false. */
  async poll(device) {
    const inverter = this.inverterOf(device?.external_id);
    if (this.configured && inverter && !this.isFresh(inverter)) {
      await this.#readInverter(inverter);
    }
  }

  /** Read less than half a period ago. */
  isFresh(inverter, ageMs = this.periodMs / 2) {
    const at = this.readAt.get(inverter.sn);
    return Boolean(at) && this.now().getTime() - at.getTime() < ageMs;
  }

  // --- Timer -------------------------------------------------------------------

  #schedule(delayMs) {
    if (!this.timers || this.stopped || !this.configured) {
      return;
    }
    this.#stopTimer();
    this.timer = setTimeout(() => this.#tick(), delayMs);
    this.timer.unref?.();
  }

  async #tick() {
    const client = this.client;
    try {
      // Not twice within half a period (an action may just have read).
      const recent =
        this.lastCycleAt && this.now().getTime() - this.lastCycleAt.getTime() < this.periodMs / 2;
      if (!recent) {
        await this.refresh();
      }
    } catch (err) {
      logger.error('Reading cycle failed', err);
    } finally {
      // Reconfigured meanwhile: the new configuration has its own timer.
      if (this.client === client) {
        this.#schedule(this.periodMs);
      }
    }
  }

  #stopTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async stop() {
    this.stopped = true;
    this.#stopTimer();
    await this.inFlight?.catch(() => {});
  }
}
