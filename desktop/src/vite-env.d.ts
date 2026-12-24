import type { StreamConfig, StreamStatus } from '../electron/controllers/types';
import type { PublicLiveShow } from '../../shared/liveShow';
import type { PortableLibrary } from '../../shared/libraryFile';
import type { UpdateState } from '../../shared/updateState';
import type { NativeAudioBackend, NativeAudioRequest, NativeAudioStatusInfo } from '../../shared/nativeAudioProtocol';

type UpdateInstallResult = { installed: boolean; blocked?: boolean; message?: string };

type MusicFolderOpened = {
  folder: string;
  hasLibrary: boolean;
  library: PortableLibrary;
  files: { path: string; name: string; size: number; mtimeMs: number }[];
  added: string[];
  missing: string[];
  created: boolean;
};

type MusicFolderReconnect = {
  folder: string | null;
  moved: boolean;
  library: PortableLibrary | null;
  files: { path: string; name: string; size: number; mtimeMs: number }[];
  notice: string;
  candidates: { folder: string; updatedAt: number; trackCount: number }[];
  error?: string;
};

type MusicFolderWrite = { ok: true; file: string } | { ok: false; error: string };
type MusicFolderRead = { data: Uint8Array } | { error: string };

interface DeviceSnapshot {
  audioDevices: { id: string; name: string }[];
  audioOutputs?: { id: string; name: string; isDefault?: boolean; source?: string }[];
  midiPorts: { id: number; name: string; input: boolean; output: boolean }[];
  drivers: { label: string; version: string; publisher: string }[];
  detected: {
    profile: { id: string; name: string; manufacturer?: string; audioHints?: string[] };
    matchedMidiPorts: string[];
    matchedAudioDevices: string[];
    matchedAudioOutputs?: string[];
    confidence: string;
  }[];
  suggestedAudioDevice?: string;
  nativeAudio?: NativeAudioBackend;
  profiles: { id: string; name: string }[];
  platform: string;
  ffmpegPath: string;
}

declare global {
  const __APP_VERSION__: string;
  interface Window {
    freqStream: {
      getSystemInfo?: () => { cores: number; totalMemMB: number; lowEnd: boolean; platform: string };
      freqAnalysis?: {
        get: (folder: string, relPath: string, size: number, mtimeMs: number) => Promise<unknown | null>;
        put: (folder: string, relPath: string, size: number, mtimeMs: number, data: unknown) => Promise<{ ok: boolean; error?: string }>;
      };
      getDevices: (force?: boolean) => Promise<DeviceSnapshot>;
      nativeAudio?: {
        start: (request: NativeAudioRequest) => Promise<NativeAudioStatusInfo>;
        stop: () => Promise<NativeAudioStatusInfo>;
        status: () => Promise<NativeAudioStatusInfo>;
        push: (chunk: ArrayBuffer) => void;
        subscribe: (cb: (status: NativeAudioStatusInfo) => void) => () => void;
      };
      getStreamStatus: () => Promise<StreamStatus>;
      startStream: (config: StreamConfig) => Promise<StreamStatus>;
      stopStream: () => Promise<StreamStatus>;
      saveRecording?: (data: ArrayBuffer | Uint8Array, suggestedName: string) => Promise<{ saved?: boolean; canceled?: boolean; path?: string; error?: string }>;
      subscribeStreamStatus: (cb: (status: StreamStatus) => void) => () => void;
      pushPcm?: (chunk: ArrayBuffer) => void;
      wifiShareStatus?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      startWifiShare?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      stopWifiShare?: () => Promise<{ running: boolean; port: number; urls: string[] }>;
      liveState?: () => Promise<PublicLiveShow>;
      liveAction?: (action: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; show?: PublicLiveShow }>;
      onCallerPcm?: (cb: (payload: { pcm: Uint8Array; rate: number; bus?: 'caller' | 'dj' | 'production' }) => void) => () => void;
      openView?: (view?: string) => Promise<void>;
      setRemoteKeepAlive?: (active: boolean) => void;
      showMainWindow?: () => Promise<boolean>;
      remoteStatus?: () => Promise<{ keepAlive: boolean; windowHidden: boolean }>;
      onWindowHidden?: (cb: () => void) => () => void;
      onWindowShown?: (cb: () => void) => () => void;
      freqLibrary?: {
        pickFolder: () => Promise<{ canceled: true } | { canceled: false; opened: MusicFolderOpened | { error: string } }>;
        openFolder: (folder: string) => Promise<MusicFolderOpened | { error: string }>;
        rescan: (folder: string) => Promise<MusicFolderOpened | { error: string }>;
        reconnect: (folder: string | null) => Promise<MusicFolderReconnect>;
        write: (folder: string, library: PortableLibrary) => Promise<MusicFolderWrite>;
        readFile: (folder: string, relPath: string) => Promise<MusicFolderRead>;
      };
    };
    freqUpdater?: {
      getState: () => Promise<UpdateState>;
      check: () => Promise<UpdateState>;
      install: () => Promise<UpdateInstallResult>;
      dismiss: () => Promise<UpdateState>;
      dismissFailure: () => Promise<UpdateState>;
      setOnAir: (onAir: boolean) => void;
      openRelease: () => Promise<void>;
      subscribe: (cb: (state: UpdateState) => void) => () => void;
    };
  }
  interface ImportMetaEnv {
    readonly VITE_FREQ_API_BASE?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

export {};
