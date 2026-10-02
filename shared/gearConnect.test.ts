import assert from 'node:assert/strict';
import test from 'node:test';
import {
  connectStatus,
  controllerFromDriver,
  driverIsLive,
  driversFromLines,
  looksLikeController,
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
