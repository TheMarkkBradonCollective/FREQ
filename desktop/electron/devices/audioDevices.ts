import { execFile } from 'child_process';
import { promisify } from 'util';
import type { AudioInputDevice } from '../controllers/types';

const execFileAsync = promisify(execFile);

function parseFfmpegDshowList(stderr: string): AudioInputDevice[] {
  const devices: AudioInputDevice[] = [];
  const lines = stderr.split(/\r?\n/);
  let inAudio = false;
  let index = 0;

  for (const line of lines) {
    if (line.includes('DirectShow audio devices')) {
      inAudio = true;
      continue;
    }
    if (inAudio && line.includes('DirectShow video devices')) {
      break;
    }
    if (!inAudio) continue;

    const quoted = line.match(/"([^"]+)"/);
    if (quoted) {
      const name = quoted[1].trim();
      if (name && name !== 'dummy') {
        devices.push({ id: String(index++), name });
      }
    }
  }

  return devices;
}

async function listViaFfmpeg(ffmpegPath: string): Promise<AudioInputDevice[]> {
  try {
    const { stderr } = await execFileAsync(ffmpegPath, [
      '-hide_banner',
      '-list_devices',
      'true',
      '-f',
      'dshow',
      '-i',
      'dummy',
    ]);
    return parseFfmpegDshowList(stderr);
  } catch (err: unknown) {
    const execErr = err as { stderr?: string };
    if (execErr.stderr) {
      return parseFfmpegDshowList(execErr.stderr);
    }
    return [];
  }
}

async function listViaPowershell(): Promise<AudioInputDevice[]> {
  if (process.platform !== 'win32') return [];
  const script =
    'Get-CimInstance Win32_SoundDevice | Select-Object -ExpandProperty Name';
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      { timeout: 15000 },
    );
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((name, i) => ({ id: `ps-${i}`, name }));
  } catch {
    return [];
  }
}

export async function listAudioInputDevices(ffmpegPath: string): Promise<AudioInputDevice[]> {
  const fromFfmpeg = await listViaFfmpeg(ffmpegPath);
  if (fromFfmpeg.length > 0) return fromFfmpeg;

  const fromPs = await listViaPowershell();
  if (fromPs.length > 0) return fromPs;

  if (process.platform !== 'win32') {
    return [{ id: 'dev-null', name: '(Dev) Mock DJ Audio Interface' }];
  }

  return [];
}
