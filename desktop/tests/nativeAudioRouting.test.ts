import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ROUTING_SETTINGS,
  ROUTE_AUTO,
  ROUTE_DEFAULT,
  type AudioOutputDevice,
  type AudioRoutingSettings,
} from '../src/audioRouting.ts';
import {
  DEFAULT_NATIVE_CHANNEL_MAP,
  channelMapForDevice,
  channelShortageReason,
  chooseNativeRoute,
  controllerModelId,
  nativeAudioRequest,
  parseNativeHelperLine,
  parseNativeListOutput,
  phonesJackNotice,
  resolveAudioRoute,
  wasapiModeNotice,
  type NativeAudioBackend,
  type NativeAudioDeviceInfo,
} from '../src/nativeAudioRouting.ts';

const device = (id: string, name: string, channels: number, exclusiveChannels = 0): NativeAudioDeviceInfo => ({
  id,
  name,
  channels,
  exclusiveChannels,
  rate: 48000,
});
const backend = (devices: NativeAudioDeviceInfo[], available = true, reason = ''): NativeAudioBackend => ({
  available,
  devices,
  ...(reason ? { reason } : {}),
});

const rb4 = device('rb-4ch', 'Speakers (DDJ-RB)', 4);
const rb2 = device('rb-2ch', 'Speakers (DDJ-RB)', 2);
const rbExclusive4 = device('rb-2ch-ex', 'Speakers (DDJ-RB)', 2, 4);
const ddj1000Four = device('dm-4ch', 'Speakers (DDJ-1000)', 4);
const ddj1000Two = device('dm-2ch', 'Speakers (DDJ-1000)', 2);

const laptop: AudioOutputDevice = { id: 'laptop-spk', label: 'Speakers (Realtek(R) Audio)', isDefault: true, selectable: true };
const laptopPhones: AudioOutputDevice = { id: 'laptop-hp', label: 'Headphones (Realtek(R) Audio)', selectable: true };
const rbStereo: AudioOutputDevice = { id: 'rb-main', label: 'Speakers (DDJ-RB)', selectable: true };
const dmStereo: AudioOutputDevice = { id: 'dm-main', label: 'Speakers (DDJ-1000)', selectable: true };
const dmPhones: AudioOutputDevice = { id: 'dm-phones', label: 'Headphones (DDJ-1000)', selectable: true };

function choose(
  controllerName: string,
  devices: NativeAudioDeviceInfo[],
  patch: Partial<AudioRoutingSettings> = {},
  available = true,
) {
  return chooseNativeRoute(
    { ...DEFAULT_ROUTING_SETTINGS, ...patch },
    { id: 'ddj', name: controllerName, tokens: [controllerName.toLowerCase()] },
    backend(devices, available),
  );
}

test('device channel mapping: master 1/2, cue 3/4 only on four or more channels', () => {
  assert.deepEqual(DEFAULT_NATIVE_CHANNEL_MAP, { master: [0, 1], cue: [2, 3], channels: 4 });

  const four = channelMapForDevice(rb4, 'shared');
  assert.deepEqual(four, { master: [0, 1], cue: [2, 3], channels: 4 });
  assert.deepEqual(channelMapForDevice(device('six', 'Audio (6ch)', 6), 'shared')?.cue, [2, 3]);

  // Two-channel endpoints cannot reach the PHONES jack in shared mode.
  assert.equal(channelMapForDevice(rb2, 'shared'), null);
  assert.equal(channelMapForDevice(ddj1000Two, 'shared'), null);

  // Exclusive mode can use 4 channels even when the shared mix is stereo.
  assert.equal(channelMapForDevice(rbExclusive4, 'shared'), null);
  assert.deepEqual(channelMapForDevice(rbExclusive4, 'exclusive'), { master: [0, 1], cue: [2, 3], channels: 4 });
  assert.equal(channelMapForDevice(rb2, 'exclusive'), null);
});

test('DDJ-RB and DDJ-1000 native routes open four-channel device and report channel shortage plainly', () => {
  const rb = choose('DDJ-RB', [rb4]);
  assert.equal(rb.active, true);
  assert.equal(rb.device?.id, 'rb-4ch');
  assert.deepEqual(rb.mapping?.cue, [2, 3]);
  assert.equal(rb.reason, '');
  assert.equal(phonesJackNotice(rb), '');

  const rbShort = choose('DDJ-RB', [rb2]);
  assert.equal(rbShort.active, false);
  assert.equal(rbShort.device?.id, 'rb-2ch');
  assert.match(rbShort.reason, /Windows reports 2 channels/i);
  assert.match(rbShort.reason, /Pioneer DDJ-RB driver/i);
  assert.match(rbShort.reason, /channels 3\/4/i);
  assert.match(phonesJackNotice(rbShort), /^Controller PHONES jack not available: /);

  const dmShort = choose('DDJ-1000', [ddj1000Two]);
  assert.equal(dmShort.active, false);
  assert.match(dmShort.reason, /Pioneer DDJ-1000 driver/i);

  // Exclusive request can open 4 channels where shared only lists 2.
  const exclusive = choose('DDJ-RB', [rbExclusive4], { wasapiMode: 'exclusive' });
  assert.equal(exclusive.active, true);
  assert.deepEqual(exclusive.mapping?.cue, [2, 3]);
  const sharedOnly = choose('DDJ-RB', [rbExclusive4], { wasapiMode: 'shared' });
  assert.equal(sharedOnly.active, false);
  assert.match(sharedOnly.reason, /set WASAPI mode to Exclusive/i);

  assert.equal(controllerModelId('Pioneer DDJ-1000'), 'ddj-1000');
  assert.equal(controllerModelId('DDJ-RB MIDI'), 'ddj-rb');
  assert.equal(controllerModelId('Xone:96'), '');

  const generic = channelShortageReason(null, device('x', 'USB Audio', 2), 'shared');
  assert.match(generic, /Install the controller driver/i);
});

test('native route stays idle and optional when switched off or manual outputs are selected', () => {
  const off = choose('DDJ-RB', [rb4], { nativeAudioEnabled: false });
  assert.equal(off.active, false);
  assert.equal(off.optional, true);
  assert.match(off.reason, /turned off/i);

  const manual = choose('DDJ-RB', [rb4], { masterTarget: 'laptop-hp', masterTargetName: 'Headphones' });
  assert.equal(manual.active, false);
  assert.equal(manual.optional, true);
  assert.match(manual.reason, /Manual Master or Cue output/i);

  const manualCue = choose('DDJ-RB', [rb4], { cueTarget: ROUTE_DEFAULT });
  assert.equal(manualCue.active, false);
  assert.match(manualCue.reason, /Manual Master or Cue output/i);

  // No controller at all: silent idle, no scary notice.
  const none = chooseNativeRoute(DEFAULT_ROUTING_SETTINGS, null, backend([rb4]));
  assert.equal(none.active, false);
  assert.equal(none.reason, '');
});

test('native route reports backend missing, no matching endpoint and failed helper cleanly', () => {
  const noHelper = choose('DDJ-RB', [], {}, false);
  assert.equal(noHelper.active, false);
  assert.match(noHelper.reason, /not present|helper/i);
  assert.equal(noHelper.optional, false);

  const wrongDevice = choose('DDJ-RB', [ddj1000Four, device('laptop', 'Speakers (Realtek)', 2)]);
  assert.equal(wrongDevice.active, false);
  assert.match(wrongDevice.reason, /No active Windows render endpoint for .*DDJ-RB/i);
  assert.match(wrongDevice.reason, /press Refresh/i);

  const failedBackend: NativeAudioBackend = {
    available: false,
    reason: 'WASAPI exclusive was refused and shared does not expose four channels.',
    devices: [rb4],
  };
  const failed = chooseNativeRoute(DEFAULT_ROUTING_SETTINGS, { id: 'ddj', name: 'DDJ-RB', tokens: ['ddj-rb'] }, failedBackend);
  assert.equal(failed.active, false);
  assert.match(failed.reason, /WASAPI exclusive was refused/);
});

test('resolveAudioRoute: native active labels master 1/2 and PHONES 3/4 while keeping stereo resolution', () => {
  const devices = [laptop, laptopPhones, rbStereo];
  const result = resolveAudioRoute(DEFAULT_ROUTING_SETTINGS, devices, 'DDJ-RB MIDI', [], backend([rb4]));
  assert.equal(result.plan.active, true);
  assert.equal(result.stereo.masterId, 'rb-main', 'stereo fallback resolution is still computed');
  assert.equal(result.stereo.cueId, 'laptop-spk');
  assert.equal(result.resolution.native, true);
  assert.equal(result.resolution.masterSource, 'native');
  assert.equal(result.resolution.cueSource, 'native');
  assert.equal(result.resolution.masterId, 'native:rb-4ch');
  assert.equal(result.resolution.cueId, 'native:rb-4ch');
  assert.match(result.resolution.masterLabel, /DDJ-RB main outputs \(channels 1\/2\)/);
  assert.match(result.resolution.cueLabel, /DDJ-RB PHONES jack \(channels 3\/4\)/);
  assert.equal(result.resolution.outputsSeparate, true);
  assert.equal(result.resolution.phoneReason, '');
  assert.deepEqual(result.resolution.fallback, {});
  assert.match(result.resolution.status, /PHONES jack on native WASAPI/i);
  assert.equal(result.resolution.controllerSoundCard, true);
});

test('resolveAudioRoute: clean fallback to 1.4.17 stereo path with one plain phones-jack line', () => {
  // DDJ-RB with a 2-channel shared endpoint: master -> controller, cue -> second stereo output.
  const devices = [laptop, laptopPhones, rbStereo];
  const twoChannel = resolveAudioRoute(DEFAULT_ROUTING_SETTINGS, devices, 'DDJ-RB MIDI', [], backend([rb2]));
  assert.equal(twoChannel.plan.active, false);
  assert.notEqual(twoChannel.resolution.native, true);
  assert.equal(twoChannel.resolution.masterId, 'rb-main');
  assert.equal(twoChannel.resolution.masterSource, 'auto');
  assert.equal(twoChannel.resolution.cueId, 'laptop-spk');
  assert.equal(twoChannel.resolution.masterLabel, 'Speakers (DDJ-RB)');
  assert.deepEqual(twoChannel.resolution.fallback, {});
  assert.ok(twoChannel.resolution.phoneReason);
  assert.match(twoChannel.resolution.phoneReason!, /^Controller PHONES jack not available: .*DDJ-RB driver/i);
  assert.equal(twoChannel.resolution.status, twoChannel.resolution.phoneReason);
  assert.ok(twoChannel.resolution.notices.includes(twoChannel.resolution.phoneReason!));

  // Helper missing / build problem (browser or broken build): same stereo behaviour, plain reason.
  const noBackend = resolveAudioRoute(
    DEFAULT_ROUTING_SETTINGS,
    [laptop, laptopPhones, rbStereo],
    'DDJ-RB MIDI',
    [],
    { available: false, reason: 'The native WASAPI helper (freq-wasapi.exe) is not in this build.', devices: [] },
  );
  assert.equal(noBackend.resolution.native, undefined);
  assert.equal(noBackend.resolution.masterId, 'rb-main');
  assert.equal(noBackend.resolution.cueId, 'laptop-spk');
  assert.match(noBackend.resolution.phoneReason || '', /helper \(freq-wasapi\.exe\) is not in this build/);
  assert.equal(noBackend.resolution.status, noBackend.resolution.phoneReason);

  // DDJ-1000 two-channel plus a separate Windows headphone endpoint: cue stays on that stereo endpoint.
  const dm = resolveAudioRoute(DEFAULT_ROUTING_SETTINGS, [laptop, dmStereo, dmPhones], 'DDJ-1000 MIDI', [], backend([ddj1000Two]));
  assert.notEqual(dm.resolution.native, true);
  assert.equal(dm.resolution.masterId, 'dm-main');
  assert.equal(dm.resolution.cueId, 'dm-phones');
  assert.match(dm.resolution.phoneReason || '', /DDJ-1000 driver/i);

  // Manual output picks always use the stereo path even when a 4-channel device exists.
  const manual = resolveAudioRoute(
    { ...DEFAULT_ROUTING_SETTINGS, masterTarget: 'laptop-hp', masterTargetName: 'Headphones (Realtek(R) Audio)' },
    [laptop, laptopPhones, rbStereo],
    'DDJ-RB MIDI',
    [],
    backend([rb4]),
  );
  assert.equal(manual.plan.active, false);
  assert.equal(manual.resolution.native, undefined);
  assert.equal(manual.resolution.masterId, 'laptop-hp');
  assert.match(manual.resolution.phoneReason || '', /Manual Master or Cue output/i);

  // DDJ-1000 with a four-channel endpoint uses native channels 1/2 and 3/4.
  const dmNative = resolveAudioRoute(DEFAULT_ROUTING_SETTINGS, [laptop, dmStereo, dmPhones], 'DDJ-1000 MIDI', [], backend([ddj1000Four]));
  assert.equal(dmNative.resolution.native, true);
  assert.match(dmNative.resolution.cueLabel, /DDJ-1000 PHONES jack \(channels 3\/4\)/);
  assert.equal(dmNative.resolution.phoneReason, '');
});

test('WASAPI mode exposure: requested exclusive that opens shared says so plainly', () => {
  assert.match(wasapiModeNotice('exclusive', 'shared'), /exclusive was not allowed/i);
  assert.match(wasapiModeNotice('exclusive', 'shared'), /shared mode/i);
  assert.match(wasapiModeNotice('exclusive', 'exclusive'), /exclusive mode is active/i);
  assert.match(wasapiModeNotice('shared', 'shared'), /shared mode is active/i);
  assert.equal(
    wasapiModeNotice('exclusive', 'shared', 'Device note.'),
    'Device note.',
  );
  assert.equal(wasapiModeNotice('shared', ''), '');
});

test('native request carries the selected mode, buffer, sample rate and zero-based channel pairs', () => {
  const plan = choose('DDJ-RB', [rb4], { wasapiMode: 'exclusive', bufferSize: 1024 });
  const request = nativeAudioRequest(plan, { wasapiMode: 'exclusive', bufferSize: 1024 }, 44100);
  assert.deepEqual(request, {
    deviceId: 'rb-4ch',
    deviceName: 'Speakers (DDJ-RB)',
    masterChannels: [0, 1],
    cueChannels: [2, 3],
    mode: 'exclusive',
    bufferSize: 1024,
    sampleRate: 44100,
  });
  assert.equal(nativeAudioRequest({ ...plan, active: false }, DEFAULT_ROUTING_SETTINGS), null);
});

test('helper JSON protocol parses devices, ready, errors and tolerates noise', () => {
  const deviceLine = '{"type":"device","id":"{0.0.0.00000000}.{abc}","name":"Speakers (DDJ-RB)","channels":4,"rate":48000,"exclusiveChannels":4,"isDefault":false}';
  const parsedDevice = parseNativeHelperLine(deviceLine);
  assert.equal(parsedDevice?.type, 'device');
  if (parsedDevice?.type === 'device') {
    assert.equal(parsedDevice.name, 'Speakers (DDJ-RB)');
    assert.equal(parsedDevice.channels, 4);
    assert.equal(parsedDevice.exclusiveChannels, 4);
    assert.equal(parsedDevice.isDefault, undefined);
  }
  assert.equal(parseNativeHelperLine('not json'), null);
  assert.equal(parseNativeHelperLine('{"type":"device","id":"x"}'), null, 'device needs a name and channels');
  assert.equal(parseNativeHelperLine('{"type":"unknown"}'), null);

  const ready = parseNativeHelperLine('{"type":"ready","deviceId":"rb","deviceName":"Speakers (DDJ-RB)","mode":"shared","channels":4,"bufferFrames":1024,"note":"exclusive refused"}');
  assert.equal(ready?.type, 'ready');
  if (ready?.type === 'ready') {
    assert.equal(ready.mode, 'shared');
    assert.equal(ready.channels, 4);
    assert.equal(ready.bufferFrames, 1024);
    assert.equal(ready.note, 'exclusive refused');
  }
  const error = parseNativeHelperLine('{"type":"error","code":"format","message":"Need the Pioneer driver."}');
  assert.equal(error?.type, 'error');
  if (error?.type === 'error') assert.match(error.message || '', /Pioneer driver/);
  const version = parseNativeHelperLine('{"type":"version","version":"1.0.0","backend":"wasapi","channels":4}');
  assert.equal(version?.type, 'version');

  const listed = parseNativeListOutput([
    'chatter on stdout',
    deviceLine,
    '{"type":"device","id":"hp","name":"Headphones (DDJ-1000)","channels":2,"rate":44100,"isDefault":true}',
    '{"type":"list","ok":true,"count":2}',
  ].join('\r\n'));
  assert.equal(listed.error, '');
  assert.equal(listed.devices.length, 2);
  assert.equal(listed.devices[1].rate, 44100);
  assert.equal(listed.devices[1].isDefault, true);
  assert.equal(listed.devices[1].exclusiveChannels, undefined);

  const failed = parseNativeListOutput('{"type":"error","message":"Could not open Windows audio."}\n');
  assert.equal(failed.devices.length, 0);
  assert.equal(failed.error, 'Could not open Windows audio.');
  assert.equal(parseNativeListOutput('').error, '');
});
