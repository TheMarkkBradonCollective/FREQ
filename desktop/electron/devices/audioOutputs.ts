import { execFile } from 'child_process';
import { promisify } from 'util';
import type { AudioOutputDevice } from '../controllers/types';

const execFileAsync = promisify(execFile);

/** Parse one endpoint friendly name per line (used by tests and the PowerShell probe). */
export function parseAudioOutputLines(stdout: string): AudioOutputDevice[] {
  const seen = new Set<string>();
  const out: AudioOutputDevice[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `win-${out.length}`, name, source: 'windows' });
  }
  return out;
}

/**
 * List active Windows render (playback) endpoints. This reads the MMDevices
 * registry that Windows itself uses for the Sound control panel, so it sees
 * controller USB sound cards (e.g. Speakers (DDJ-RB), DDJ-1000) even when a
 * renderer has not been granted media permission yet. Falls back to PnP audio
 * endpoints on machines where the registry key is unavailable.
 */
export async function listAudioOutputDevices(): Promise<AudioOutputDevice[]> {
  if (process.platform !== 'win32') return [];
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$root = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render'",
    '$seen = @{}',
    'Get-ChildItem -LiteralPath $root | ForEach-Object {',
    '  $state = (Get-ItemProperty -LiteralPath $_.PSPath).DeviceState',
    '  if ($state -ne 1) { return }',
    "  $props = Get-ItemProperty -LiteralPath (Join-Path $_.PSPath 'Properties')",
    "  $name = $props.'{a45c254e-df1c-4efd-8020-67d146a850e0},14'",
    "  $desc = $props.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'",
    "  $iface = $props.'{b3f8fa53-0004-438e-90a3-51a46e139bfc},6'",
    "  if (-not $name) { if ($desc -and $iface) { $name = \"$desc ($iface)\" } elseif ($iface) { $name = $iface } else { $name = $desc } }",
    "  if ($name -and -not $seen.ContainsKey($name)) { $seen[$name] = $true; Write-Output $name }",
    '}',
  ].join('; ');
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 15000, maxBuffer: 1024 * 1024 },
    );
    const parsed = parseAudioOutputLines(stdout);
    if (parsed.length > 0) return parsed;
  } catch {
    /* fall through to PnP */
  }
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FriendlyName',
      ],
      { timeout: 15000, maxBuffer: 1024 * 1024 },
    );
    return parseAudioOutputLines(
      stdout
        .split(/\r?\n/)
        .filter((line) => !/microphone|\bmic\b|capture/i.test(line))
        .join('\n'),
    );
  } catch {
    return [];
  }
}
