export interface DesktopStreamConfig {
  audioDeviceName: string;
  icecastHost: string;
  icecastPort: number;
  mount: string;
  password: string;
  username: string;
  bitrateKbps: number;
  sampleRate: number;
}

export interface DesktopStreamStatus {
  state: 'idle' | 'starting' | 'live' | 'error' | 'stopping';
  startedAt?: number;
  error?: string;
  ffmpegLine?: string;
}

export interface DesktopDeviceSnapshot {
  audioDevices: { id: string; name: string }[];
  midiPorts: { id: number; name: string; input: boolean; output: boolean }[];
  detected: {
    profile: { id: string; name: string };
    matchedMidiPorts: string[];
    matchedAudioDevices: string[];
    confidence: string;
  }[];
  suggestedAudioDevice?: string;
  platform: string;
}

export interface WifiShareStatus {
  running: boolean;
  port: number;
  urls: string[];
  error?: string;
}

export interface FreqStreamBridge {
  getDevices: () => Promise<DesktopDeviceSnapshot>;
  getStreamStatus: () => Promise<DesktopStreamStatus>;
  startStream: (config: DesktopStreamConfig) => Promise<DesktopStreamStatus>;
  stopStream: () => Promise<DesktopStreamStatus>;
  subscribeStreamStatus: (cb: (status: DesktopStreamStatus) => void) => () => void;
  wifiShareStatus?: () => Promise<WifiShareStatus>;
  startWifiShare?: () => Promise<WifiShareStatus>;
  stopWifiShare?: () => Promise<WifiShareStatus>;
}

declare global {
  interface Window {
    freqStream?: FreqStreamBridge;
  }
}

/** True only inside the FREQ Stream desktop app (preload bridge). */
export function isDesktopHost(): boolean {
  return typeof window !== 'undefined' && typeof window.freqStream?.startStream === 'function';
}
