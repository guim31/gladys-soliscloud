// -----------------------------------------------------------------------------
// From the SolisCloud records to what the integration publishes.
//
// - Every power and energy comes with its unit in a sibling `<field>Str`
//   ("kW", "MWh"...): the API document says values must be read with it. A
//   total of 8.824 "MWh" is 8,824 kWh. Without a unit, the API default is
//   taken (kW for the powers, kWh for the energies).
// - Signs (the same convention as gladys-solarman, so both integrations read
//   alike): `gridPower` > 0 when the house imports from the grid, < 0 when it
//   exports; `batteryPower` > 0 when the battery discharges, < 0 when it
//   charges. SolisCloud says the opposite for both: `psum` > 0 is export, and
//   `batteryPower` > 0 is charging. Some firmwares send `batteryPower`
//   unsigned: the sign of `storageBatteryCurrent` (< 0 when discharging) wins
//   when there is one, as solis-sensor does.
// - What an inverter has (battery, grid meter) is read from its meter model
//   (`inverterMeterModel`, appendix 3 of the API document), and from non-zero
//   values when the model is unknown.
// -----------------------------------------------------------------------------

const POWER_FACTOR = { w: 1, kw: 1000, mw: 1_000_000 };
const ENERGY_FACTOR = { wh: 0.001, kwh: 1, mwh: 1000, gwh: 1_000_000 };

// Appendix 3: 4, 5, 7, 8 energy storage; 1001, 1002 AC couple.
const BATTERY_METER_MODELS = new Set([4, 5, 7, 8, 1001, 1002]);
// Appendix 3: a grid or load side meter.
const GRID_METER_MODELS = new Set([2, 3, 4, 5, 8, 1002]);

export const STATES = { 1: 'online', 2: 'offline', 3: 'alarm' };

function number(value) {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function scaled(record, key, factors, fallbackUnit) {
  const value = number(record[key]);
  if (value === undefined) {
    return undefined;
  }
  const unit = String(record[`${key}Str`] ?? fallbackUnit)
    .trim()
    .toLowerCase();
  return value * (factors[unit] ?? factors[fallbackUnit]);
}

/** A power in W. */
export function power(record, key, fallbackUnit = 'kw') {
  const value = scaled(record, key, POWER_FACTOR, fallbackUnit);
  return value === undefined ? undefined : Math.round(value);
}

/** An energy in kWh. */
export function energy(record, key) {
  const value = scaled(record, key, ENERGY_FACTOR, 'kwh');
  return value === undefined ? undefined : Math.round(value * 1000) / 1000;
}

const first = (...values) => values.find((value) => value !== undefined);
const nonZero = (...values) => values.some((value) => typeof value === 'number' && value !== 0);

/**
 * What an inverter has, from a list or detail record.
 * @returns {{ battery: boolean, grid: boolean }}
 */
export function capabilities(record) {
  const model = number(record.inverterMeterModel);
  const battery =
    BATTERY_METER_MODELS.has(model) ||
    nonZero(
      number(record.batteryCapacitySoc),
      number(record.storageBatteryVoltage),
      number(record.batteryTotalChargeEnergy),
    );
  const grid =
    GRID_METER_MODELS.has(model) ||
    battery ||
    nonZero(
      number(record.psum),
      number(record.gridPurchasedTotalEnergy),
      number(record.gridSellTotalEnergy),
      number(record.familyLoadPower),
    );
  return { battery, grid };
}

/**
 * The inverter as listed by /v1/api/inverterList.
 * @returns {{ id: string, sn: string, stationId: string, stationName: string, name: string, model: string, battery: boolean, grid: boolean }|null}
 */
export function describeInverter(record) {
  const id = record?.id === undefined || record?.id === null ? '' : String(record.id).trim();
  const sn = String(record?.sn ?? '').trim();
  if (!id || !sn) {
    return null;
  }
  return {
    id,
    sn,
    stationId: String(record.stationId ?? '').trim(),
    stationName: String(record.stationName ?? '').trim(),
    name: String(record.name ?? '').trim(),
    model: String(record.productModel ?? record.model ?? '').trim(),
    ...capabilities(record),
  };
}

/** The PV power in W: the total of the strings, else the DC power, else the AC output. */
function pvPower(detail) {
  const total = power(detail, 'powTotal', 'w');
  if (total !== undefined) {
    return total;
  }
  const strings = [];
  for (let n = 1; n <= 32; n += 1) {
    const value = power(detail, `pow${n}`, 'w');
    if (value !== undefined) {
      strings.push(value);
    }
  }
  if (strings.length > 0) {
    return strings.reduce((sum, value) => sum + value, 0);
  }
  return first(power(detail, 'dcPac', 'w'), power(detail, 'pac'));
}

function batteryPower(detail) {
  const value = power(detail, 'batteryPower');
  if (value === undefined) {
    return undefined;
  }
  const current = number(detail.storageBatteryCurrent);
  const charging = current !== undefined && current !== 0 ? current > 0 : value > 0;
  // Ours: > 0 when discharging.
  return charging ? -Math.abs(value) : Math.abs(value);
}

/**
 * The reading of an inverter detail (/v1/api/inverterDetail).
 * Keys are those of gladys-solarman; a key the inverter does not have is absent.
 * @param {object} detail
 * @param {{ battery: boolean, grid: boolean }} caps
 */
export function readDetail(detail, caps) {
  const state = STATES[number(detail.state)] ?? 'unknown';
  const reading = {
    state,
    stateCode: number(detail.state) ?? 0,
    // 0: normal offline (night), 1: abnormal offline.
    abnormalOffline: number(detail.stateExceptionFlag) === 1,
    pvPower: pvPower(detail),
    acPower: power(detail, 'pac'),
    productionToday: energy(detail, 'eToday'),
    productionTotal: energy(detail, 'eTotal'),
    inverterTemperature: number(detail.inverterTemperature),
    dataTimestamp: number(detail.dataTimestamp),
  };
  if (caps.grid) {
    const psum = power(detail, 'psum');
    Object.assign(reading, {
      gridPower: psum === undefined ? undefined : -psum,
      importToday: energy(detail, 'gridPurchasedTodayEnergy'),
      exportToday: energy(detail, 'gridSellTodayEnergy'),
      importTotal: energy(detail, 'gridPurchasedTotalEnergy'),
      exportTotal: energy(detail, 'gridSellTotalEnergy'),
      loadPower: power(detail, 'familyLoadPower'),
      loadToday: energy(detail, 'homeLoadTodayEnergy'),
    });
  }
  if (caps.battery) {
    const soc = number(detail.batteryCapacitySoc);
    Object.assign(reading, {
      batteryLevel: soc === undefined ? undefined : Math.max(0, Math.min(100, Math.round(soc))),
      batteryPower: batteryPower(detail),
      batteryChargeTotal: energy(detail, 'batteryTotalChargeEnergy'),
      batteryDischargeTotal: energy(detail, 'batteryTotalDischargeEnergy'),
    });
  }
  for (const key of Object.keys(reading)) {
    if (reading[key] === undefined) {
      delete reading[key];
    }
  }
  return reading;
}
