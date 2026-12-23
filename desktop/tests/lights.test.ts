import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIGHT_COLORS,
  METER_COLORS,
  clampLevel,
  lightClass,
  meterBand,
  meterColor,
  meterLevel,
  readLightsOn,
} from '../src/dj/lights.ts';

test('desk lights: every control group has one fixed hex colour', () => {
  const groups = Object.entries(LIGHT_COLORS);
  assert.ok(groups.length >= 18);
  for (const [name, hex] of groups) {
    assert.match(hex, /^#[0-9a-f]{6}$/i, `${name} colour`);
  }
  // Related controls share a colour on purpose (cue and PFL, jump and sync).
  assert.equal(LIGHT_COLORS.pfl, LIGHT_COLORS.cue);
  assert.equal(LIGHT_COLORS.jump, LIGHT_COLORS.sync);
  // Faders and crossfader sides use different colours so A and B read apart.
  assert.notEqual(LIGHT_COLORS.deckA, LIGHT_COLORS.deckB);
  assert.notEqual(LIGHT_COLORS.assignA, LIGHT_COLORS.assignB);
});

test('desk lights: meter bands run green, amber, then red', () => {
  assert.equal(meterBand(0), 'green');
  assert.equal(meterBand(0.59), 'green');
  assert.equal(meterBand(0.6), 'amber');
  assert.equal(meterBand(0.81), 'amber');
  assert.equal(meterBand(0.82), 'red');
  assert.equal(meterBand(1), 'red');
  assert.equal(meterColor(0), METER_COLORS.green);
  assert.equal(meterColor(0.7), METER_COLORS.amber);
  assert.equal(meterColor(0.95), METER_COLORS.red);
  assert.equal(meterColor(-1), METER_COLORS.green);
  assert.equal(meterColor(4), METER_COLORS.red);
  assert.equal(clampLevel(Number.NaN), 0);
});

test('desk lights: knob values map to a 0..1 ring level', () => {
  assert.equal(meterLevel(0, 0, 1), 0);
  assert.equal(meterLevel(0.5, 0, 1), 0.5);
  assert.equal(meterLevel(1, 0, 1), 1);
  assert.equal(meterLevel(0, -1, 1), 0.5);
  assert.equal(meterLevel(1.5, 0, 1.5), 1);
  assert.equal(meterLevel(2, 0, 1), 1);
  assert.equal(meterLevel(5, 5, 5), 0);
});

test('desk lights: on/off class and default setting', () => {
  assert.equal(lightClass(true), 'on');
  assert.equal(lightClass(false), '');
  // No stored setting (or no browser storage in tests) keeps the lights on.
  assert.equal(readLightsOn(), true);
});
