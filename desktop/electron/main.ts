import { app, BrowserWindow, ipcMain, session } from 'electron';
import fs from 'fs';
import path from 'path';
import ffmpegStatic from 'ffmpeg-static';
import { listAudioInputDevices } from './devices/audioDevices';
import { listMidiPorts } from './devices/midiDevices';
import {
  detectControllers,
  loadProfiles,
  suggestAudioDevice,
} from './controllers/registry';
import type { StreamConfig } from './controllers/types';
import {
  getStreamStatus,
  onStreamStatus,
  startStream,
  stopStream,
  writeStudioPcm,
} from './streaming/ffmpegStreamer';
import { startWifiShare, stopWifiShare, wifiShareStatus } from './sharing/wifiServer';
import { applyLiveAction, onCallerAudio, publicLiveShow } from './live/session';

onCallerAudio((pcm, rate) => {
  const payload = { pcm: new Uint8Array(pcm), rate };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('freq:caller-pcm', payload);
  }
});

function ffmpegPath(): string {
  if (ffmpegStatic) return ffmpegStatic;
  return 'ffmpeg';
}

function isDjApp() {
  if (process.env.FREQ_ROLE === 'dj') return true;
  const candidates = [
    path.join(process.resourcesPath, 'app-role.json'),
    path.join(__dirname, '../app-role.json'),
  ];
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { role?: string };
      if (parsed.role === 'dj') return true;
    } catch {
      /* studio build has no role file */
    }
  }
  return false;
}

function createWindow() {
  const dj = isDjApp();
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 640,
    title: dj ? 'FREQ DJ Studio' : 'FREQ Studio',
    backgroundColor: '#050505',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    win.loadURL(dj ? `${base}/dj.html` : base);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../dist', dj ? 'dj.html' : 'index.html'));
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture' || permission === 'videoCapture');
  });
  createWindow();
  if (!isDjApp()) {
    void startWifiShare().catch((err) => {
      console.error('WiFi share server failed:', err);
    });
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopStream();
  stopWifiShare();
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('freq:get-devices', async () => {
  const [audioDevices, midiPorts] = await Promise.all([
    listAudioInputDevices(ffmpegPath()),
    listMidiPorts(),
  ]);
  const detected = detectControllers(midiPorts, audioDevices);
  return {
    audioDevices,
    midiPorts,
    detected,
    suggestedAudioDevice: suggestAudioDevice(detected),
    profiles: loadProfiles(),
    platform: process.platform,
    ffmpegPath: ffmpegPath(),
  };
});

ipcMain.handle('freq:get-stream-status', () => getStreamStatus());

ipcMain.handle('freq:start-stream', (_evt, config: StreamConfig) => {
  startStream(ffmpegPath(), config);
  return getStreamStatus();
});

ipcMain.handle('freq:stop-stream', () => {
  stopStream();
  return getStreamStatus();
});

ipcMain.handle('freq:live-state', () => publicLiveShow());
ipcMain.handle('freq:live-action', (_evt, action: Record<string, unknown> & { type: string }) => {
  const result = applyLiveAction(action, true);
  return { ...result, show: publicLiveShow() };
});

ipcMain.on('freq:pcm', (_evt, chunk: ArrayBuffer) => {
  writeStudioPcm(Buffer.from(chunk));
});

ipcMain.handle('freq:wifi-share-status', () => wifiShareStatus());
ipcMain.handle('freq:start-wifi-share', () => startWifiShare());
ipcMain.handle('freq:stop-wifi-share', () => {
  stopWifiShare();
  return wifiShareStatus();
});

ipcMain.on('freq:subscribe-stream-status', (evt) => {
  const sender = evt.sender;
  const unsubscribe = onStreamStatus((status) => {
    if (!sender.isDestroyed()) sender.send('freq:stream-status', status);
  });
  sender.once('destroyed', unsubscribe);
});
