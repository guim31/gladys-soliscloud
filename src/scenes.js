// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// `read_status` reads one inverter now (or uses a reading younger than
// FRESH_MS: SolisCloud refreshes every 5 minutes) and gives the following
// actions of the scene a sentence to send ("Solar 2,340 W, house 1,200 W...")
// and the main values as numbers. A scene action does not receive the user's
// language: the sentence is written in the language of the configuration.
// A failure throws (Gladys stops the scene and logs it).
//
// The triggers (fault, offline, battery) are fired by the hub on the
// readings, never by these actions.
// -----------------------------------------------------------------------------

import { ACTION_TEXT, ActionFailure, allLanguages, problemText, statusSentence } from './texts.js';

const FRESH_MS = 60_000;

// A value the inverter does not have (no battery, no meter) is left out: the
// scene reads it as empty, never as 0.
const round = (value) => (typeof value === 'number' ? Math.round(value * 10) / 10 : undefined);

export const SCENE_ACTIONS = {
  async read_status(hub, { fields }) {
    if (!hub.configured) {
      throw new ActionFailure(allLanguages((l) => ACTION_TEXT[l].notConfigured));
    }
    const inverter = fields.inverter
      ? hub.inverterOf(fields.inverter)
      : (hub.createdInverters()[0] ?? [...hub.inverters.values()][0]);
    if (!inverter) {
      throw new ActionFailure(allLanguages((l) => ACTION_TEXT[l].unknownInverter));
    }
    if (!hub.isFresh(inverter, FRESH_MS)) {
      const result = await hub.readOne(inverter);
      if (!result.ok) {
        throw new ActionFailure(
          allLanguages((l) => ACTION_TEXT[l].failed(problemText(l, result.problem))),
        );
      }
    }
    const reading = hub.readings.get(inverter.sn) ?? null;
    const language = hub.config.language;
    const colon = language === 'fr' ? ' : ' : ': ';
    const outputs = {
      summary: `${hub.displayName(inverter)}${colon}${statusSentence(language, reading)}`,
      online: reading?.state === 'online',
      production: round(reading?.pvPower),
      house_consumption: round(reading?.loadPower),
      grid_power: round(reading?.gridPower),
      battery_level: round(reading?.batteryLevel),
      production_today: round(reading?.productionToday),
    };
    return Object.fromEntries(Object.entries(outputs).filter(([, v]) => v !== undefined));
  },
};
