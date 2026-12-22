import assert from 'node:assert/strict';
import test from 'node:test';
import {
  connectStatus,
  controllerFromDriver,
  detectGearDevices,
  driverIsLive,
  driversFromLines,
  gearKey,
  looksLikeController,
  sameController,
  visibleGearNames,
} from './gearConnect.ts';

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

test('nothing plugged in tells you to connect a controller', () => {
  assert.match(connectStatus({ midi: [], devices: ['(Dev) DJ controller MIDI'], error: '' }), /controller/i);
  assert.match(connectStatus({ midi: [], devices: [], error: '' }), /No controller found/);
});

test('installed driver names parse Pioneer and other brands', () => {
  assert.equal(controllerFromDriver('DDJ-RB Driver'), 'DDJ-RB');
  assert.equal(controllerFromDriver('DDJ-1000 Driver'), 'DDJ-1000');
  assert.equal(controllerFromDriver('DDJ-1000SRT Driver'), 'DDJ-1000SRT');
  assert.equal(controllerFromDriver('Kontrol S4 Driver'), 'KONTROL S4');
  assert.equal(controllerFromDriver('rekordbox'), '');
});

test('driver rows keep version and publisher and drop anything that is not a controller', () => {
  assert.deepEqual(
    driversFromLines([
      'DDJ-RB Driver\t1.300\tPioneer DJ Corporation',
      'DDJ-RB Driver\t1.300\tPioneer DJ Corporation',
      'rekordbox\t7.0\tAlphaTheta Corporation',
      'DDJ-1000 Driver\t1.110\tAlphaTheta Corporation',
    ]),
    [
      { label: 'DDJ-RB Driver', version: '1.300', publisher: 'Pioneer DJ Corporation', controller: 'DDJ-RB' },
      { label: 'DDJ-1000 Driver', version: '1.110', publisher: 'AlphaTheta Corporation', controller: 'DDJ-1000' },
    ],
  );
});

test('a live MIDI or audio name matches the installed driver', () => {
  assert.equal(driverIsLive('DDJ-RB', ['DDJ-RB MIDI']), true);
  assert.equal(driverIsLive('DDJ-RB', ['Speakers (DDJ RB)']), true);
  assert.equal(driverIsLive('DDJ-1000', ['ddj1000srt']), true);
  assert.equal(driverIsLive('DDJ-RB', ['Pioneer DJ controller']), false);
  assert.equal(driverIsLive('', ['DDJ-RB']), false);
});

test('a plugged-in DDJ-RB connects through the installed driver', () => {
  const drivers = driversFromLines(['DDJ-RB Driver\t1.300\tPioneer DJ Corporation']);
  assert.equal(
    connectStatus({ midi: ['DDJ-RB MIDI'], devices: [], error: '', drivers }),
    'DDJ-RB connected through the DDJ-RB Driver.',
  );
});

test('a live DDJ-RB is detected as one controller with two decks', () => {
  const devices = detectGearDevices({
    midi: ['DDJ-RB MIDI'],
    devices: ['DDJ-RB', 'Speakers (Realtek)'],
    drivers: driversFromLines(['DDJ-RB Driver\t1.300\tPioneer DJ Corporation']),
  });
  assert.equal(devices.length, 1);
  assert.equal(devices[0].name, 'DDJ-RB');
  assert.equal(devices[0].kind, 'controller');
  assert.equal(devices[0].decks, 2);
  assert.equal(devices[0].live, true);
  assert.equal(devices[0].driver, 'DDJ-RB Driver');
});

test('driver, MIDI, and USB spellings merge and four-deck models keep four decks', () => {
  const devices = detectGearDevices({
    midi: ['DDJ-1000 MIDI'],
    devices: ['DDJ-1000', 'Pioneer DJ controller'],
    drivers: driversFromLines(['DDJ-1000 Driver\t1.110\tAlphaTheta Corporation']),
  });
  assert.equal(devices.length, 1);
  assert.equal(devices[0].decks, 4);
  assert.match(devices[0].name, /DDJ-1000/i);
});

test('non-controller audio and generic MIDI names are left out', () => {
  const devices = detectGearDevices({
    midi: ['Microsoft GS Wavetable Synth'],
    devices: ['USB Audio Device', 'Intel Smart Sound Technology'],
  });
  assert.deepEqual(devices, []);
});

test('a plugged-in USB controller with no MIDI port is detected but not live', () => {
  const devices = detectGearDevices({ midi: [], devices: ['DDJ-RB'] });
  assert.equal(devices.length, 1);
  assert.equal(devices[0].live, false);
  assert.equal(devices[0].midiLive, false);
});

test('a powered DDJ with a driver and USB audio but no Web MIDI port is not MIDI-live', () => {
  const devices = detectGearDevices({
    midi: [],
    devices: ['DDJ-RB', 'Speakers (DDJ-RB)'],
    drivers: driversFromLines(['DDJ-RB Driver\t1.300\tPioneer DJ Corporation']),
  });
  assert.equal(devices.length, 1);
  assert.equal(devices[0].live, true);
  assert.equal(devices[0].midiLive, false);
});

test('a DDJ with an open Web MIDI input is MIDI-live', () => {
  const devices = detectGearDevices({
    midi: ['DDJ-1000 MIDI'],
    devices: ['DDJ-1000'],
    drivers: driversFromLines(['DDJ-1000 Driver\t1.110\tAlphaTheta Corporation']),
  });
  assert.equal(devices.length, 1);
  assert.equal(devices[0].midiLive, true);
});

test('other common brands are detected', () => {
  const devices = detectGearDevices({
    midi: ['Denon DJ Prime 4 MIDI', 'Numark Mixtrack Pro MIDI', 'Traktor Kontrol S4'],
    devices: [],
  });
  const names = devices.map((item) => item.name.toLowerCase());
  assert.ok(names.some((name) => name.includes('prime 4')));
  assert.ok(names.some((name) => name.includes('mixtrack')));
  assert.ok(names.some((name) => name.includes('kontrol')));
  assert.equal(devices.find((item) => /kontrol/i.test(item.name))?.decks, 4);
});

test('remembered controller matching tolerates spelling differences', () => {
  assert.equal(gearKey('DDJ-RB MIDI'), 'ddjrbmidi');
  assert.equal(sameController('DDJ-RB', 'Pioneer DDJ RB'), true);
  assert.equal(sameController('DDJ-400', 'DDJ-RB'), false);
});

test('an installed driver with nothing plugged in is not a connection', () => {
  const drivers = driversFromLines([
    'DDJ-1000 Driver\t1.110\tAlphaTheta Corporation',
    'DDJ-RB Driver\t1.300\tPioneer DJ Corporation',
  ]);
  assert.equal(
    connectStatus({ midi: [], devices: [], error: '', drivers }),
    'DDJ-1000 Driver and DDJ-RB Driver are installed. Plug in the controller, then Connect again.',
  );
  assert.equal(
    connectStatus({ midi: [], devices: [], error: '', drivers: drivers.slice(1) }),
    'DDJ-RB Driver is installed. Plug in the controller, then Connect again.',
  );
});
