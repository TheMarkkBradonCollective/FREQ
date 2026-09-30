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
}

export interface DetectedController {
  profile: ControllerProfile;
  matchedMidiPorts: string[];
  matchedAudioDevices: string[];
  confidence: 'high' | 'medium' | 'generic';
}

export interface AudioInputDevice {
  id: string;
  name: string;
  isDefault?: boolean;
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
  sampleRate: number;
}

export interface StreamStatus {
  state: 'idle' | 'starting' | 'live' | 'error' | 'stopping';
  startedAt?: number;
  error?: string;
  ffmpegLine?: string;
}
