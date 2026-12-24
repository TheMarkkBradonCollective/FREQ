import { contextBridge, ipcRenderer } from 'electron';
import type { StreamConfig, StreamStatus } from './controllers/types';
import type { UpdateState } from '../../shared/updateState';

contextBridge.exposeInMainWorld('freqStream', {
  getSystemInfo: () => ipcRenderer.sendSync('freq:sys-info') as { cores: number; totalMemMB: number; lowEnd: boolean; platform: string },
  freqAnalysis: {
    get: (folder: string, relPath: string, size: number, mtimeMs: number) => ipcRenderer.invoke('freq:analysis-get', folder, relPath, size, mtimeMs),
    put: (folder: string, relPath: string, size: number, mtimeMs: number, data: unknown) => ipcRenderer.invoke('freq:analysis-put', folder, relPath, size, mtimeMs, data),
  },
  getDevices: (force?: boolean) => ipcRenderer.invoke('freq:get-devices', Boolean(force)),
  nativeAudio: {
    start: (request: unknown) => ipcRenderer.invoke('freq:native-audio-start', request),
    stop: () => ipcRenderer.invoke('freq:native-audio-stop'),
    status: () => ipcRenderer.invoke('freq:native-audio-status'),
    push: (chunk: ArrayBuffer) => ipcRenderer.send('freq:native-audio-pcm', chunk),
    subscribe: (cb: (status: unknown) => void) => {
      const handler = (_: unknown, status: unknown) => cb(status);
      ipcRenderer.on('freq:native-audio-status', handler);
      return () => ipcRenderer.removeListener('freq:native-audio-status', handler);
    },
  },
  getStreamStatus: () => ipcRenderer.invoke('freq:get-stream-status'),
  startStream: (config: StreamConfig) => ipcRenderer.invoke('freq:start-stream', config),
  stopStream: () => ipcRenderer.invoke('freq:stop-stream'),
  saveRecording: (data: ArrayBuffer | Uint8Array, suggestedName: string) => ipcRenderer.invoke('freq:save-recording', { data, suggestedName }),
  subscribeStreamStatus: (cb: (status: StreamStatus) => void) => {
    ipcRenderer.send('freq:subscribe-stream-status');
    const handler = (_: unknown, status: StreamStatus) => cb(status);
    ipcRenderer.on('freq:stream-status', handler);
    return () => ipcRenderer.removeListener('freq:stream-status', handler);
  },
  wifiShareStatus: () => ipcRenderer.invoke('freq:wifi-share-status'),
  startWifiShare: () => ipcRenderer.invoke('freq:start-wifi-share'),
  stopWifiShare: () => ipcRenderer.invoke('freq:stop-wifi-share'),
  pushPcm: (chunk: ArrayBuffer) => ipcRenderer.send('freq:pcm', chunk),
  liveState: () => ipcRenderer.invoke('freq:live-state'),
  liveAction: (action: Record<string, unknown>) => ipcRenderer.invoke('freq:live-action', action),
  openView: (view?: string) => ipcRenderer.invoke('freq:open-view', view),
  setRemoteKeepAlive: (active: boolean) => ipcRenderer.send('freq:remote-keepalive', Boolean(active)),
  showMainWindow: () => ipcRenderer.invoke('freq:show-main-window'),
  remoteStatus: () => ipcRenderer.invoke('freq:remote-status'),
  onWindowHidden: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on('freq:window-hidden', handler);
    return () => ipcRenderer.removeListener('freq:window-hidden', handler);
  },
  onWindowShown: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on('freq:window-shown', handler);
    return () => ipcRenderer.removeListener('freq:window-shown', handler);
  },
  freqLibrary: {
    pickFolder: () => ipcRenderer.invoke('freq:lib-pick-folder'),
    openFolder: (folder: string) => ipcRenderer.invoke('freq:lib-open-folder', folder),
    rescan: (folder: string) => ipcRenderer.invoke('freq:lib-rescan', folder),
    reconnect: (folder: string | null) => ipcRenderer.invoke('freq:lib-reconnect', folder),
    write: (folder: string, library: unknown) => ipcRenderer.invoke('freq:lib-write', folder, library),
    readFile: (folder: string, relPath: string) => ipcRenderer.invoke('freq:lib-read-file', folder, relPath),
  },
  onCallerPcm: (cb: (payload: { pcm: Uint8Array; rate: number; bus?: 'caller' | 'dj' | 'production' }) => void) => {
    const handler = (_: unknown, payload: { pcm: Uint8Array; rate: number; bus?: 'caller' | 'dj' | 'production' }) => cb(payload);
    ipcRenderer.on('freq:caller-pcm', handler);
    return () => ipcRenderer.removeListener('freq:caller-pcm', handler);
  },
  freqUpdater: {
    getState: () => ipcRenderer.invoke('freq:updater-get-state'),
    check: () => ipcRenderer.invoke('freq:updater-check'),
    install: () => ipcRenderer.invoke('freq:updater-install'),
    dismiss: () => ipcRenderer.invoke('freq:updater-dismiss'),
    dismissFailure: () => ipcRenderer.invoke('freq:updater-dismiss-failure'),
    setOnAir: (onAir: boolean) => ipcRenderer.send('freq:updater-on-air', Boolean(onAir)),
    openRelease: () => ipcRenderer.invoke('freq:updater-open-release'),
    subscribe: (cb: (state: UpdateState) => void) => {
      const handler = (_: unknown, state: UpdateState) => cb(state);
      ipcRenderer.on('freq:update-state', handler);
      return () => ipcRenderer.removeListener('freq:update-state', handler);
    },
  },
});
