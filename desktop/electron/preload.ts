import { contextBridge, ipcRenderer } from 'electron';
import type { StreamConfig, StreamStatus } from './controllers/types';

contextBridge.exposeInMainWorld('freqStream', {
  getDevices: () => ipcRenderer.invoke('freq:get-devices'),
  getStreamStatus: () => ipcRenderer.invoke('freq:get-stream-status'),
  startStream: (config: StreamConfig) => ipcRenderer.invoke('freq:start-stream', config),
  stopStream: () => ipcRenderer.invoke('freq:stop-stream'),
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
});
