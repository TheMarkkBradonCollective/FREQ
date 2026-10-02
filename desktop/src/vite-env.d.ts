import type { StreamConfig, StreamStatus } from '../electron/controllers/types';
import type { PublicLiveShow } from '../../shared/liveShow';

interface DeviceSnapshot {
  audioDevices: { id: string; name: string }[];
  midiPorts: { id: number; name: string; input: boolean; output: boolean }[];
  drivers: { label: string; version: string; publisher: string }[];
  detected: {
    profile: { id: string; name: string; manufacturer?: string; audioHints?: string[] };
    matchedMidiPorts: string[];
    matchedAudioDevices: string[];
    confidence: string;
  }[];
  suggestedAudioDevice?: string;
  profiles: { id: string; name: string }[];
  platform: string;
  ffmpegPath: string;
}

declare global {
  const __APP_VERSION__: string;
  interface Window {
    freqStream: {
      getDevices: () => Promise<DeviceSnapshot>;
      getStreamStatus: () => Promise<StreamStatus>;
      startStream: (config: StreamConfig) => Promise<StreamStatus>;
      stopStream: () => Promise<StreamStatus>;
      subscribeStreamStatus: (cb: (status: StreamStatus) => void) => () => void;
      pushPcm?: (chunk: ArrayBuffer) => void;
      wifiShareStatus?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      startWifiShare?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      stopWifiShare?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      liveState?: () => Promise<PublicLiveShow>;
      liveAction?: (action: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; show?: PublicLiveShow }>;
      onCallerPcm?: (cb: (payload: { pcm: Uint8Array; rate: number; bus?: 'caller' | 'dj' | 'video' | 'production' }) => void) => () => void;
      openView?: (view?: string) => Promise<void>;
    };
  }
}

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

export {};
