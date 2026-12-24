export interface ControllerProfile {
  id: string;
  name: string;
  manufacturer?: string;
  match: {
    midiPortSubstrings?: string[];
    audioDeviceSubstrings?: string[];
    usbVendorId?: string;
  };
  audioHints?: string[];
  rekordboxCertified?: boolean;
  seratoCompatible?: boolean;
  /** Performance decks on this model. Omitted when one profile covers several models. */
  decks?: number;
  /** Match hints for the controller's own Windows render endpoints. */
  audioOutputs?: {
    master?: string[];
    cue?: string[];
  };
}

export interface DetectedController {
  profile: ControllerProfile;
  matchedMidiPorts: string[];
  matchedAudioDevices: string[];
  matchedAudioOutputs?: string[];
  confidence: 'high' | 'medium' | 'generic';
}

export interface AudioInputDevice {
  id: string;
  name: string;
  isDefault?: boolean;
}

export interface AudioOutputDevice {
  id: string;
  name: string;
  isDefault?: boolean;
  source?: 'windows';
}

export interface MidiPortInfo {
  id: number;
  name: string;
  manufacturer?: string;
  input: boolean;
  output: boolean;
}

export interface StreamConfig {
  /** studio = mix from decks and mic; device = DJ controller or sound card */
  source: 'studio' | 'device';
  audioDeviceName: string;
  icecastHost: string;
  icecastPort: number;
  mount: string;
  password: string;
  username: string;
  bitrateKbps: number;
  /** Output sample rate setting (44100 or 48000). */
  sampleRate: number;
  /** Sample rate of the PCM the renderer sends (AudioContext rate). Defaults to sampleRate. */
  captureRate?: number;
  /** Public relay ingest URL on the FREQ Worker, when signed in. */
  relayUrl?: string;
  relayToken?: string;
}

export interface StreamStatus {
  state: 'idle' | 'starting' | 'live' | 'reconnecting' | 'error' | 'stopping';
  startedAt?: number;
  error?: string;
  ffmpegLine?: string;
  /** True while the public relay upload is being reconnected after a drop. */
  relayDown?: boolean;
}
