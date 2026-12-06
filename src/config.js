// -----------------------------------------------------------------------------
// Integration configuration: defaults (mirroring the manifest `config_schema`)
// and normalization, so the rest of the code never deals with strings or
// `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const DEFAULT_CONFIG = {
  key_id: '',
  key_secret: '',
  stations: '',
  inverters: '',
  poll_interval: 5,
  language: 'fr',
};

// Minutes. SolisCloud refreshes its data every 5 minutes: reading faster only
// reads the same values again.
export const MIN_POLL_INTERVAL = 5;
export const MAX_POLL_INTERVAL = 60;

function integer(value, fallback, min, max) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const number = Number(String(value).trim());
  if (!Number.isInteger(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

/** "Home, 1298491919448631809 ; Barn" -> ['home', '1298491919448631809', 'barn'] */
export function parseList(value) {
  return String(value ?? '')
    .split(/[,;\n]/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function normalizeConfig(raw = {}) {
  const config = raw ?? {};
  return {
    key_id: String(config.key_id ?? '').trim(),
    key_secret: String(config.key_secret ?? '').trim(),
    stations: parseList(config.stations),
    inverters: parseList(config.inverters),
    poll_interval: integer(
      config.poll_interval,
      DEFAULT_CONFIG.poll_interval,
      MIN_POLL_INTERVAL,
      MAX_POLL_INTERVAL,
    ),
    language: LANGUAGES.includes(config.language) ? config.language : DEFAULT_CONFIG.language,
  };
}

/** What is missing to call the API, or null. */
export function configProblem(config) {
  if (!config.key_id) {
    return 'key_id';
  }
  if (!config.key_secret) {
    return 'key_secret';
  }
  return null;
}

/** Whether an inverter of the list is followed, per the configuration filters. */
export function isFollowed(config, inverter) {
  const stationOk =
    config.stations.length === 0 ||
    config.stations.includes(inverter.stationId.toLowerCase()) ||
    config.stations.includes(inverter.stationName.toLowerCase());
  const inverterOk =
    config.inverters.length === 0 || config.inverters.includes(inverter.sn.toLowerCase());
  return stationOk && inverterOk;
}
