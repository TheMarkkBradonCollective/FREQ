import { app, BrowserWindow, ipcMain, screen, session } from 'electron';
import fs from 'fs';
import path from 'path';
import ffmpegStatic from 'ffmpeg-static';
import { listAudioInputDevices } from './devices/audioDevices';
import { listInstalledDjDrivers } from './devices/djDrivers';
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

onCallerAudio((pcm, rate, bus) => {
  const payload = { pcm: new Uint8Array(pcm), rate, bus };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('freq:caller-pcm', payload);
  }
});

function ffmpegPath(): string {
  if (ffmpegStatic) return ffmpegStatic;
  return 'ffmpeg';
}

type DeskRole = 'host' | 'dj' | 'video' | 'production' | 'broadcast' | 'digital' | 'producer' | 'moderator';

function isDeskRole(value: string | undefined): value is DeskRole {
  return value === 'host' || value === 'dj' || value === 'video' || value === 'production' || value === 'broadcast' || value === 'digital' || value === 'producer' || value === 'moderator';
}

function appRole(): DeskRole {
  const fromEnv = process.env.FREQ_ROLE;
  if (isDeskRole(fromEnv)) return fromEnv;
  const candidates = [
    path.join(process.resourcesPath, 'app-role.json'),
    path.join(__dirname, '../app-role.json'),
  ];
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { role?: string };
      if (isDeskRole(parsed.role) && parsed.role !== 'host') return parsed.role;
    } catch {
      /* host build has no role file */
    }
  }
  return 'host';
}

let popoutWindow: BrowserWindow | null = null;

function loadStudio(win: BrowserWindow, query: Record<string, string>) {
  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    const params = new URLSearchParams(query).toString();
    void win.loadURL(params ? `${base}/?${params}` : base);
    return;
  }
  void win.loadFile(path.join(__dirname, '../dist', 'index.html'), { query });
}

function openPopoutWindow() {
  if (popoutWindow && !popoutWindow.isDestroyed()) {
    popoutWindow.focus();
    return;
  }
  const displays = screen.getAllDisplays();
  const current = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const other = displays.find((display) => display.id !== current.id) ?? current;
  const win = new BrowserWindow({
    x: other.workArea.x + 24,
    y: other.workArea.y + 24,
    width: Math.min(1440, Math.max(960, other.workArea.width - 48)),
    height: Math.min(900, Math.max(680, other.workArea.height - 48)),
    title: 'FREQ',
    backgroundColor: '#050505',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      enableBlinkFeatures: 'Midi',
    },
  });
  popoutWindow = win;
  win.on('closed', () => {
    if (popoutWindow === win) popoutWindow = null;
  });
  loadStudio(win, { mirror: '1' });
}

function createWindow() {
  const role = appRole();
  const title = role === 'dj' ? 'FREQ DJ Studio' : role === 'video' ? 'FREQ Video Studio' : role === 'production' ? 'FREQ Sound Studio' : role === 'broadcast' ? 'FREQ Broadcast Studio' : role === 'digital' ? 'FREQ Digital Studio' : role === 'producer' ? 'FREQ Producer Studio' : role === 'moderator' ? 'FREQ Moderation Studio' : 'FREQ Host Studio';
  const page = role === 'host' ? 'index.html' : `${role}.html`;
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    title,
    backgroundColor: '#050505',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      enableBlinkFeatures: 'Midi',
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    win.loadURL(role === 'host' ? base : `${base}/${page}`);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../dist', page));
  }
}

app.whenReady().then(() => {
  // Web MIDI is denied unless this check returns true, so a DDJ never appears.
  session.defaultSession.setPermissionCheckHandler(() => true);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'audioCapture', 'videoCapture', 'midi', 'midiSysex', 'display-capture'].includes(String(permission)));
  });
  createWindow();
  if (appRole() === 'host') {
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
  const [audioDevices, midiPorts, drivers] = await Promise.all([
    listAudioInputDevices(ffmpegPath()),
    listMidiPorts(),
    listInstalledDjDrivers(),
  ]);
  const detected = detectControllers(midiPorts, audioDevices);
  return {
    audioDevices,
    midiPorts,
    drivers,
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

ipcMain.handle('freq:open-view', () => {
  openPopoutWindow();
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
