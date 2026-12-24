import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, powerSaveBlocker, screen, session, Tray } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ffmpegStatic from 'ffmpeg-static';
import { resolveBinaryPath } from './binaries';
import { getNativeAudioStatus, listNativeAudio, onNativeAudioStatus, pushNativeAudioPcm, startNativeAudio, stopNativeAudio } from './nativeAudio';
import { listAudioInputDevices } from './devices/audioDevices';
import { listAudioOutputDevices } from './devices/audioOutputs';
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
import type { AudioInputDevice, AudioOutputDevice, MidiPortInfo, DetectedController, ControllerProfile } from './controllers/types';
import { startWifiShare, stopWifiShare, wifiShareStatus } from './sharing/wifiServer';
import { applyLiveAction, onCallerAudio, publicLiveShow } from './live/session';
import {
  openFolderAt,
  readAudioFile,
  reconnectLibrary,
  rescanFolderAt,
  writeLibrarySafe,
} from './portableStore';
import { startUpdater, stopUpdater } from './updater/updater';
import { readAnalysisCacheAsync, writeAnalysisCacheAsync } from './analysisCache';

// Studio is a live desk. Keep the renderer at full speed while another app has
// focus or the window is minimized, so Web MIDI controls, deck timers and lights
// keep running. Windows native occlusion can also slow hidden windows.
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

onCallerAudio((pcm, rate, bus) => {
  const payload = { pcm: new Uint8Array(pcm), rate, bus };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('freq:caller-pcm', payload);
  }
});

// Packaged apps must run FFmpeg from app.asar.unpacked, not from inside app.asar.
const FFMPEG_PATH = resolveBinaryPath(ffmpegStatic ?? 'ffmpeg');
console.log('[freq] FFmpeg path:', FFMPEG_PATH);

function ffmpegPath(): string {
  return FFMPEG_PATH;
}

// ---------------------------------------------------------------- device snapshot
// Enumeration on Windows spawns FFmpeg (DirectShow) and PowerShell (MIDI + drivers).
// Those can take seconds with a DDJ-RB plugged in, so results are cached here and
// the renderer gets the cache at once. Only a manual Rescan or a long TTL refreshes.
type DeviceSnapshot = {
  audioDevices: AudioInputDevice[];
  audioOutputs: AudioOutputDevice[];
  midiPorts: MidiPortInfo[];
  drivers: InstalledDriver[];
  detected: DetectedController[];
  suggestedAudioDevice: string | undefined;
  nativeAudio: { available: boolean; reason?: string; devices: { id: string; name: string; channels: number; exclusiveChannels?: number; rate?: number; isDefault?: boolean }[] };
  profiles: ControllerProfile[];
  platform: NodeJS.Platform;
  ffmpegPath: string;
};
type InstalledDriver = { label: string; version: string; publisher: string };
type Cached<T> = { at: number; value: T };
const AUDIO_TTL_MS = 60_000;
const MIDI_TTL_MS = 60_000;
const DRIVER_TTL_MS = 5 * 60_000;
let audioLayer: Cached<AudioInputDevice[]> | null = null;
let audioOutputLayer: Cached<AudioOutputDevice[]> | null = null;
let midiLayer: Cached<MidiPortInfo[]> | null = null;
let driverLayer: Cached<InstalledDriver[]> | null = null;
let deviceSnapshot: DeviceSnapshot | null = null;
let deviceSnapshotAt = 0;
let deviceRefresh: Promise<DeviceSnapshot> | null = null;

async function refreshDevices(force: boolean): Promise<DeviceSnapshot> {
  if (deviceRefresh) return deviceRefresh;
  const now = Date.now();
  const needAudio = force || !audioLayer || now - audioLayer.at > AUDIO_TTL_MS;
  const needOutputs = force || !audioOutputLayer || now - audioOutputLayer.at > AUDIO_TTL_MS;
  const needMidi = force || !midiLayer || now - midiLayer.at > MIDI_TTL_MS;
  const needDrivers = force || !driverLayer || now - driverLayer.at > DRIVER_TTL_MS;
  if (!needAudio && !needOutputs && !needMidi && !needDrivers && deviceSnapshot) return deviceSnapshot;
  deviceRefresh = (async () => {
    const [audio, outputs, midi, drivers, nativeAudio] = await Promise.all([
      needAudio
        ? listAudioInputDevices(ffmpegPath()).then((value) => { audioLayer = { at: Date.now(), value }; return value; }).catch(() => audioLayer?.value ?? [])
        : Promise.resolve(audioLayer?.value ?? []),
      needOutputs
        ? listAudioOutputDevices().then((value) => { audioOutputLayer = { at: Date.now(), value }; return value; }).catch(() => audioOutputLayer?.value ?? [])
        : Promise.resolve(audioOutputLayer?.value ?? []),
      needMidi
        ? listMidiPorts().then((value) => { midiLayer = { at: Date.now(), value }; return value; }).catch(() => midiLayer?.value ?? [])
        : Promise.resolve(midiLayer?.value ?? []),
      needDrivers
        ? listInstalledDjDrivers().then((value) => { driverLayer = { at: Date.now(), value }; return value; }).catch(() => driverLayer?.value ?? [])
        : Promise.resolve(driverLayer?.value ?? []),
      listNativeAudio(force).catch((err) => ({
        available: false,
        reason: `The native WASAPI helper could not be checked: ${err instanceof Error ? err.message : String(err)}`,
        devices: [],
      })),
    ]);
    const detected = detectControllers(midi, audio, outputs);
    deviceSnapshot = {
      audioDevices: audio,
      audioOutputs: outputs,
      midiPorts: midi,
      drivers,
      detected,
      suggestedAudioDevice: suggestAudioDevice(detected),
      nativeAudio,
      profiles: loadProfiles(),
      platform: process.platform,
      ffmpegPath: ffmpegPath(),
    };
    deviceSnapshotAt = Date.now();
    return deviceSnapshot;
  })().finally(() => {
    deviceRefresh = null;
  });
  return deviceRefresh;
}

/** Cached device snapshot. Never blocks on slow Windows enumeration when a cache exists. */
async function getDeviceSnapshot(force = false): Promise<DeviceSnapshot> {
  if (deviceSnapshot && !force) {
    // Refresh stale data in the background; the caller gets the last good copy now.
    if (Date.now() - deviceSnapshotAt > 30_000 && !deviceRefresh) {
      void refreshDevices(false).catch(() => undefined);
    }
    return deviceSnapshot;
  }
  return refreshDevices(force);
}

// ---------------------------------------------------------------- keep the PC awake
// A live show must not be cut off by the screen or PC going to sleep.
let powerSaveId: number | null = null;
function syncPowerSave(state: string) {
  const onAir = state === 'starting' || state === 'live' || state === 'stopping';
  try {
    if (onAir && powerSaveId === null) {
      powerSaveId = powerSaveBlocker.start('prevent-display-sleep');
      console.log('[freq] Power save blocker on: PC stays awake during the show.');
    } else if (!onAir && powerSaveId !== null) {
      if (powerSaveBlocker.isStarted(powerSaveId)) powerSaveBlocker.stop(powerSaveId);
      powerSaveId = null;
      console.log('[freq] Power save blocker off.');
    }
  } catch (err) {
    console.error('[freq] Power save blocker failed:', err instanceof Error ? err.message : String(err));
  }
}
onStreamStatus((status) => syncPowerSave(status.state));

let popoutWindow: BrowserWindow | null = null;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let remoteKeepAlive = false;

function syncTray() {
  if (!tray) return;
  tray.setToolTip(remoteKeepAlive
    ? 'FREQ Studio — still on air in the background for co-hosts'
    : 'FREQ Studio');
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
  if (!mainWindow.isDestroyed()) mainWindow.webContents.send('freq:window-shown');
}

/** Keep a tray icon so the owner can reopen or quit after the window is hidden for co-hosts. */
function ensureTray() {
  if (tray) return;
  try {
    const file = studioWindowIcon();
    if (!file) return;
    const image = nativeImage.createFromPath(file);
    if (image.isEmpty()) return;
    tray = new Tray(image.resize({ width: 16, height: 16 }));
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open FREQ Studio', click: () => showMainWindow() },
      { type: 'separator' },
      { label: 'Quit FREQ Studio (stops the show)', click: () => { isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    syncTray();
  } catch (err) {
    console.error('[freq] Tray unavailable:', err instanceof Error ? err.message : String(err));
  }
}

function announceBackgroundStudio() {
  const title = 'FREQ Studio is still on air';
  const body = 'The Studio window is closed. The stream and co-host controls keep running in the background. Use the tray icon to open Studio or quit.';
  console.log('[freq] Studio window hidden while co-hosts are active; running in background.');
  try {
    if (process.platform === 'win32' && tray?.displayBalloon) {
      tray.displayBalloon({ title, content: body });
      return;
    }
    if (Notification.isSupported()) new Notification({ title, body }).show();
  } catch { /* notifications can be disabled by the OS */ }
}

/** FREQ 1.4.7 black/faded-green icon for the window and taskbar (matches the exe icon). */
function studioWindowIcon(): string | undefined {
  const file = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'build', 'icon.ico');
  return fs.existsSync(file) ? file : undefined;
}

function loadStudio(win: BrowserWindow, query: Record<string, string>) {
  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    const params = new URLSearchParams(query).toString();
    void win.loadURL(params ? `${base}/?${params}` : base);
    return;
  }
  void win.loadFile(path.join(__dirname, '../dist', 'index.html'), { query });
}

function openPopoutWindow(screenId?: string) {
  if (popoutWindow && !popoutWindow.isDestroyed()) {
    popoutWindow.focus();
    return;
  }
  const displays = screen.getAllDisplays();
  const current = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const other = displays.find((display) => display.id !== current.id) ?? current;
  const win = new BrowserWindow({
    x: other.workArea.x,
    y: other.workArea.y,
    width: other.workArea.width,
    height: other.workArea.height,
    title: 'FREQ',
    icon: studioWindowIcon(),
    backgroundColor: '#080a08',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      enableBlinkFeatures: 'Midi',
      backgroundThrottling: false,
    },
  });
  popoutWindow = win;
  win.on('closed', () => {
    if (popoutWindow === win) popoutWindow = null;
  });
  const query: Record<string, string> = { mirror: '1' };
  if (screenId) query.screen = screenId;
  loadStudio(win, query);
}

function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showMainWindow();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    minWidth: 800,
    minHeight: 520,
    fullscreen: true,
    show: false,
    title: 'FREQ Studio',
    icon: studioWindowIcon(),
    backgroundColor: '#080a08',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      enableBlinkFeatures: 'Midi',
      backgroundThrottling: false,
    },
  });
  mainWindow = win;
  win.webContents.setBackgroundThrottling(false);
  // If co-hosts are on, closing the Studio window hides it to the tray instead of
  // stopping the stream. Quit from the tray menu (or close with no co-hosts) still quits.
  win.on('close', (event) => {
    if (isQuitting || !remoteKeepAlive) return;
    event.preventDefault();
    ensureTray();
    win.hide();
    if (!win.isDestroyed()) win.webContents.send('freq:window-hidden');
    announceBackgroundStudio();
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  // F11 toggles full screen if the producer wants a windowed view.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    win.loadURL(base);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../dist', 'index.html'));
  }
  win.once('ready-to-show', () => {
    if (!win.isFullScreen()) win.setFullScreen(true);
    win.show();
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  stopNativeAudio(true);
});

app.whenReady().then(() => {
  // Web MIDI is denied unless this check returns true, so a DDJ never appears.
  session.defaultSession.setPermissionCheckHandler(() => true);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'audioCapture', 'midi', 'midiSysex', 'speaker-selection'].includes(String(permission)));
  });
  onNativeAudioStatus((next) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('freq:native-audio-status', next);
    }
  });
  createWindow();
  // Auto-update checks after the window is ready and again every 3 hours.
  // This never blocks start and stays quiet when there is no network.
  startUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopUpdater();
  stopNativeAudio(true);
  stopStream();
  stopWifiShare();
  syncPowerSave('idle');
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('freq:get-devices', (_evt, force?: boolean) => getDeviceSnapshot(Boolean(force)));

ipcMain.handle('freq:native-audio-start', (_evt, request: Parameters<typeof startNativeAudio>[0]) => startNativeAudio(request));
ipcMain.handle('freq:native-audio-stop', () => {
  stopNativeAudio();
  return getNativeAudioStatus();
});
ipcMain.handle('freq:native-audio-status', () => getNativeAudioStatus());
ipcMain.on('freq:native-audio-pcm', (_evt, chunk: ArrayBuffer) => {
  pushNativeAudioPcm(Buffer.from(chunk));
});

ipcMain.handle('freq:lib-pick-folder', async () => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const picked = win
    ? await dialog.showOpenDialog(win, {
        title: 'Choose the folder that holds your songs',
        buttonLabel: 'Use this folder',
        properties: ['openDirectory'],
      })
    : await dialog.showOpenDialog({
        title: 'Choose the folder that holds your songs',
        buttonLabel: 'Use this folder',
        properties: ['openDirectory'],
      });
  if (picked.canceled || !picked.filePaths[0]) return { canceled: true as const };
  const opened = openFolderAt(picked.filePaths[0]);
  return { canceled: false as const, opened };
});

ipcMain.handle('freq:lib-open-folder', (_evt, folder: string) => openFolderAt(String(folder || '')));
ipcMain.handle('freq:lib-rescan', (_evt, folder: string) => rescanFolderAt(String(folder || '')));
ipcMain.handle('freq:lib-reconnect', (_evt, folder: string | null) => reconnectLibrary(typeof folder === 'string' && folder ? folder : null));
ipcMain.handle('freq:lib-write', (_evt, folder: string, library: unknown) => writeLibrarySafe(String(folder || ''), library));
ipcMain.handle('freq:lib-read-file', (_evt, folder: string, relPath: string) => {
  const result = readAudioFile(String(folder || ''), String(relPath || ''));
  if ('error' in result) return result;
  return { data: new Uint8Array(result.data) };
});

ipcMain.handle('freq:analysis-get', (_evt, folder: string, relPath: string, size: number, mtimeMs: number) => (
  readAnalysisCacheAsync({ folder: String(folder || ''), relPath: String(relPath || ''), size: Number(size) || 0, mtimeMs: Number(mtimeMs) || 0 })
));
ipcMain.handle('freq:analysis-put', (_evt, folder: string, relPath: string, size: number, mtimeMs: number, data: unknown) => (
  writeAnalysisCacheAsync({ folder: String(folder || ''), relPath: String(relPath || ''), size: Number(size) || 0, mtimeMs: Number(mtimeMs) || 0 }, data)
));
ipcMain.on('freq:sys-info', (event) => {
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const totalMemMB = Math.round(os.totalmem() / (1024 * 1024));
  event.returnValue = { cores, totalMemMB, lowEnd: cores <= 2 || totalMemMB <= 4300, platform: process.platform };
});

ipcMain.handle('freq:get-stream-status', () => getStreamStatus());

ipcMain.handle('freq:start-stream', (_evt, config: StreamConfig) => {
  try {
    startStream(ffmpegPath(), config);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[freq] Go Live failed to start:', detail, err);
    return {
      ...getStreamStatus(),
      state: 'error' as const,
      error: `Go Live failed: ${detail}`,
    };
  }
  return getStreamStatus();
});

ipcMain.handle('freq:stop-stream', () => {
  stopStream();
  return getStreamStatus();
});

// FREQ 1.4.19: save a recorded practice mix to a local file. No internet needed.
ipcMain.handle('freq:save-recording', async (_evt, payload: { data?: ArrayBuffer | Uint8Array; suggestedName?: string }) => {
  try {
    const rawName = String(payload?.suggestedName || 'FREQ-practice.webm');
    const safeName = path.basename(rawName).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 120) || 'FREQ-practice.webm';
    const bytes = payload?.data instanceof Uint8Array
      ? payload.data
      : payload?.data instanceof ArrayBuffer
        ? new Uint8Array(payload.data)
        : null;
    if (!bytes || !bytes.byteLength) return { saved: false, error: 'The recording was empty.' };
    const options = {
      title: 'Save practice mix',
      buttonLabel: 'Save recording',
      defaultPath: path.join(app.getPath('music') || app.getPath('downloads'), safeName),
      filters: [{ name: 'WebM audio', extensions: ['webm'] }],
    };
    const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (picked.canceled || !picked.filePath) return { saved: false, canceled: true };
    await fs.promises.writeFile(picked.filePath, Buffer.from(bytes));
    return { saved: true, path: picked.filePath };
  } catch (err) {
    return { saved: false, error: err instanceof Error ? err.message : 'Could not save the recording.' };
  }
});

ipcMain.handle('freq:live-state', () => publicLiveShow());
ipcMain.handle('freq:live-action', (_evt, action: Record<string, unknown> & { type: string }) => {
  const result = applyLiveAction(action, true);
  return { ...result, show: publicLiveShow() };
});

ipcMain.on('freq:pcm', (_evt, chunk: ArrayBuffer) => {
  writeStudioPcm(Buffer.from(chunk));
});

ipcMain.handle('freq:open-view', (_evt, screen?: string) => {
  openPopoutWindow(typeof screen === 'string' ? screen : undefined);
});

// FREQ 1.4.10: the renderer tells main when co-hosts are active so closing the window
// keeps the stream alive in the background.
ipcMain.on('freq:remote-keepalive', (_evt, active: boolean) => {
  remoteKeepAlive = Boolean(active);
  if (remoteKeepAlive) ensureTray();
  syncTray();
});
ipcMain.handle('freq:show-main-window', () => {
  showMainWindow();
  return true;
});
ipcMain.handle('freq:remote-status', () => ({
  keepAlive: remoteKeepAlive,
  windowHidden: Boolean(mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()),
}));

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
