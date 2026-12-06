// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `solar`.
//
// The power flows of one inverter in one card: solar production, house
// consumption, grid exchange (one signed tile, "Grid import" or "Grid
// export"), battery level and power, production of the day, then the inverter
// state and the time of the SolisCloud data.
//
// Settings: the inverter (`source: "devices"`, the first added one when
// empty), and one switch per optional block (house and grid, battery, status).
// Budget (8 components, 2 texts, 1 status): six tiles, a status list, a
// caption. Tiles of a value Gladys stores are bound to the feature once the
// device is added (live); the signed ones (grid, battery power) are written by
// the integration and refreshed by the TTL.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { stateText } from './texts.js';

const TTL_SECONDS = 60;

export const TEXT = {
  notConfigured: {
    en: 'Enter the SolisCloud API key in the integration settings.',
    fr: "Saisissez la clé API SolisCloud dans les réglages de l'intégration.",
    de: 'Gib den SolisCloud-API-Schlüssel in den Einstellungen der Integration ein.',
    es: 'Introduzca la clave API de SolisCloud en los ajustes de la integración.',
  },
  notCreated: {
    en: 'Add an inverter from the Discovery tab of the integration.',
    fr: "Ajoutez un onduleur depuis l'onglet Découverte de l'intégration.",
    de: 'Füge einen Wechselrichter über den Tab „Entdecken“ der Integration hinzu.',
    es: 'Añada un inversor desde la pestaña Descubrir de la integración.',
  },
  offline: {
    en: 'SolisCloud is not answering: last values shown.',
    fr: 'SolisCloud ne répond pas : dernières valeurs affichées.',
    de: 'SolisCloud antwortet nicht: letzte Werte angezeigt.',
    es: 'SolisCloud no responde: se muestran los últimos valores.',
  },
  solar: { en: 'Solar', fr: 'Solaire', de: 'Solar', es: 'Solar' },
  house: { en: 'House', fr: 'Maison', de: 'Haus', es: 'Casa' },
  import: { en: 'Grid import', fr: 'Soutirage', de: 'Netzbezug', es: 'Importación' },
  export: { en: 'Grid export', fr: 'Injection', de: 'Einspeisung', es: 'Exportación' },
  battery: { en: 'Battery', fr: 'Batterie', de: 'Batterie', es: 'Batería' },
  charging: { en: 'Charging', fr: 'Charge', de: 'Ladung', es: 'Carga' },
  discharging: { en: 'Discharging', fr: 'Décharge', de: 'Entladung', es: 'Descarga' },
  today: { en: 'Today', fr: "Aujourd'hui", de: 'Heute', es: 'Hoy' },
  dataTime: {
    en: 'SolisCloud data',
    fr: 'Données SolisCloud',
    de: 'SolisCloud-Daten',
    es: 'Datos de SolisCloud',
  },
};

const t = (text, language) => text[language] ?? text.en;
const STATE_COLOR = {
  online: WIDGET_COLORS.SUCCESS,
  offline: WIDGET_COLORS.NEUTRAL,
  alarm: WIDGET_COLORS.DANGER,
  unknown: WIDGET_COLORS.NEUTRAL,
};

function message(text, language) {
  return {
    ttl_seconds: TTL_SECONDS,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

function clock(date, language, timeZone) {
  return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', timeZone }).format(
    date,
  );
}

const shown = (settings, key) => settings?.[key] !== false;

/**
 * The widget content.
 * @param {object} hub
 * @param {object} request `{ settings, language }`
 */
export function solarWidget(hub, { settings = {}, language = 'en' } = {}) {
  if (!hub.configured) {
    return message(TEXT.notConfigured, language);
  }
  const created = hub.createdInverters();
  const inverter = (settings?.inverter && hub.inverterOf(settings.inverter)) || created[0];
  if (!inverter || !hub.isCreated(inverter)) {
    return message(TEXT.notCreated, language);
  }
  const ids = hub.ids(inverter.sn);
  const reading = hub.readings.get(inverter.sn) ?? {};
  const has = (key) => typeof reading[key] === 'number';
  const live = (key, label, icon, color) => ({
    type: 'value',
    label: t(label, language),
    icon,
    device_feature: ids.feature(key),
    ...(color ? { color } : {}),
  });
  const components = [live('pv_power', TEXT.solar, 'sun', WIDGET_COLORS.SUCCESS)];

  if (inverter.grid && shown(settings, 'show_grid')) {
    components.push(live('load_power', TEXT.house, 'home'));
    if (has('gridPower')) {
      const exporting = reading.gridPower < 0;
      components.push({
        type: 'value',
        label: t(exporting ? TEXT.export : TEXT.import, language),
        icon: exporting ? 'upload' : 'download',
        value: Math.abs(Math.round(reading.gridPower)),
        unit: 'W',
        color: exporting ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
      });
    }
  }
  if (inverter.battery && shown(settings, 'show_battery')) {
    components.push(live('battery_level', TEXT.battery, 'battery'));
    if (has('batteryPower')) {
      const charging = reading.batteryPower < 0;
      components.push({
        type: 'value',
        label: t(charging ? TEXT.charging : TEXT.discharging, language),
        icon: charging ? 'battery-charging' : 'zap',
        value: Math.abs(Math.round(reading.batteryPower)),
        unit: 'W',
      });
    }
  }
  components.push(live('production_today', TEXT.today, 'calendar'));

  if (shown(settings, 'show_status')) {
    const items = [];
    if (reading.state) {
      items.push({
        // The name the user gave the inverter in Gladys.
        label: hub.displayName(inverter).slice(0, 40),
        value: stateText(language, reading.state),
        color: STATE_COLOR[reading.state] ?? WIDGET_COLORS.NEUTRAL,
      });
    }
    if (typeof reading.dataTimestamp === 'number') {
      items.push({
        label: t(TEXT.dataTime, language),
        value: clock(new Date(reading.dataTimestamp), language, process.env.TZ || undefined),
        icon: 'clock',
      });
    }
    if (items.length > 0) {
      components.push({ type: 'status', items });
    }
  }
  if (!hub.online) {
    components.push({ type: 'text', variant: 'caption', text: t(TEXT.offline, language) });
  }
  return { ttl_seconds: TTL_SECONDS, components };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get: (hub, request) => solarWidget(hub, request),
  },
};
