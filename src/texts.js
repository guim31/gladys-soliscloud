// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widget (src/widgets.js):
// inverter states, connection status, action messages and the sentence of the
// "Read an inverter" scene action. Four languages, those of the Gladys
// interface; German says "du", Spanish "usted". test/i18n.test.js checks every
// table.
// -----------------------------------------------------------------------------

/** A failed action: Gladys shows the multi-language message in red. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const STATE_TEXT = {
  en: { online: 'Normal', offline: 'Offline', alarm: 'Alarm', unknown: 'Unknown' },
  fr: { online: 'Normal', offline: 'Hors ligne', alarm: 'Alarme', unknown: 'Inconnu' },
  de: { online: 'Normal', offline: 'Offline', alarm: 'Alarm', unknown: 'Unbekannt' },
  es: { online: 'Normal', offline: 'Desconectado', alarm: 'Alarma', unknown: 'Desconocido' },
};

export const stateText = (language, state) =>
  (STATE_TEXT[language] ?? STATE_TEXT.en)[state] ?? STATE_TEXT.en[state] ?? String(state);

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Shown by Gladys under the integration name when it is not connected.
export const CONNECTION_TEXT = {
  key_id: {
    en: 'Enter the KeyId of your SolisCloud API key in the configuration.',
    fr: 'Saisissez le KeyId de votre clé API SolisCloud dans la configuration.',
    de: 'Gib in der Konfiguration die KeyId deines SolisCloud-API-Schlüssels ein.',
    es: 'Introduzca el KeyId de su clave API de SolisCloud en la configuración.',
  },
  key_secret: {
    en: 'Enter the secret of your SolisCloud API key in the configuration.',
    fr: 'Saisissez le secret de votre clé API SolisCloud dans la configuration.',
    de: 'Gib in der Konfiguration das Secret deines SolisCloud-API-Schlüssels ein.',
    es: 'Introduzca el secreto de su clave API de SolisCloud en la configuración.',
  },
  auth: {
    en: 'SolisCloud refuses the API key: check the KeyId and the secret.',
    fr: 'SolisCloud refuse la clé API : vérifiez le KeyId et le secret.',
    de: 'SolisCloud lehnt den API-Schlüssel ab: Prüfe KeyId und Secret.',
    es: 'SolisCloud rechaza la clave API: compruebe el KeyId y el secreto.',
  },
  clock: {
    en: 'SolisCloud refuses the requests: the clock of the Gladys machine is more than 15 minutes off.',
    fr: "SolisCloud refuse les requêtes : l'horloge de la machine Gladys a plus de 15 minutes d'écart.",
    de: 'SolisCloud lehnt die Anfragen ab: Die Uhr des Gladys-Rechners geht mehr als 15 Minuten falsch.',
    es: 'SolisCloud rechaza las peticiones: el reloj de la máquina de Gladys tiene más de 15 minutos de desfase.',
  },
  none: {
    en: 'No inverter found on this SolisCloud account (or none matching the filters).',
    fr: 'Aucun onduleur trouvé sur ce compte SolisCloud (ou aucun ne correspond aux filtres).',
    de: 'Kein Wechselrichter in diesem SolisCloud-Konto gefunden (oder keiner passt zu den Filtern).',
    es: 'No se ha encontrado ningún inversor en esta cuenta SolisCloud (o ninguno coincide con los filtros).',
  },
  unreachable: {
    en: 'SolisCloud does not answer: the values will come back on their own.',
    fr: 'SolisCloud ne répond pas : les valeurs reviendront d’elles-mêmes.',
    de: 'SolisCloud antwortet nicht: Die Werte kommen von selbst zurück.',
    es: 'SolisCloud no responde: los valores volverán por sí solos.',
  },
};

// The reasons a call fails, for the action messages.
export const PROBLEM_TEXT = {
  en: {
    auth: 'SolisCloud refuses the API key (KeyId or secret wrong, or API access not enabled)',
    rate: 'SolisCloud asks to slow down (too many requests), try again in a minute',
    clock: 'the clock of the Gladys machine is more than 15 minutes off',
    network: 'cannot reach SolisCloud (internet connection?)',
    timeout: 'SolisCloud does not answer',
    server: 'SolisCloud is unavailable (server error)',
    api: 'SolisCloud answers with an error',
    format: 'unexpected answer from SolisCloud',
  },
  fr: {
    auth: 'SolisCloud refuse la clé API (KeyId ou secret faux, ou accès API non activé)',
    rate: 'SolisCloud demande de ralentir (trop de requêtes), réessayez dans une minute',
    clock: "l'horloge de la machine Gladys a plus de 15 minutes d'écart",
    network: 'SolisCloud injoignable (connexion internet ?)',
    timeout: 'SolisCloud ne répond pas',
    server: 'SolisCloud est indisponible (erreur du serveur)',
    api: 'SolisCloud répond par une erreur',
    format: 'réponse inattendue de SolisCloud',
  },
  de: {
    auth: 'SolisCloud lehnt den API-Schlüssel ab (KeyId oder Secret falsch, oder API-Zugang nicht aktiviert)',
    rate: 'SolisCloud bittet um weniger Anfragen, versuche es in einer Minute erneut',
    clock: 'die Uhr des Gladys-Rechners geht mehr als 15 Minuten falsch',
    network: 'SolisCloud nicht erreichbar (Internetverbindung?)',
    timeout: 'SolisCloud antwortet nicht',
    server: 'SolisCloud ist nicht verfügbar (Serverfehler)',
    api: 'SolisCloud antwortet mit einem Fehler',
    format: 'unerwartete Antwort von SolisCloud',
  },
  es: {
    auth: 'SolisCloud rechaza la clave API (KeyId o secreto incorrectos, o acceso API no activado)',
    rate: 'SolisCloud pide ir más despacio (demasiadas peticiones), inténtelo en un minuto',
    clock: 'el reloj de la máquina de Gladys tiene más de 15 minutos de desfase',
    network: 'no se puede contactar con SolisCloud (¿conexión a internet?)',
    timeout: 'SolisCloud no responde',
    server: 'SolisCloud no está disponible (error del servidor)',
    api: 'SolisCloud responde con un error',
    format: 'respuesta inesperada de SolisCloud',
  },
};

export const problemText = (language, kind) =>
  (PROBLEM_TEXT[language] ?? PROBLEM_TEXT.en)[kind] ?? PROBLEM_TEXT.en.format;

/** An object `{ en, fr, de, es }` built by `fn(language)`. */
export const allLanguages = (fn) =>
  Object.fromEntries(['en', 'fr', 'de', 'es'].map((language) => [language, fn(language)]));

export const ACTION_TEXT = {
  en: {
    notConfigured: 'Enter the KeyId and the secret of the SolisCloud API key first.',
    ok: (count, followed) =>
      `Connection OK: ${count} inverter(s) on the account, ${followed} followed.`,
    failed: (reason) => `SolisCloud not read: ${reason}.`,
    unknownInverter: 'This inverter is not followed by the integration any more.',
  },
  fr: {
    notConfigured: "Saisissez d'abord le KeyId et le secret de la clé API SolisCloud.",
    ok: (count, followed) =>
      `Connexion OK : ${count} onduleur(s) sur le compte, ${followed} suivi(s).`,
    failed: (reason) => `Lecture de SolisCloud impossible : ${reason}.`,
    unknownInverter: "Cet onduleur n'est plus suivi par l'intégration.",
  },
  de: {
    notConfigured: 'Gib zuerst KeyId und Secret des SolisCloud-API-Schlüssels ein.',
    ok: (count, followed) =>
      `Verbindung OK: ${count} Wechselrichter im Konto, ${followed} davon verfolgt.`,
    failed: (reason) => `SolisCloud nicht gelesen: ${reason}.`,
    unknownInverter: 'Dieser Wechselrichter wird von der Integration nicht mehr verfolgt.',
  },
  es: {
    notConfigured: 'Introduzca primero el KeyId y el secreto de la clave API de SolisCloud.',
    ok: (count, followed) =>
      `Conexión correcta: ${count} inversor(es) en la cuenta, ${followed} seguido(s).`,
    failed: (reason) => `No se ha podido leer SolisCloud: ${reason}.`,
    unknownInverter: 'La integración ya no sigue este inversor.',
  },
};

// The pieces of the status sentence.
const SENTENCE = {
  en: {
    solar: 'solar',
    house: 'house',
    battery: 'battery',
    charging: 'charging',
    discharging: 'discharging',
    importing: 'grid import',
    exporting: 'grid export',
    today: 'produced today',
    state: 'state',
    unknown: 'No reading yet.',
    separator: '; ',
  },
  fr: {
    solar: 'solaire',
    house: 'maison',
    battery: 'batterie',
    charging: 'en charge',
    discharging: 'en décharge',
    importing: 'soutirage réseau',
    exporting: 'injection réseau',
    today: "produits aujourd'hui",
    state: 'état',
    unknown: 'Aucune lecture pour le moment.',
    separator: ' ; ',
  },
  de: {
    solar: 'Solar',
    house: 'Haus',
    battery: 'Batterie',
    charging: 'lädt',
    discharging: 'entlädt',
    importing: 'Netzbezug',
    exporting: 'Einspeisung',
    today: 'heute erzeugt',
    state: 'Zustand',
    unknown: 'Noch keine Messung.',
    separator: '; ',
  },
  es: {
    solar: 'solar',
    house: 'casa',
    battery: 'batería',
    charging: 'cargando',
    discharging: 'descargando',
    importing: 'importación de red',
    exporting: 'exportación a red',
    today: 'producidos hoy',
    state: 'estado',
    unknown: 'Todavía no hay ninguna lectura.',
    separator: '; ',
  },
};

const NUMBER_LOCALE = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

function number(language, value, digits = 0) {
  return new Intl.NumberFormat(NUMBER_LOCALE[language] ?? 'en-GB', {
    maximumFractionDigits: digits,
  }).format(value);
}

/**
 * One sentence describing a reading: "Solar 2,340 W, house 1,200 W, battery
 * 85 % (charging 800 W), grid export 340 W; 12.4 kWh produced today; state Normal."
 * @param {string} language
 * @param {object|null} reading see readDetail (src/reading.js)
 */
export function statusSentence(language, reading) {
  const s = SENTENCE[language] ?? SENTENCE.en;
  if (!reading) {
    return s.unknown;
  }
  const w = (value) => `${number(language, Math.abs(Math.round(value)))} W`;
  const parts = [];
  if (typeof reading.pvPower === 'number') {
    parts.push(`${s.solar} ${w(Math.max(0, reading.pvPower))}`);
  }
  if (typeof reading.loadPower === 'number') {
    parts.push(`${s.house} ${w(Math.max(0, reading.loadPower))}`);
  }
  if (typeof reading.batteryLevel === 'number') {
    let battery = `${s.battery} ${number(language, reading.batteryLevel)} %`;
    if (typeof reading.batteryPower === 'number' && Math.abs(reading.batteryPower) >= 10) {
      const way = reading.batteryPower < 0 ? s.charging : s.discharging;
      battery += ` (${way} ${w(reading.batteryPower)})`;
    }
    parts.push(battery);
  }
  if (typeof reading.gridPower === 'number' && Math.abs(reading.gridPower) >= 10) {
    parts.push(`${reading.gridPower > 0 ? s.importing : s.exporting} ${w(reading.gridPower)}`);
  }
  const sentences = [];
  if (parts.length > 0) {
    const text = parts.join(', ');
    sentences.push(text.charAt(0).toUpperCase() + text.slice(1));
  }
  if (typeof reading.productionToday === 'number') {
    sentences.push(`${number(language, reading.productionToday, 1)} kWh ${s.today}`);
  }
  if (reading.state) {
    sentences.push(`${s.state} ${stateText(language, reading.state)}`);
  }
  return `${sentences.join(s.separator)}.`;
}
