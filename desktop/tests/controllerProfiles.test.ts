import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROLLER_PROFILES,
  GENERIC_PROFILE,
  HOT_CUE_COLOR_VALUES,
  customProfileKey,
  detectControllerProfile,
  lampNote,
  lampStatus,
  learnLightBinding,
  profileById,
} from '../../shared/controllerProfiles.ts';
import { buildFeedback, feedbackModelFor, messageBytes } from '../src/dj/midiOut.ts';
import { defaultBindingFor } from '../src/dj/controllerMap.ts';

const deck = (extra: Record<string, unknown> = {}) => ({
  loaded: true,
  playing: false,
  cuePreview: false,
  atCue: true,
  sync: false,
  master: false,
  pfl: false,
  slip: false,
  keyLock: true,
  fxOn: false,
  quantize: true,
  loopActive: false,
  loopIn: false,
  loopOut: false,
  reloopReady: false,
  pitchRange: 8 as const,
  hot: Array.from({ length: 8 }, (_, index) => ({ stored: index < 2, playing: false })),
  bpm: 128,
  duration: 300,
  time: 30,
  pitchPct: 0,
  cueTime: 0,
  keyIndex: null,
  channelLive: true,
  meter: 0.5,
  ...extra,
});
const state = (extra: Record<string, unknown> = {}) => ({ decks: { A: deck(extra), B: deck(extra) }, beatFxOn: false });

test('detects a controller profile by port name for every built-in model', () => {
  const cases: [string, string][] = [
    ['DDJ-RB MIDI', 'ddj-rb'],
    ['DDJ-400', 'ddj-400'],
    ['DDJ-SB3', 'ddj-sb3'],
    ['DDJ-FLX4 MIDI', 'ddj-flx4'],
    ['DDJ-1000 MIDI', 'ddj-1000'],
    ['DDJ-FLX10', 'ddj-flx10'],
    ['DDJ-800', 'ddj-800'],
    ['DDJ-SX2', 'ddj-sx'],
    ['DDJ-FLX6', 'ddj-flx6'],
    ['Numark Mixtrack Platinum', 'mixtrack'],
    ['Hercules DJControl Inpulse 500', 'inpulse'],
    ['Reloop Beatpad 2', 'reloop'],
    ['Traktor Kontrol S4', 'traktor-kontrol'],
    ['Some unknown USB MIDI device', 'generic'],
  ];
  for (const [port, id] of cases) {
    assert.equal(detectControllerProfile(port).id, id, port);
    assert.equal(feedbackModelFor(port), id, port);
  }
  assert.ok(CONTROLLER_PROFILES.length >= 45, 'wide controller catalog');
  assert.equal(profileById('generic'), GENERIC_PROFILE);
  assert.equal(profileById('does-not-exist'), undefined);
});

test('DDJ-RB uses its own verified output map, not the DDJ-1000 map', () => {
  const profile = detectControllerProfile('DDJ-RB MIDI');
  assert.equal(profile.id, 'ddj-rb');
  assert.equal(profile.verified, true);
  assert.deepEqual(profile.padChannels, [7, 8]);
  assert.deepEqual(profile.padNotes, [0x00, 0x01, 0x02, 0x03, 0x40, 0x41, 0x42, 0x43]);
  assert.equal(profile.jogDisplay, false);
  assert.equal(profile.beatFxNote, null);

  const map = buildFeedback(state({ playing: true, atCue: false, sync: true, pfl: true, slip: true }), 'ddj-rb', true);

  // Deck lamps on channel 1 (deck A) and channel 2 (deck B).
  assert.deepEqual([map.get('lamp:0:play')?.status, map.get('lamp:0:play')?.data1, map.get('lamp:0:play')?.data2], [0x90, 0x0b, 0x7f]);
  assert.deepEqual([map.get('lamp:0:cue')?.status, map.get('lamp:0:cue')?.data1, map.get('lamp:0:cue')?.data2], [0x90, 0x0c, 0x00]);
  assert.equal(map.get('lamp:0:sync')?.data1, 0x58);
  assert.equal(map.get('lamp:0:pfl')?.data1, 0x54);
  assert.equal(map.get('lamp:0:slip')?.data1, 0x4e, 'RB slip lamp is the shift-vinyl LED 0x4E');
  assert.equal(map.get('lamp:0:key')?.data1, 0x1a);
  assert.equal(map.get('lamp:0:quantize')?.data1, 0x5c);
  assert.equal(map.get('lamp:1:play')?.status, 0x91);
  // No fake master lamp and no jog display on the RB.
  assert.equal(map.has('lamp:0:master'), false);
  assert.equal(map.has('jog:0:bpm'), false);
  assert.equal(map.has('fx:beatfx'), false);

  // Pads: channel 8 (0x97) for deck A and channel 9 (0x98) for deck B, notes 0x00-0x03 + 0x40-0x43, value 0x7F.
  assert.equal(map.get('pad:7:0')?.status, 0x97);
  assert.equal(map.get('pad:7:0')?.data1, 0x00);
  assert.equal(map.get('pad:7:0')?.data2, 0x7f);
  assert.equal(map.get('pad:7:1')?.data1, 0x01);
  assert.equal(map.get('pad:7:2')?.data2, 0, 'empty pad is dark');
  assert.equal(map.get('pad:7:4')?.data1, 0x40);
  assert.equal(map.get('pad:7:7')?.data1, 0x43);
  assert.equal(map.get('pad:8:0')?.status, 0x98, 'deck B pads use channel 9');

  // Channel level meter LEDs: CC 0x02 on channels 1-2 with the live level.
  const meterA = map.get('meter:0');
  assert.equal(meterA?.status, 0xb0);
  assert.equal(meterA?.data1, 0x02);
  assert.equal(meterA?.data2, 64, '0.5 level -> 64');
  assert.equal(map.get('meter:1')?.status, 0xb1);
  assert.equal(buildFeedback(state({ meter: 1 }), 'ddj-rb', true).get('meter:0')?.data2, 127);
  assert.equal(buildFeedback(state({ meter: 0 }), 'ddj-rb', true).get('meter:0')?.data2, 0);

  // Loop pads and FX ON lamp sit on the RB pad/FX channels, not the DDJ-1000 notes.
  const looped = buildFeedback(state({ loopActive: true }), 'ddj-rb', true);
  assert.deepEqual([looped.get('lamp:0:loopin')?.status, looped.get('lamp:0:loopin')?.data1], [0x97, 0x20]);
  assert.deepEqual([looped.get('lamp:0:reloop')?.status, looped.get('lamp:0:reloop')?.data1], [0x97, 0x22]);
  const fx = buildFeedback(state({ fxOn: true }), 'ddj-rb', true);
  assert.deepEqual([fx.get('fx:0')?.status, fx.get('fx:0')?.data1, fx.get('fx:0')?.data2], [0x94, 0x47, 0x7f]);
  assert.deepEqual([fx.get('fx:1')?.status, fx.get('fx:1')?.data1], [0x95, 0x47]);
});

test('DDJ-RB input map decodes the real pad notes 0x00-0x03 and 0x40-0x43', () => {
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 0x00 }, 'DDJ-RB MIDI')?.action, 'hot:A:0');
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 0x03 }, 'DDJ-RB MIDI')?.action, 'hot:A:3');
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 0x40 }, 'DDJ-RB MIDI')?.action, 'hot:A:4');
  assert.equal(defaultBindingFor({ type: 'note', channel: 8, number: 0x43 }, 'DDJ-RB MIDI')?.action, 'hot:B:7');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x0b }, 'DDJ-RB MIDI')?.action, 'play:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 1, number: 0x0b }, 'DDJ-RB MIDI')?.action, 'play:B');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x58 }, 'DDJ-RB MIDI')?.action, 'sync:A');
});

test('DDJ-1000 keeps its pad colours, jog display and beat FX messages', () => {
  const map = buildFeedback(state({ playing: true, atCue: false }), 'ddj-1000', true);
  assert.equal(map.get('pad:7:0')?.data2, HOT_CUE_COLOR_VALUES[0]);
  assert.equal(map.get('pad:9:0')?.status, 0x99);
  assert.equal(map.get('jog:0:bpm')?.status, 0xb0);
  assert.equal(map.get('fx:beatfx')?.status, 0x94);
  assert.equal(map.get('fx:beatfx')?.data1, 0x46);
});

test('generic fallback sends no fake built-in lights and accepts learned lights', () => {
  const profile = detectControllerProfile('Unknown Controller 123');
  assert.equal(profile.id, 'generic');
  const plain = buildFeedback(state({ playing: true }), 'generic', true);
  assert.equal(plain.size, 0, 'nothing is sent when no light is mapped');

  const learned = learnLightBinding({ type: 'note', channel: 3, number: 0x2a, value: 0x7f });
  assert.deepEqual(Array.from(messageBytes({ status: learned.status, data1: learned.data1, data2: 0x7f })), [0x93, 0x2a, 0x7f]);
  const map = buildFeedback(state({ playing: true, atCue: false, meter: 1 }), 'generic', true, { 'A:play': learned, 'A:meter': learned });
  assert.equal(map.size, 2);
  assert.equal(map.get('lamp:0:play')?.status, 0x93);
  assert.equal(map.get('lamp:0:play')?.data2, 0x7f);
  assert.equal(map.get('meter:0')?.data2, 127);
  // Learned lamp turns off with its state.
  const off = buildFeedback(state({ playing: false }), 'generic', true, { 'A:play': learned });
  assert.equal(off.get('lamp:0:play')?.data2, 0x00);
});

test('learned lights override the built-in profile for that deck only', () => {
  const learned = learnLightBinding({ type: 'cc', channel: 4, number: 0x15, value: 127 });
  assert.equal(learned.status, 0xb4);
  assert.equal(learned.data1, 0x15);
  const map = buildFeedback(state({ playing: true, sync: true, atCue: false }), 'ddj-rb', true, { 'B:play': learned });
  assert.equal(map.get('lamp:1:play')?.status, 0xb4);
  assert.equal(map.get('lamp:1:play')?.data1, 0x15);
  assert.equal(map.get('lamp:1:play')?.data2, 0x7f);
  assert.equal(map.get('lamp:0:play')?.status, 0x90, 'deck A keeps the built-in lamp');
  assert.equal(map.get('lamp:1:sync')?.status, 0x91, 'other lights keep the built-in map');
});

test('custom profile keys are stable and per port', () => {
  const profile = detectControllerProfile('DDJ-RB MIDI');
  assert.equal(customProfileKey(profile, 'DDJ-RB MIDI'), 'ddj-rb:ddj-rb');
  assert.equal(customProfileKey(profile, 'DDJ-RB MIDI IN'), 'ddj-rb:ddj-rb');
});

test('lamp helpers resolve commands on the right channel', () => {
  assert.equal(lampStatus(0x0b, 0), 0x90);
  assert.equal(lampStatus(0x0b, 1), 0x91);
  assert.equal(lampStatus({ command: 0x97, note: 0x20 }, 0), 0x97);
  assert.equal(lampStatus({ command: 0x97, note: 0x20 }, 1), 0x98);
  assert.equal(lampNote({ command: 0x97, note: 0x20 }), 0x20);
});
