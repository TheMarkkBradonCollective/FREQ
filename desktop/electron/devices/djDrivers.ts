import { runPowerShell } from './powershell';

export interface InstalledDriverPackage {
  label: string;
  version: string;
  publisher: string;
}

const DRIVER_SCRIPT = `
$roots = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
)
$seen = @{}
foreach ($root in $roots) {
  if (-not (Test-Path $root)) { continue }
  Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
    $name = [string]$p.DisplayName
    if (-not $name) { return }
    if ($name -notmatch 'DDJ|CDJ|XDJ|XONE|TRAKTOR|KONTROL|DENON|NUMARK|RANE|HERCULES|Pioneer DJ|AlphaTheta|Native Instruments|Serato|Reloop|Gemini|DJ Control|DJController|Virtual DJ|VDJ|inMusic') { return }
    $key = $name.ToLowerInvariant()
    if ($seen.ContainsKey($key)) { return }
    $seen[$key] = $true
    $label = ($name -replace "[\\t\\r\\n]", ' ').Trim()
    $ver = (([string]$p.DisplayVersion) -replace "[\\t\\r\\n]", ' ').Trim()
    $pub = (([string]$p.Publisher) -replace "[\\t\\r\\n]", ' ').Trim()
    $tab = [char]9
    Write-Output ($label + $tab + $ver + $tab + $pub)
  }
}
`;

/**
 * Installed Pioneer / AlphaTheta driver packages from Apps & features.
 * An uninstall entry is not a live MIDI port.
 */
export async function listInstalledDjDrivers(): Promise<InstalledDriverPackage[]> {
  if (process.platform !== 'win32') return [];
  try {
    const stdout = await runPowerShell(DRIVER_SCRIPT);
    const seen = new Set<string>();
    const out: InstalledDriverPackage[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const [label = '', version = '', publisher = ''] = line.split('\t').map((part) => part.trim());
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, version, publisher });
    }
    return out;
  } catch {
    return [];
  }
}
