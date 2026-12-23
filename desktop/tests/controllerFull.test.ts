import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROLLER_PROFILES,
  GENERIC_PROFILE,
  detectControllerProfile,
  profileById,
} from '../../shared/controllerProfiles.ts';
import {
  addBinding,
  bindingLabel,
  clearAllBindings,
  clearBinding,
  clearLightBinding,
  exportMappingProfile,
  importMappingProfile,
  listMappingProfiles,
  readMappingProfile,
  renameMappingProfile,
  resetMappingStoreForTests,
  setLightBinding,
} from '../../shared/midiMappings.ts';
import {
  MidiControllerEngine,
  actionName,
  builtInBindingsFor,
  defaultBindingForAction,
  shiftActionFor,
} from '../src/dj/controllerMap.ts';
import {
  FeedbackEngine,
  buildFeedback,
  feedbackModelFor,
  messageBytes,
  type DeckFeedbackState,
  type FeedbackState,
} from '../src/dj/midiOut.ts';

/** A virtual MIDI controller port: inbound bytes go to the input engine, outbound bytes are captured. */
class VirtualMidiPort {
  output: number[][] = [];
  engine: MidiControllerEngine;
  name: string;
  now = 1000;
  constructor(name: string, custom: Parameters<MidiControllerEngine['setCustom']>[0] = []) {
    this.name = name;
    this.engine = new MidiControllerEngine(name, custom);
  }
  sendInput(...bytes: number[]) {
    const result = this.engine.handle(bytes, this.name, this.now);
    this.now += 10;
    return result;
  }
  sendOutput(bytes: ArrayLike<number>) {
    this.output.push(Array.from(bytes));
  }
}

const REQUIRED_MODELS: [string, string][] = [
  ['DDJ-RB MIDI', 'ddj-rb'],
  ['DDJ-400', 'ddj-400'],
  ['DDJ-SB3', 'ddj-sb3'],
  ['DDJ-FLX4', 'ddj-flx4'],
  ['DDJ-FLX6', 'ddj-flx6'],
  ['DDJ-FLX10', 'ddj-flx10'],
  ['DDJ-1000', 'ddj-1000'],
  ['DDJ-SX3', 'ddj-sx'],
  ['DDJ-RX3', 'ddj-rx3'],
  ['DDJ-XZ', 'ddj-xz'],
  ['Denon DJ MC4000', 'denon-mc4000'],
  ['Denon DJ MC7000', 'denon-mc7000'],
  ['Denon DJ Prime 4', 'denon-prime4'],
  ['Denon DJ Prime 2', 'denon-prime2'],
  ['Numark Mixtrack Platinum FX', 'mixtrack'],
  ['Numark NS7III', 'numark-ns7'],
  ['Hercules DJControl Inpulse 500', 'inpulse'],
  ['Traktor Kontrol S4', 'traktor-kontrol'],
  ['Reloop Mixon 8', 'reloop-mixon'],
  ['Roland DJ-505', 'roland-dj505'],
  ['Roland DJ-808', 'roland-dj808'],
  ['Allen & Heath Xone:96', 'allen-heath-xone'],
  ['Allen & Heath XONE:K2', 'allen-heath-k'],
  ['Vestax VCI-380', 'vestax-vci'],
  ['Vestax Typhoon', 'vestax-vcm'],
  ['Rane One', 'rane'],
];

test('catalog covers the required Pioneer models and every requested brand', () => {
  for (const [port, id] of REQUIRED_MODELS) {
    assert.equal(detectControllerProfile(port).id, id, port);
  }
  assert.ok(CONTROLLER_PROFILES.length >= 45);
  const vendors = new Set(CONTROLLER_PROFILES.map((item) => item.vendor));
  for (const brand of ['Pioneer', 'Denon', 'Numark', 'Hercules', 'Native Instruments', 'Reloop', 'Roland', 'Allen & Heath', 'Vestax']) {
    assert.ok([...vendors].some((v) => v.includes(brand)), `missing brand ${brand}`);
  }
});

test('every built-in profile has an input map, pads, lamps and explicit limits', () => {
  for (const profile of CONTROLLER_PROFILES) {
    assert.ok(profile.match.length > 0, profile.id);
    assert.ok(profile.padChannels.length >= 2, `${profile.id} pads`);
    assert.ok(profile.padNotes.length >= 8, `${profile.id} pad notes`);
    assert.ok(Object.keys(profile.lamps).length >= 8, `${profile.id} lamps`);
    assert.ok(profile.source.length > 10, `${profile.id} source`);
    assert.ok(profile.limits.length > 0, `${profile.id} limits`);
    const bindings = builtInBindingsFor(` ${profile.match[0]} `);
    assert.ok(bindings.length > 100, `${profile.id} built-in bindings (${bindings.length})`);
    const padMode = bindings.find((item) => item.action === `padmode:A:cue`);
    assert.ok(padMode, `${profile.id} pad mode`);
  }
});

test('DDJ-1000 built-in map covers every professional control', () => {
  const port = 'DDJ-1000 MIDI';
  const required = [
    'play:A', 'cue:A', 'sync:A', 'master:A', 'mastersync:A', 'shift', 'cueset:A',
    'pfl:A', 'slip:A', 'key:A', 'fx:A', 'fxoff:A', 'quantize',
    'fader:A', 'pitch:A', 'trim:A', 'eqhi:A', 'eqmid:A', 'eqlow:A', 'filter:A',
    'jog:A:side', 'jog:A:top', 'bend:A:down', 'bend:A:up',
    'load:A', 'browse', 'cross', 'mastergain', 'mic', 'cuemix', 'cuelevel',
    'fxwet', 'fxbeats', 'beatfx', 'fxnext', 'fxprev', 'fxbeatnext', 'fxbeatprev',
    'fxselect:1', 'fxselect:2', 'fxselect:3', 'fxselect:4',
    'loopin:A', 'loopout:A', 'reloop:A', 'beatloop:A', 'loophalf:A', 'loopdouble:A',
    'assign:A:A', 'assign:A:THRU', 'assign:A:B',
    'padmode:A:cue', 'padmode:A:loop', 'padmode:A:jump', 'padmode:A:fx', 'padmode:A:sampler', 'padmode:A:roller', 'padmode:A:key',
    'padmodecycle:A',
    ...Array.from({ length: 8 }, (_, index) => `hot:A:${index}`),
  ];
  for (const action of required) {
    assert.ok(defaultBindingForAction(action, port), `missing ${action}`);
  }
  // Shift layer actions transform controls without extra hardware messages.
  assert.equal(shiftActionFor('hot:A:2'), 'clearhot:A:2');
  assert.equal(shiftActionFor('sync:A'), 'master:A');
  assert.equal(shiftActionFor('loopin:A'), 'loophalf:A');
  assert.equal(shiftActionFor('loopout:A'), 'loopdouble:A');
  assert.equal(shiftActionFor('beatloop:A'), 'reloop:A');
  assert.equal(shiftActionFor('padmode:A:cue'), 'padmodecycle:A');
});

test('shift layer works from the controller and releases cleanly', () => {
  const port = new VirtualMidiPort('DDJ-1000 MIDI');
  // Built-in shift button: note 0x3f on mixer channel 7 (zero-based 6 -> 0x96).
  const shiftOn = port.sendInput(0x96, 0x3f, 0x7f);
  assert.equal(shiftOn.event?.action, 'shift');
  const clearCue = port.sendInput(0x97, 0x02, 0x7f); // deck A pad 3 while shift held
  assert.equal(clearCue.event?.action, 'clearhot:A:2');
  const clearOff = port.sendInput(0x97, 0x02, 0x00);
  assert.equal(clearOff.event?.edge, 'note-off');
  const syncShift = port.sendInput(0x90, 0x58, 0x7f);
  assert.equal(syncShift.event?.action, 'master:A');
  port.sendInput(0x90, 0x58, 0x00);
  const shiftOff = port.sendInput(0x96, 0x3f, 0x00);
  assert.equal(shiftOff.event?.action, 'shift');
  const normal = port.sendInput(0x90, 0x0b, 0x7f);
  assert.equal(normal.event?.action, 'play:A');
});

test('14-bit CC pairs refine pitch and continuous controls; seven-bit still works', () => {
  const port = new VirtualMidiPort('DDJ-1000 MIDI');
  const msb = port.sendInput(0xb0, 0x00, 0x40); // pitch MSB 64
  assert.equal(msb.event?.action, 'pitch:A');
  const lsb = port.sendInput(0xb0, 0x20, 0x00); // LSB 0 -> combined 8192
  assert.equal(lsb.event?.action, 'pitch:A');
  assert.equal(lsb.event?.bits, 14);
  assert.ok(Math.abs((lsb.event?.value ?? 0) - 8192 / 16383) < 0.001);
  const top = (() => {
    port.sendInput(0xb0, 0x00, 0x7f);
    return port.sendInput(0xb0, 0x20, 0x7f);
  })();
  assert.equal(top.event?.value, 1);
  const fader = port.sendInput(0xb1, 0x13, 0x7f);
  assert.equal(fader.event?.action, 'fader:B');
  assert.equal(fader.event?.value, 1);
});

test('relative encoders use signed or two’s complement encoding per profile', () => {
  const pioneer = new VirtualMidiPort('DDJ-1000 MIDI');
  assert.equal(pioneer.sendInput(0xb6, 0x40, 65).event?.raw, 65);
  assert.equal(pioneer.sendInput(0xb6, 0x40, 63).event?.raw, 63);

  const hercules = new VirtualMidiPort('Hercules DJControl Inpulse 500');
  assert.equal(hercules.engine.profile.encoderMode, 'twos');
  assert.equal(hercules.sendInput(0xb6, 0x40, 1).event?.raw, 65, '+1 step');
  assert.equal(hercules.sendInput(0xb6, 0x40, 127).event?.raw, 63, '-1 step');
});

test('no double triggers and no stuck notes', () => {
  const port = new VirtualMidiPort('DDJ-RB MIDI');
  const down = port.sendInput(0x90, 0x0c, 0x7f); // cue A down
  assert.equal(down.event?.action, 'cue:A');
  const duplicate = port.sendInput(0x90, 0x0c, 0x7f);
  assert.equal(duplicate.event, null, 'duplicate note-on while held is ignored');
  const up = port.sendInput(0x90, 0x0c, 0x00);
  assert.equal(up.event?.edge, 'note-off');
  assert.equal(up.event?.action, 'cue:A');
  assert.equal(port.sendInput(0x90, 0x0c, 0x00).event, null, 'duplicate note-off ignored');

  // Missed note-off: failsafe releases after the timeout.
  port.sendInput(0x90, 0x0b, 0x7f);
  const released = port.engine.releaseStuck(port.now + 7000, 6000);
  assert.equal(released.length, 1);
  assert.equal(released[0].action, 'play:A');
  assert.equal(released[0].edge, 'note-off');
});

test('MIDI Learn saves input + light bindings, rename, export and import work for an unknown controller', () => {
  resetMappingStoreForTests();
  const portName = 'Mystery USB MIDI Controller';
  const port = new VirtualMidiPort(portName);
  assert.equal(port.engine.profile.id, 'generic');

  // Learn fader A from CC 7 ch 2.
  port.engine.arm('fader:A');
  const learned = port.sendInput(0xb1, 0x07, 0x55);
  assert.equal(learned.learn?.action, 'fader:A');
  assert.deepEqual(learned.learn?.binding, { type: 'cc', channel: 1, number: 7, action: 'fader:A' });
  addBinding(portName, learned.learn!.binding);
  assert.equal(readMappingProfile(portName).bindings.length, 1);
  assert.match(bindingLabel(readMappingProfile(portName).bindings[0]), /CC 7 · ch 2/);

  // New engine loads the saved binding and maps the control.
  const port2 = new VirtualMidiPort(portName, readMappingProfile(portName).bindings);
  assert.equal(port2.sendInput(0xb1, 0x07, 0x7f).event?.action, 'fader:A');

  // Learn a light (deck A play LED) and a global master meter.
  const profile = detectControllerProfile(portName);
  assert.equal(profile.id, GENERIC_PROFILE.id);
  setLightBinding(portName, 'A:play', { type: 'note', channel: 4, number: 0x2a, value: 0x7f });
  setLightBinding(portName, 'mastermeter', { type: 'cc', channel: 0, number: 0x0c, value: 64 }, true);
  const saved = readMappingProfile(portName);
  assert.equal(Object.keys(saved.lights).length, 2);

  const deck: DeckFeedbackState = {
    loaded: true, playing: true, cuePreview: false, atCue: false, sync: false, master: false, pfl: false,
    slip: false, keyLock: true, fxOn: false, quantize: true, loopActive: false, loopIn: false, loopOut: false,
    reloopReady: false, pitchRange: 8, hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })),
    bpm: 128, duration: 200, time: 10, pitchPct: 0, cueTime: 0, keyIndex: null, channelLive: true, meter: 0.5,
  };
  const feedback = buildFeedback({ decks: { A: deck }, beatFxOn: false, masterMeter: 0.25 }, 'generic', true, saved.lights);
  assert.equal(feedback.get('lamp:0:play')?.status, 0x94);
  assert.equal(feedback.get('lamp:0:play')?.data2, 0x7f);
  assert.equal(feedback.get('meter:master')?.data1, 0x0c);
  assert.equal(feedback.get('meter:master')?.data2, 32);

  // Rename, export, import into another port/model.
  renameMappingProfile(portName, 'Club controller map');
  assert.equal(readMappingProfile(portName).name, 'Club controller map');
  const json = exportMappingProfile(portName);
  const exported = JSON.parse(json);
  assert.equal(exported.format, 'freq-midi-map');
  assert.equal(exported.bindings.length, 1);
  assert.equal(Object.keys(exported.lights).length, 2);

  const imported = importMappingProfile('DDJ-400', json);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.ok(imported.warnings.length > 0, 'warns that the map was made for another model');
    const importedMap = readMappingProfile('DDJ-400');
    assert.equal(importedMap.bindings.length, 1);
    assert.equal(importedMap.lights['A:play'].data1, 0x2a);
  }
  assert.equal(importMappingProfile('DDJ-400', '{bad json').ok, false);
  assert.ok(listMappingProfiles().length >= 2);

  clearLightBinding(portName, 'A:play');
  assert.equal(readMappingProfile(portName).lights['A:play'], undefined);
  clearBinding(portName, 'fader:A');
  assert.equal(readMappingProfile(portName).bindings.length, 0);
  clearAllBindings(portName);
  resetMappingStoreForTests();
});

test('virtual MIDI roundtrip: input control -> app state -> LED output on the same controller', () => {
  const portName = 'DDJ-RB MIDI';
  const port = new VirtualMidiPort(portName);
  const feedback = new FeedbackEngine(feedbackModelFor(portName));

  const baseDeck: DeckFeedbackState = {
    loaded: false, playing: false, cuePreview: false, atCue: true, sync: false, master: false, pfl: false,
    slip: false, keyLock: true, fxOn: false, quantize: true, loopActive: false, loopIn: false, loopOut: false,
    reloopReady: false, pitchRange: 8, hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })),
    bpm: 0, duration: 0, time: 0, pitchPct: 0, cueTime: 0, keyIndex: null, channelLive: false, meter: 0,
    padMode: 'cue',
  };
  let state: FeedbackState = { decks: { A: baseDeck }, beatFxOn: false, masterMeter: 0 };

  // Press play: the engine resolves play:A.
  const play = port.sendInput(0x90, 0x0b, 0x7f);
  assert.equal(play.event?.action, 'play:A');

  // The app reacts: deck is loaded and playing; feedback mirrors lamps back on the virtual output.
  state = {
    decks: {
      A: {
        ...baseDeck,
        loaded: true,
        playing: true,
        atCue: false,
        hot: Array.from({ length: 8 }, (_, index) => ({ stored: index === 0, playing: index === 0 })),
        meter: 0.75,
      },
    },
    beatFxOn: false,
    masterMeter: 0.5,
  };
  let now = 100;
  let batches = 0;
  let pending = 1;
  while (pending > 0 && batches < 50) {
    const update = feedback.update(state, true, now);
    for (const message of update.messages) port.sendOutput(messageBytes(message));
    pending = update.pending;
    now += 20;
    batches += 1;
  }
  const flat = port.output.flat();
  // Play lamp on (note 0x0b ch 1), pad 1 on (note 0x00 ch 8), channel meter 0.75 -> ~95 on CC 2 ch 1.
  const has = (a: number, b: number, c: number) => port.output.some((msg) => msg[0] === a && msg[1] === b && msg[2] === c);
  assert.ok(has(0x90, 0x0b, 0x7f), 'play lamp on');
  assert.ok(has(0x97, 0x00, 0x7f), 'hot cue pad 1 lit');
  const meter = port.output.find((msg) => msg[0] === 0xb0 && msg[1] === 0x02);
  assert.ok(meter && meter[2] >= 90 && meter[2] <= 100, 'channel meter follows level');
  assert.ok(flat.length > 0);

  // Release: no more changes are sent once the controller mirrors the state.
  const settled = feedback.update(state, true, now + 200);
  assert.equal(settled.messages.length, 0);
});

test('feedback covers pad modes, loaded/queued lamps and master meter for profiles', () => {
  const baseDeck: DeckFeedbackState = {
    loaded: true, playing: false, cuePreview: false, atCue: true, sync: false, master: false, pfl: false,
    slip: false, keyLock: true, fxOn: false, quantize: true, loopActive: false, loopIn: false, loopOut: false,
    reloopReady: false, pitchRange: 8, hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })),
    bpm: 128, duration: 200, time: 10, pitchPct: 0, cueTime: 0, keyIndex: null, channelLive: true, meter: 0.5,
    padMode: 'loop', queued: true, loopBeats: 4, fxType: 'echo', fxBeats: 1, semitones: 0,
  };
  for (const id of ['ddj-rb', 'ddj-400', 'ddj-flx4', 'ddj-flx10', 'ddj-1000', 'denon-prime4', 'mixtrack', 'inpulse', 'traktor-kontrol', 'reloop-mixon', 'roland-dj505', 'allen-heath-xone', 'vestax-vci']) {
    const state: FeedbackState = { decks: { A: baseDeck }, beatFxOn: true, masterMeter: 0.5 };
    const map = buildFeedback(state, id, true);
    assert.ok(map.has('padmode:0:loop'), `${id} pad mode lamp`);
    const profile = profileById(id);
    assert.ok(profile, id);
    assert.ok(map.has(`pad:${profile!.padChannels[0]}:4`), `${id} pad 5`);
    assert.ok([...map.keys()].some((key) => key.startsWith('lamp:0:')), `${id} deck lamps`);
  }
  const dm = buildFeedback({ decks: { A: baseDeck }, beatFxOn: true, masterMeter: 0.5 }, 'ddj-1000', true);
  assert.equal(dm.get('padmode:0:loop')?.data2, 0x7f);
  assert.equal(dm.get('padmode:0:cue')?.data2, 0);
  assert.equal(dm.get('lamp:0:load')?.data2, 0x7f);
  assert.equal(dm.get('lamp:0:queued')?.data2, 0x7f);
  assert.equal(dm.get('meter:master')?.data2, 64);
  assert.ok(dm.has('fx:0'), 'channel FX lamp');
  // Loop mode pad 5 (index 4) is the active 4-beat loop pad.
  assert.ok((dm.get('pad:7:4')?.data2 ?? 0) > 0);
  assert.ok(actionName('padmode:A:sampler').includes('sampler'));
});
