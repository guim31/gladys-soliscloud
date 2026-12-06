// -----------------------------------------------------------------------------
// The Gladys device of an inverter: its features, their names in the four
// languages, and the states of a reading.
//
// The keys, names and types are those of gladys-solarman (Solis inverters read
// locally), so a user moving from one to the other finds the same features.
// The type of a measure decides what the Gladys core does with it (energy
// module, scenes, dashboard):
// - production total: `energy-production-sensor/index`, the production index;
// - grid import total: `energy-sensor/index`, the ONLY measure the energy
//   module counts as consumption (and costs): what the supplier bills;
// - grid export total: `grid-sensor/output-index`; battery totals:
//   `battery-storage/charge-index` / `discharge-index`;
// - energies "of the day" other than production: `energy-sensor/index-today`.
//   The house consumption total has no type that the energy module would not
//   bill a second time: not published.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
  DEVICE_FEATURE_UNITS as U,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'inverter';

const POWER_MAX = 100_000; // W
const INDEX_MAX = 1_000_000_000;
const DAY_MAX = 100_000;

// Feature key -> where its value comes from (`reading`), what it is, and the
// capability it needs (`needs`).
const FEATURES = [
  {
    key: 'pv_power',
    reading: 'pvPower',
    category: C.ENERGY_PRODUCTION_SENSOR,
    type: T.ENERGY_PRODUCTION_SENSOR.POWER,
    unit: U.WATT,
    min: 0,
    max: POWER_MAX,
  },
  {
    key: 'production_today',
    reading: 'productionToday',
    category: C.ENERGY_PRODUCTION_SENSOR,
    type: T.ENERGY_PRODUCTION_SENSOR.DAILY_PRODUCTION,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: DAY_MAX,
  },
  {
    key: 'production_total',
    reading: 'productionTotal',
    category: C.ENERGY_PRODUCTION_SENSOR,
    type: T.ENERGY_PRODUCTION_SENSOR.INDEX,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: INDEX_MAX,
    index: true,
  },
  {
    key: 'grid_power',
    reading: 'gridPower',
    needs: 'grid',
    category: C.GRID_SENSOR,
    type: T.GRID_SENSOR.POWER,
    unit: U.WATT,
    min: -POWER_MAX,
    max: POWER_MAX,
  },
  {
    key: 'grid_import_today',
    reading: 'importToday',
    needs: 'grid',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.INDEX_TODAY,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: DAY_MAX,
  },
  {
    key: 'grid_export_today',
    reading: 'exportToday',
    needs: 'grid',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.INDEX_TODAY,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: DAY_MAX,
  },
  {
    key: 'grid_import_total',
    reading: 'importTotal',
    needs: 'grid',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.INDEX,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: INDEX_MAX,
    index: true,
  },
  {
    key: 'grid_export_total',
    reading: 'exportTotal',
    needs: 'grid',
    category: C.GRID_SENSOR,
    type: T.GRID_SENSOR.OUTPUT_INDEX,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: INDEX_MAX,
    index: true,
  },
  {
    key: 'load_power',
    reading: 'loadPower',
    needs: 'grid',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.POWER,
    unit: U.WATT,
    min: 0,
    max: POWER_MAX,
  },
  {
    key: 'load_today',
    reading: 'loadToday',
    needs: 'grid',
    category: C.ENERGY_SENSOR,
    type: T.ENERGY_SENSOR.INDEX_TODAY,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: DAY_MAX,
  },
  {
    key: 'battery_level',
    reading: 'batteryLevel',
    needs: 'battery',
    category: C.BATTERY_STORAGE,
    type: T.BATTERY_STORAGE.BATTERY_LEVEL,
    unit: U.PERCENT,
    min: 0,
    max: 100,
  },
  {
    key: 'battery_charge_power',
    reading: 'batteryChargePower',
    needs: 'battery',
    category: C.BATTERY_STORAGE,
    type: T.BATTERY_STORAGE.CHARGE_POWER,
    unit: U.WATT,
    min: 0,
    max: POWER_MAX,
  },
  {
    key: 'battery_discharge_power',
    reading: 'batteryDischargePower',
    needs: 'battery',
    category: C.BATTERY_STORAGE,
    type: T.BATTERY_STORAGE.DISCHARGE_POWER,
    unit: U.WATT,
    min: 0,
    max: POWER_MAX,
  },
  {
    key: 'battery_charge_total',
    reading: 'batteryChargeTotal',
    needs: 'battery',
    category: C.BATTERY_STORAGE,
    type: T.BATTERY_STORAGE.CHARGE_INDEX,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: INDEX_MAX,
    index: true,
  },
  {
    key: 'battery_discharge_total',
    reading: 'batteryDischargeTotal',
    needs: 'battery',
    category: C.BATTERY_STORAGE,
    type: T.BATTERY_STORAGE.DISCHARGE_INDEX,
    unit: U.KILOWATT_HOUR,
    min: 0,
    max: INDEX_MAX,
    index: true,
  },
  {
    key: 'inverter_temperature',
    reading: 'inverterTemperature',
    category: C.DEVICE_TEMPERATURE_SENSOR,
    type: T.SENSOR.DECIMAL,
    unit: U.CELSIUS,
    min: -40,
    max: 150,
  },
  { key: 'state', reading: 'state', category: C.TEXT, type: T.TEXT.TEXT, min: 0, max: 0 },
];

export const INDEX_KEYS = FEATURES.filter((feature) => feature.index).map((f) => f.key);

export const NAMES = {
  en: {
    device: 'Solis inverter',
    pv_power: 'Solar production',
    production_today: 'Production today',
    production_total: 'Total production',
    grid_power: 'Grid power',
    grid_import_today: 'Grid import today',
    grid_export_today: 'Grid export today',
    grid_import_total: 'Grid import index',
    grid_export_total: 'Grid export index',
    load_power: 'House consumption',
    load_today: 'House consumption today',
    battery_level: 'Battery level',
    battery_charge_power: 'Battery charge',
    battery_discharge_power: 'Battery discharge',
    battery_charge_total: 'Battery charge index',
    battery_discharge_total: 'Battery discharge index',
    inverter_temperature: 'Inverter temperature',
    state: 'Inverter state',
  },
  fr: {
    device: 'Onduleur Solis',
    pv_power: 'Production solaire',
    production_today: 'Production du jour',
    production_total: 'Production totale',
    grid_power: 'Puissance réseau',
    grid_import_today: 'Soutiré aujourd’hui',
    grid_export_today: 'Injecté aujourd’hui',
    grid_import_total: 'Index soutiré',
    grid_export_total: 'Index injecté',
    load_power: 'Consommation maison',
    load_today: 'Consommation du jour',
    battery_level: 'Niveau de batterie',
    battery_charge_power: 'Charge batterie',
    battery_discharge_power: 'Décharge batterie',
    battery_charge_total: 'Index de charge batterie',
    battery_discharge_total: 'Index de décharge batterie',
    inverter_temperature: 'Température onduleur',
    state: 'État de l’onduleur',
  },
  de: {
    device: 'Solis-Wechselrichter',
    pv_power: 'Solarproduktion',
    production_today: 'Produktion heute',
    production_total: 'Gesamtproduktion',
    grid_power: 'Netzleistung',
    grid_import_today: 'Netzbezug heute',
    grid_export_today: 'Einspeisung heute',
    grid_import_total: 'Zählerstand Netzbezug',
    grid_export_total: 'Zählerstand Einspeisung',
    load_power: 'Hausverbrauch',
    load_today: 'Hausverbrauch heute',
    battery_level: 'Batteriestand',
    battery_charge_power: 'Batterieladung',
    battery_discharge_power: 'Batterieentladung',
    battery_charge_total: 'Zählerstand Batterieladung',
    battery_discharge_total: 'Zählerstand Batterieentladung',
    inverter_temperature: 'Wechselrichtertemperatur',
    state: 'Wechselrichterzustand',
  },
  es: {
    device: 'Inversor Solis',
    pv_power: 'Producción solar',
    production_today: 'Producción de hoy',
    production_total: 'Producción total',
    grid_power: 'Potencia de red',
    grid_import_today: 'Importado hoy',
    grid_export_today: 'Exportado hoy',
    grid_import_total: 'Índice de importación',
    grid_export_total: 'Índice de exportación',
    load_power: 'Consumo de la casa',
    load_today: 'Consumo de hoy',
    battery_level: 'Nivel de batería',
    battery_charge_power: 'Carga de batería',
    battery_discharge_power: 'Descarga de batería',
    battery_charge_total: 'Índice de carga de batería',
    battery_discharge_total: 'Índice de descarga de batería',
    inverter_temperature: 'Temperatura del inversor',
    state: 'Estado del inversor',
  },
};

/** The features of an inverter, as `{ key, reading, ...spec }`. */
export function featureSpecs(inverter) {
  return FEATURES.filter((feature) => !feature.needs || inverter[feature.needs]);
}

export function deviceIds(gladys, sn) {
  return gladys.externalIds(DEVICE_TYPE, String(sn));
}

/**
 * The discovered device of an inverter.
 * @param {object} gladys
 * @param {object} inverter see describeInverter (src/reading.js)
 * @param {object} options
 * @param {string} options.language
 * @param {boolean} [options.withSerial] add the serial number to the name (several inverters on one station)
 */
export function buildDevice(gladys, inverter, { language, withSerial = false }) {
  const names = NAMES[language] ?? NAMES.fr;
  const ids = deviceIds(gladys, inverter.sn);
  const where = inverter.stationName || inverter.sn;
  const suffix = withSerial && inverter.stationName ? ` ${inverter.sn}` : '';
  return {
    name: `${names.device} ${where}${suffix}`.slice(0, 80),
    external_id: ids.device,
    model: inverter.model ? `Solis ${inverter.model}` : 'Solis',
    // Read by the container's own timer, at the configured interval (minutes).
    should_poll: false,
    features: featureSpecs(inverter).map((spec) => ({
      name: names[spec.key],
      external_id: ids.feature(spec.key),
      category: spec.category,
      type: spec.type,
      ...(spec.unit ? { unit: spec.unit } : {}),
      read_only: true,
      has_feedback: false,
      keep_history: spec.key !== 'state',
      min: spec.min,
      max: spec.max,
    })),
  };
}

/**
 * The value of every feature in a reading (missing values left out).
 * @param {object} inverter
 * @param {object} reading see readDetail (src/reading.js)
 * @param {(state: string) => string} stateText the state in the user's language
 */
export function featureValues(inverter, reading, stateText) {
  const values = {};
  const derived = {
    ...reading,
    ...(typeof reading.batteryPower === 'number'
      ? {
          batteryChargePower: Math.max(0, -reading.batteryPower),
          batteryDischargePower: Math.max(0, reading.batteryPower),
        }
      : {}),
  };
  for (const spec of featureSpecs(inverter)) {
    const value = derived[spec.reading];
    if (value === undefined || value === null) {
      continue;
    }
    if (spec.key === 'state') {
      values.state = { text: stateText(value) };
    } else if (spec.key === 'load_power' || spec.key === 'pv_power') {
      values[spec.key] = Math.max(0, value);
    } else {
      values[spec.key] = value;
    }
  }
  return values;
}
