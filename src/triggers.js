// -----------------------------------------------------------------------------
// Scene triggers: things that HAPPEN to an inverter, fired on a change, never
// on a level (Gladys already reacts to the state of a feature).
//
// - `inverter_fault`: SolisCloud puts the inverter in alarm (state 3).
// - `inverter_offline`: SolisCloud says the inverter is offline (state 2). An
//   inverter without battery goes offline every evening: the event says
//   whether SolisCloud calls it a normal or an abnormal offline
//   (`stateExceptionFlag`), and the scene filters on it.
// - `battery_below`: the scene filters of Gladys only compare for equality, so
//   a threshold cannot be a filter on a level. One event per step of a fixed
//   ladder the level goes down through, carrying the step as `threshold`; a
//   step is re-armed when the level is back REARM_PERCENT above it.
//
// Nothing fires on the first reading of an inverter: an inverter already
// offline when the integration starts is a state, not an event.
// -----------------------------------------------------------------------------

export const TRIGGERS = {
  INVERTER_FAULT: 'inverter_fault',
  INVERTER_OFFLINE: 'inverter_offline',
  BATTERY_BELOW: 'battery_below',
};

export const BATTERY_THRESHOLDS = [10, 15, 20, 25, 30, 40, 50];
export const REARM_PERCENT = 5;

/** A fresh memory of one inverter: everything unknown. */
export function initialTriggerState() {
  return { level: undefined, fired: [], state: undefined };
}

/**
 * Compares a reading of an inverter with the previous ones.
 * @param {object} memory from initialTriggerState(), updated in place
 * @param {object} reading see readDetail (src/reading.js)
 * @param {object} who `{ inverter, inverter_name, serial }`, copied in every event
 * @returns {Array<{ key: string, data: object }>} the events to publish
 */
export function evaluate(memory, reading, who) {
  const events = [];

  if (reading.state && reading.state !== 'unknown') {
    const previous = memory.state;
    if (previous !== undefined && previous !== reading.state) {
      if (reading.state === 'alarm') {
        events.push({ key: TRIGGERS.INVERTER_FAULT, data: { ...who } });
      } else if (reading.state === 'offline') {
        events.push({
          key: TRIGGERS.INVERTER_OFFLINE,
          data: { ...who, kind: reading.abnormalOffline ? 'abnormal' : 'normal' },
        });
      }
    }
    memory.state = reading.state;
  }

  // An offline inverter keeps its last battery level in the cloud: not a reading.
  if (typeof reading.batteryLevel === 'number' && reading.state !== 'offline') {
    const level = reading.batteryLevel;
    const first = memory.level === undefined;
    const fired = [];
    for (const threshold of BATTERY_THRESHOLDS) {
      const wasFired = memory.fired.includes(threshold);
      if (level <= threshold) {
        fired.push(threshold);
        if (!first && !wasFired) {
          events.push({
            key: TRIGGERS.BATTERY_BELOW,
            data: { ...who, threshold: String(threshold), battery_level: level },
          });
        }
      } else if (wasFired && level < threshold + REARM_PERCENT) {
        fired.push(threshold); // not far enough above the step yet
      }
    }
    memory.fired = fired;
    memory.level = level;
  }

  return events;
}
