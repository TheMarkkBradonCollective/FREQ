import { app, BrowserWindow, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { autoUpdater } from 'electron-updater';
import {
  createUpdateState,
  installDecision,
  reduceUpdate,
  releaseTagUrl,
  type UpdateEvent,
  type UpdateState,
} from '../../../shared/updateState.ts';
import { getStreamStatus, onStreamStatus } from '../streaming/ffmpegStreamer';

const START_DELAY_MS = 5000;
const CHECK_INTERVAL_MS = 3 * 60 * 60 * 1000;

type Persisted = { lastSeenVersion?: string | null };

let state: UpdateState = createUpdateState(app.getVersion());
let started = false;
let rendererOnAir = false;
let firstTimer: NodeJS.Timeout | null = null;
let intervalTimer: NodeJS.Timeout | null = null;

function stateFile(): string {
  return path.join(app.getPath('userData'), 'update-state.json');
}

function readPersisted(): Persisted {
  try {
    const raw = fs.readFileSync(stateFile(), 'utf8');
    const parsed = JSON.parse(raw) as Persisted;
    return { lastSeenVersion: typeof parsed.lastSeenVersion === 'string' ? parsed.lastSeenVersion : null };
  } catch {
    return { lastSeenVersion: null };
  }
}

function writePersisted(patch: Persisted) {
  try {
    const next = { ...readPersisted(), ...patch };
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(next), 'utf8');
  } catch (err) {
    console.error('[updater] Could not save update state:', err instanceof Error ? err.message : String(err));
  }
}

function streamOnAir(): boolean {
  const stream = getStreamStatus().state;
  return stream === 'starting' || stream === 'live' || stream === 'stopping';
}

function broadcast() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('freq:update-state', state);
  }
}

function applyOnAirRule() {
  // Never install during a live show. On a normal quit with no show running,
  // electron-updater installs the ready update for the next start.
  autoUpdater.autoInstallOnAppQuit = state.phase === 'ready' && !state.onAir;
}

function dispatch(event: UpdateEvent) {
  const prev = state;
  state = reduceUpdate(state, event);
  if (state.lastSeenVersion && state.lastSeenVersion !== prev.lastSeenVersion) {
    writePersisted({ lastSeenVersion: state.lastSeenVersion });
  }
  applyOnAirRule();
  if (state !== prev) broadcast();
}

function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (!raw) return 'The update server could not be reached.';
  const clean = raw.split('\n')[0].trim().slice(0, 180);
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|net::|ERR_INTERNET|ERR_NAME|network/i.test(clean)) {
    return 'No network connection to GitHub Releases.';
  }
  if (/404|not found|latest\.yml/i.test(clean)) {
    return 'The release feed is not published yet.';
  }
  return clean;
}

function updateEnabled(): boolean {
  return app.isPackaged && process.env.FREQ_DISABLE_UPDATER !== '1';
}

/** Manual check from Settings. Never throws. */
export async function checkForUpdatesNow(): Promise<UpdateState> {
  if (!updateEnabled()) {
    state = {
      ...state,
      phase: 'idle',
      error: null,
      lastCheckAt: Date.now(),
    };
    broadcast();
    return state;
  }
  if (state.phase === 'checking' || state.phase === 'downloading' || state.phase === 'ready') {
    return state;
  }
  dispatch({ type: 'check-start' });
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    dispatch({ type: 'error', message: friendlyError(err), now: Date.now() });
  }
  return state;
}

export function setUpdaterOnAir(onAir: boolean) {
  rendererOnAir = onAir;
  // Only a live renderer state clears onAir. A live stream in main also holds it.
  const next = Boolean(onAir || streamOnAir());
  dispatch({ type: 'set-on-air', onAir: next });
}

function getUpdaterState(): UpdateState {
  // Fold in the stream state each read so a show in progress always blocks install.
  if (streamOnAir() && !state.onAir) {
    dispatch({ type: 'set-on-air', onAir: true });
  }
  return state;
}

export function startUpdater() {
  if (started) return;
  started = true;

  state = createUpdateState(app.getVersion(), readPersisted().lastSeenVersion);
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = console;

  autoUpdater.on('checking-for-update', () => {
    dispatch({ type: 'check-start' });
  });
  autoUpdater.on('update-available', (info) => {
    dispatch({ type: 'found', version: String(info.version), now: Date.now() });
  });
  autoUpdater.on('update-not-available', () => {
    dispatch({ type: 'latest', now: Date.now() });
  });
  autoUpdater.on('download-progress', (progress) => {
    dispatch({ type: 'progress', percent: Number(progress.percent) || 0 });
  });
  autoUpdater.on('update-downloaded', (info) => {
    dispatch({ type: 'downloaded', version: String(info.version), now: Date.now() });
  });
  autoUpdater.on('error', (err) => {
    console.error('[updater] Update error:', err instanceof Error ? err.message : String(err));
    dispatch({ type: 'error', message: friendlyError(err), now: Date.now() });
  });

  onStreamStatus((status) => {
    const live = status.state === 'starting' || status.state === 'live' || status.state === 'stopping';
    dispatch({ type: 'set-on-air', onAir: Boolean(rendererOnAir || live) });
  });

  ipcMain.handle('freq:updater-get-state', () => getUpdaterState());

  ipcMain.handle('freq:updater-check', async () => {
    return checkForUpdatesNow();
  });

  ipcMain.on('freq:updater-on-air', (_evt, onAir: boolean) => {
    setUpdaterOnAir(Boolean(onAir));
  });

  ipcMain.handle('freq:updater-dismiss', () => {
    dispatch({ type: 'dismiss' });
    return state;
  });

  ipcMain.handle('freq:updater-dismiss-failure', () => {
    dispatch({ type: 'dismiss-failure' });
    return state;
  });

  ipcMain.handle('freq:updater-install', async () => {
    if (streamOnAir() && !state.onAir) dispatch({ type: 'set-on-air', onAir: true });
    const decision = installDecision(state);
    if (!decision.allowed) {
      return { installed: false, blocked: decision.blockedByShow, message: decision.reason };
    }
    if (!updateEnabled()) {
      return { installed: false, blocked: false, message: 'Updates run in the installed FREQ Studio app.' };
    }
    try {
      autoUpdater.autoInstallOnAppQuit = true;
      // Give the IPC reply time to reach the renderer before the app restarts.
      setTimeout(() => {
        try {
          autoUpdater.quitAndInstall(false, true);
        } catch (err) {
          console.error('[updater] quitAndInstall failed:', err instanceof Error ? err.message : String(err));
        }
      }, 150);
      return { installed: true, blocked: false };
    } catch (err) {
      const message = friendlyError(err);
      dispatch({ type: 'error', message, now: Date.now() });
      return { installed: false, blocked: false, message };
    }
  });

  ipcMain.handle('freq:updater-open-release', async () => {
    const url = releaseTagUrl(state.version);
    if (url.startsWith('https://github.com/TheMarkkBradonCollective/FREQ/releases')) {
      await shell.openExternal(url).catch(() => undefined);
    }
  });

  if (!updateEnabled()) {
    console.log('[updater] Packaged app check is off in development or disabled by FREQ_DISABLE_UPDATER.');
    return;
  }

  // Check after the window is ready and the app has settled. Never block start.
  firstTimer = setTimeout(() => {
    void checkForUpdatesNow();
    intervalTimer = setInterval(() => {
      void checkForUpdatesNow();
    }, CHECK_INTERVAL_MS);
  }, START_DELAY_MS);
  firstTimer.unref?.();
  intervalTimer?.unref?.();
}

export function stopUpdater() {
  if (firstTimer) clearTimeout(firstTimer);
  if (intervalTimer) clearInterval(intervalTimer);
  firstTimer = null;
  intervalTimer = null;
}
