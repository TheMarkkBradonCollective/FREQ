import assert from 'node:assert/strict';
import test from 'node:test';
import {
  actionName,
  decodeMidi,
  defaultBindingFor,
  defaultBindingForAction,
  midiMessageText,
  padChannelsFor,
  rawHex,
  relativeDelta,
} from '../src/dj/controllerMap.ts';

test('decodes CC, note on, note off, and ignores other MIDI messages', () => {
  assert.deepEqual(decodeMidi([0xb0, 0x07, 0x64]), { type: 'cc', channel: 0, number: 7, value: 100, edge: 'cc' });
  assert.deepEqual(decodeMidi([0x91, 0x0b, 0x7f]), { type: 'note', channel: 1, number: 11, value: 127, edge: 'note-on' });
  assert.deepEqual(decodeMidi([0x90, 0x0b, 0x00]), { type: 'note', channel: 0, number: 11, value: 0, edge: 'note-off' });
  assert.deepEqual(decodeMidi([0x80, 0x0b, 0x40]), { type: 'note', channel: 0, number: 11, value: 64, edge: 'note-off' });
  assert.equal(decodeMidi([0xf0, 0x7e, 0x7f, 0xf7]), null);
  assert.equal(decodeMidi([0xe0, 0x00, 0x40]), null);
  assert.equal(decodeMidi([]), null);
});

test('relative encoders return signed movement around 64', () => {
  assert.equal(relativeDelta(64), 0);
  assert.equal(relativeDelta(65), 1);
  assert.equal(relativeDelta(127), 63);
  assert.equal(relativeDelta(63), -1);
  assert.equal(relativeDelta(1), -63);
  assert.equal(relativeDelta(0), -64);
});

test('DDJ-1000 deck 1 and deck 2 map transport, sync, key lock, loops, and pads', () => {
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x0b }, 'DDJ-1000 MIDI')?.action, 'play:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x0c }, 'DDJ-1000 MIDI')?.action, 'cue:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x58 }, 'DDJ-1000 MIDI')?.action, 'sync:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x5c }, 'DDJ-1000 MIDI')?.action, 'master:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x1a }, 'DDJ-1000 MIDI')?.action, 'key:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x54 }, 'DDJ-1000 MIDI')?.action, 'pfl:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x40 }, 'DDJ-1000 MIDI')?.action, 'slip:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 1, number: 0x0b }, 'DDJ-1000 MIDI')?.action, 'play:B');
  assert.equal(defaultBindingFor({ type: 'note', channel: 1, number: 0x0c }, 'DDJ-1000 MIDI')?.action, 'cue:B');

  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x10 }, 'DDJ-1000 MIDI')?.action, 'loopin:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x11 }, 'DDJ-1000 MIDI')?.action, 'loopout:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x4d }, 'DDJ-1000 MIDI')?.action, 'reloop:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 0, number: 0x14 }, 'DDJ-1000 MIDI')?.action, 'beatloop:A');

  // DDJ-1000 pads: deck 1 ch 8 (0x97), deck 2 ch 10 (0x99), deck 3 ch 12 (0x9B), deck 4 ch 14 (0x9D).
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 0 }, 'DDJ-1000 MIDI')?.action, 'hot:A:0');
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 7 }, 'DDJ-1000 MIDI')?.action, 'hot:A:7');
  assert.equal(defaultBindingFor({ type: 'note', channel: 9, number: 3 }, 'DDJ-1000 MIDI')?.action, 'hot:B:3');
  assert.equal(defaultBindingFor({ type: 'note', channel: 11, number: 0 }, 'DDJ-1000 MIDI')?.action, 'hot:C:0');
  assert.equal(defaultBindingFor({ type: 'note', channel: 13, number: 0 }, 'DDJ-1000 MIDI')?.action, 'hot:D:0');
});

test('DDJ-RB uses two-deck pad channels and the same deck messages', () => {
  assert.equal(defaultBindingFor({ type: 'note', channel: 7, number: 0 }, 'DDJ-RB MIDI')?.action, 'hot:A:0');
  assert.equal(defaultBindingFor({ type: 'note', channel: 8, number: 0 }, 'DDJ-RB MIDI')?.action, 'hot:B:0');
  assert.equal(defaultBindingFor({ type: 'note', channel: 8, number: 0x43 }, 'DDJ-RB MIDI')?.action, 'hot:B:7');
  assert.equal(defaultBindingFor({ type: 'note', channel: 1, number: 0x0b }, 'DDJ-RB')?.action, 'play:B');
  assert.equal(defaultBindingFor({ type: 'note', channel: 6, number: 0x46 }, 'DDJ-RB')?.action, 'load:A');
  assert.equal(defaultBindingFor({ type: 'note', channel: 6, number: 0x47 }, 'DDJ-RB')?.action, 'load:B');
  assert.deepEqual(padChannelsFor('DDJ-RB'), [7, 8]);
  assert.deepEqual(padChannelsFor('DDJ-1000'), [7, 9, 11, 13]);
});

test('mixer CCs map faders, crossfader, trim, EQ, filter, master, tempo, jog, and browse', () => {
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x00 }, 'DDJ-1000')?.action, 'pitch:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x04 }, 'DDJ-1000')?.action, 'trim:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x07 }, 'DDJ-1000')?.action, 'eqhi:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x0b }, 'DDJ-1000')?.action, 'eqmid:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x0f }, 'DDJ-1000')?.action, 'eqlow:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x13 }, 'DDJ-1000')?.action, 'fader:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 1, number: 0x13 }, 'DDJ-1000')?.action, 'fader:B');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x1f }, 'DDJ-1000')?.action, 'cross');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x08 }, 'DDJ-1000')?.action, 'mastergain');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x17 }, 'DDJ-1000')?.action, 'filter:A');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x18 }, 'DDJ-1000')?.action, 'filter:B');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x19 }, 'DDJ-1000')?.action, 'filter:C');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x1a }, 'DDJ-1000')?.action, 'filter:D');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x21 }, 'DDJ-1000')?.action, 'jog:A:side');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x22 }, 'DDJ-1000')?.action, 'jog:A:top');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x40 }, 'DDJ-1000')?.action, 'browse');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 4, number: 0x02 }, 'DDJ-1000')?.action, 'fxwet');
  assert.equal(defaultBindingFor({ type: 'cc', channel: 6, number: 0x18 }, 'DDJ-RB')?.action, 'filter:B');
});

test('unmapped messages return no binding, and labels are readable', () => {
  assert.equal(defaultBindingFor({ type: 'note', channel: 5, number: 0x11 }, 'DDJ-1000'), undefined);
  assert.equal(defaultBindingFor({ type: 'cc', channel: 0, number: 0x20 }, 'DDJ-1000'), undefined);
  assert.equal(actionName('hot:B:3'), 'Deck B hot cue 4');
  assert.equal(actionName('play:A'), 'Deck A play / pause');
  assert.equal(actionName('jog:A:top'), 'Deck A jog / scratch');
  assert.equal(midiMessageText({ type: 'cc', channel: 0, number: 11, value: 64, edge: 'cc' }), 'CC 11 · ch 1 · value 64');
  assert.equal(rawHex([0x90, 0x0b, 0x7f]), '90 0B 7F');
});

test('find the built-in binding for an action for the learn grid label', () => {
  assert.deepEqual(defaultBindingForAction('play:A', 'DDJ-1000'), { type: 'note', channel: 0, number: 11, action: 'play:A' });
  assert.equal(defaultBindingForAction('fader:B', 'DDJ-RB')?.number, 0x13);
  assert.equal(defaultBindingForAction('browse', 'DDJ-RB')?.number, 0x40);
});
