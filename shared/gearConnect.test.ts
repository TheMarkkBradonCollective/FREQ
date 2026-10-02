import assert from 'node:assert/strict';
import test from 'node:test';
import { connectStatus, looksLikeController, visibleGearNames } from './gearConnect.ts';

test('dev stand-ins are hidden and real DDJ-RB names stay', () => {
  assert.deepEqual(
    visibleGearNames(['(Dev) Pioneer DDJ-RB MIDI', ' DDJ-RB ', 'DDJ-RB', '']),
    ['DDJ-RB'],
  );
});

test('DDJ-RB counts as a controller', () => {
  assert.equal(looksLikeController('DDJ-RB'), true);
  assert.equal(looksLikeController('Pioneer DJ DDJ-RB'), true);
  assert.equal(looksLikeController('Microphone (Realtek)'), false);
});

test('a MIDI DDJ-RB is connected', () => {
  assert.equal(connectStatus({ midi: ['DDJ-RB'], devices: [], error: '' }), 'DDJ-RB connected.');
});

test('a plugged-in DDJ with no MIDI port asks for Connect again', () => {
  assert.match(
    connectStatus({ midi: [], devices: ['DDJ-RB'], error: '' }),
    /DDJ-RB is plugged in/,
  );
  assert.match(connectStatus({ midi: [], devices: ['DDJ-RB'], error: '' }), /Connect again/);
});

test('a blocked MIDI request is the status when nothing was found', () => {
  const error = 'MIDI permission was blocked. Press Connect again.';
  assert.equal(connectStatus({ midi: [], devices: [], error }), error);
});

test('nothing plugged in tells you to connect the DDJ-RB', () => {
  assert.match(connectStatus({ midi: [], devices: ['(Dev) Pioneer DDJ-RB MIDI'], error: '' }), /DDJ-RB/);
  assert.match(connectStatus({ midi: [], devices: [], error: '' }), /No controller found/);
});
