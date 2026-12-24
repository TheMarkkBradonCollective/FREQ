import fs from 'fs';
import path from 'path';
import type {
  AudioInputDevice,
  AudioOutputDevice,
  ControllerProfile,
  DetectedController,
  MidiPortInfo,
} from './types';

function controllersDir(): string {
  const packaged = path.join(process.resourcesPath, 'controllers', 'profiles');
  if (fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, '..', '..', 'controllers', 'profiles');
}

export function loadProfiles(): ControllerProfile[] {
  const dir = controllersDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as ControllerProfile);
}

function scoreProfile(
  profile: ControllerProfile,
  midiPorts: MidiPortInfo[],
  audioDevices: AudioInputDevice[],
  audioOutputs: AudioOutputDevice[] = [],
): DetectedController | null {
  const midiNeedles = profile.match.midiPortSubstrings ?? [];
  const audioNeedles = [
    ...(profile.match.audioDeviceSubstrings ?? []),
    ...(profile.audioOutputs?.master ?? []),
    ...(profile.audioOutputs?.cue ?? []),
  ];
  const outputNeedles = [
    ...(profile.audioOutputs?.master ?? []),
    ...(profile.audioOutputs?.cue ?? []),
    ...(profile.match.audioDeviceSubstrings ?? []),
  ];

  const matchedMidiPorts = midiPorts
    .filter((p) =>
      midiNeedles.some((n) => p.name.toLowerCase().includes(n.toLowerCase())),
    )
    .map((p) => p.name);

  const matchedAudioDevices = audioDevices
    .filter((d) =>
      audioNeedles.some((n) => d.name.toLowerCase().includes(n.toLowerCase())),
    )
    .map((d) => d.name);

  const matchedAudioOutputs = audioOutputs
    .filter((d) =>
      outputNeedles.some((n) => d.name.toLowerCase().includes(n.toLowerCase())),
    )
    .map((d) => d.name);

  if (matchedMidiPorts.length === 0 && matchedAudioDevices.length === 0 && matchedAudioOutputs.length === 0) {
    return null;
  }

  let confidence: DetectedController['confidence'] = 'medium';
  if (matchedMidiPorts.length > 0 && (matchedAudioDevices.length > 0 || matchedAudioOutputs.length > 0)) {
    confidence = 'high';
  } else if (profile.id === 'generic-midi-controller') {
    confidence = 'generic';
  }

  return {
    profile,
    matchedMidiPorts,
    matchedAudioDevices,
    matchedAudioOutputs,
    confidence,
  };
}

export function detectControllers(
  midiPorts: MidiPortInfo[],
  audioDevices: AudioInputDevice[],
  audioOutputs: AudioOutputDevice[] = [],
): DetectedController[] {
  const profiles = loadProfiles();
  const detected = profiles
    .map((p) => scoreProfile(p, midiPorts, audioDevices, audioOutputs))
    .filter((d): d is DetectedController => d !== null);

  const matchedMidi = new Set(detected.flatMap((d) => d.matchedMidiPorts));
  const generic = profiles.find((p) => p.id === 'generic-dj-midi');
  if (generic) {
    for (const port of midiPorts) {
      if (matchedMidi.has(port.name)) continue;
      if (/ddj|pioneer|denon|numark|traktor|hercules|rane|dj controller|djcontrol|xone|mixon|omnis|vestax|gemini|american audio/i.test(port.name)) {
        detected.push({
          profile: generic,
          matchedMidiPorts: [port.name],
          matchedAudioDevices: [],
          confidence: 'generic',
        });
        matchedMidi.add(port.name);
      }
    }
  }

  detected.sort((a, b) => {
    const rank = { high: 0, medium: 1, generic: 2 };
    return rank[a.confidence] - rank[b.confidence];
  });

  return detected;
}

export function suggestAudioDevice(detected: DetectedController[]): string | undefined {
  for (const d of detected) {
    if (d.matchedAudioDevices[0]) return d.matchedAudioDevices[0];
  }
  return undefined;
}

/** Names of controller sound-card outputs seen in the Windows render list. */
export function suggestAudioOutputs(detected: DetectedController[]): string[] {
  const out: string[] = [];
  for (const d of detected) {
    for (const name of d.matchedAudioOutputs ?? []) {
      if (!out.includes(name)) out.push(name);
    }
  }
  return out;
}
