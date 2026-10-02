import { execFile } from 'child_process';
import { promisify } from 'util';
import type { MidiPortInfo } from '../controllers/types';

const execFileAsync = promisify(execFile);

async function listMidiWindows(): Promise<MidiPortInfo[]> {
  const script = [
    "$names = New-Object System.Collections.Generic.List[string]",
    "$match = 'MIDI|DDJ|Pioneer|Denon|Numark|Traktor|Hercules|Rane|Xone|DJ Controller|DJControl|CDJ|XDJ|AlphaTheta|Rekordbox'",
    "Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match $match } | ForEach-Object { if ($_.Name) { $names.Add($_.Name) } }",
    "try {",
    "  Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match $match -or $_.InstanceId -match 'VID_08E4|VID_2B73' } | ForEach-Object {",
    "    $n = [string]$_.FriendlyName",
    "    if ($n -match '^(USB Composite Device|USB Device|Unknown Device)$' -and $_.InstanceId -match 'VID_08E4|VID_2B73') { $n = 'Pioneer DJ controller' }",
    "    if ($n) { $names.Add($n) }",
    "  }",
    "} catch {}",
    "$names | Sort-Object -Unique",
  ].join('; ');

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      { timeout: 20000 },
    );
    const names = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return names.map((name, id) => ({
      id,
      name,
      input: true,
      output: true,
    }));
  } catch {
    return [];
  }
}

export async function listMidiPorts(): Promise<MidiPortInfo[]> {
  if (process.platform === 'win32') {
    const devices = await listMidiWindows();
    if (devices.length > 0) return devices;
  }

  if (process.platform !== 'win32') {
    return [
      {
        id: 0,
        name: '(Dev) Pioneer DDJ-RB MIDI',
        input: true,
        output: true,
      },
    ];
  }

  return [];
}
