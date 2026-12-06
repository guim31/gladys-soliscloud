// -----------------------------------------------------------------------------
// From the SolisCloud details to the readings: units, signs, capabilities.
// The string inverter is a real answer (soliscloud_api test data), the hybrid
// one follows the API document example with invented values.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capabilities, describeInverter, energy, power, readDetail } from '../src/reading.js';
import { listRecord, sampleDetails } from '../tools/fake-soliscloud.mjs';

const [hybrid, string] = sampleDetails();

test('values are read with their unit', () => {
  assert.equal(power({ pac: 2.48, pacStr: 'kW' }, 'pac'), 2480);
  assert.equal(power({ pac: 480, pacStr: 'W' }, 'pac'), 480);
  assert.equal(power({ pac: 1.5 }, 'pac'), 1500); // kW by default
  assert.equal(energy({ eTotal: 8.824, eTotalStr: 'MWh' }, 'eTotal'), 8824);
  assert.equal(energy({ eTotal: 1.2, eTotalStr: 'GWh' }, 'eTotal'), 1_200_000);
  assert.equal(energy({ eToday: 12.4, eTodayStr: 'kWh' }, 'eToday'), 12.4);
  assert.equal(energy({ eToday: '' }, 'eToday'), undefined);
  assert.equal(power({ pac: 'n/a' }, 'pac'), undefined);
});

test('a string inverter without meter: production only', () => {
  const caps = capabilities(string);
  assert.deepEqual(caps, { battery: false, grid: false });
  const reading = readDetail(string, caps);
  assert.equal(reading.state, 'online');
  assert.equal(reading.productionTotal, 8824);
  assert.equal(reading.productionToday, 0);
  assert.equal(reading.pvPower, 0);
  assert.equal(reading.inverterTemperature, 23.9);
  assert.equal(reading.gridPower, undefined);
  assert.equal(reading.batteryLevel, undefined);
});

test('a hybrid inverter: battery and grid, with the signs of gladys-solarman', () => {
  const caps = capabilities(hybrid);
  assert.deepEqual(caps, { battery: true, grid: true });
  const reading = readDetail(hybrid, caps);
  assert.equal(reading.pvPower, 3210);
  assert.equal(reading.gridPower, -350); // psum +0.35 kW is export
  assert.equal(reading.loadPower, 1210);
  assert.equal(reading.batteryLevel, 85);
  assert.equal(reading.batteryPower, -1650); // charging
  assert.equal(reading.importTotal, 4567);
  assert.equal(reading.exportTotal, 6789);
  assert.equal(reading.batteryChargeTotal, 2345);
  assert.equal(reading.productionTotal, 15678);
  assert.equal(reading.loadToday, 9.3);
});

test('an unsigned battery power takes the sign of the battery current', () => {
  const caps = { battery: true, grid: true };
  const discharging = readDetail(
    { ...hybrid, batteryPower: 0.8, storageBatteryCurrent: -15.2 },
    caps,
  );
  assert.equal(discharging.batteryPower, 800);
  const signed = readDetail({ ...hybrid, batteryPower: -0.8, storageBatteryCurrent: 0 }, caps);
  assert.equal(signed.batteryPower, 800);
});

test('the PV power falls back on the strings, then the DC power, then the AC power', () => {
  const { powTotal, powTotalStr, ...noTotal } = hybrid;
  assert.equal(powTotal + powTotalStr.length > 0, true);
  assert.equal(readDetail(noTotal, {}).pvPower, 3210);
  const bare = { state: 1, pac: 1.2, pacStr: 'kW' };
  assert.equal(readDetail(bare, {}).pvPower, 1200);
});

test('states, and the meter model decides the capabilities', () => {
  assert.equal(readDetail({ state: 2, stateExceptionFlag: 1 }, {}).state, 'offline');
  assert.equal(readDetail({ state: 2, stateExceptionFlag: 1 }, {}).abnormalOffline, true);
  assert.equal(readDetail({ state: 3 }, {}).state, 'alarm');
  assert.equal(readDetail({ state: 9 }, {}).state, 'unknown');
  assert.deepEqual(capabilities({ inverterMeterModel: 2 }), { battery: false, grid: true });
  assert.deepEqual(capabilities({ inverterMeterModel: 7 }), { battery: true, grid: true });
  assert.deepEqual(capabilities({ inverterMeterModel: 1, psum: -0.2 }), {
    battery: false,
    grid: true,
  });
});

test('a list record describes the inverter', () => {
  const inverter = describeInverter(listRecord(hybrid));
  assert.deepEqual(inverter, {
    id: '100002',
    sn: '1031000000000002',
    stationId: '500002',
    stationName: 'Maison',
    name: '',
    model: '3331',
    battery: true,
    grid: true,
  });
  assert.equal(describeInverter({ sn: 'x' }), null);
});
