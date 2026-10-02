import { runPowerShell } from './powershell';
import type { MidiPortInfo } from '../controllers/types';

const MIDI_SCRIPT = `
$names = New-Object System.Collections.Generic.List[string]
$match = 'MIDI|DDJ|Pioneer|Denon|Numark|Traktor|Hercules|Rane|Xone|DJ Controller|DJControl|CDJ|XDJ|AlphaTheta|Rekordbox'
Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match $match } | ForEach-Object { if ($_.Name) { $names.Add([string]$_.Name) } }
try {
  Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match $match -or $_.InstanceId -match 'VID_08E4|VID_2B73' } | ForEach-Object {
    $n = [string]$_.FriendlyName
    if ($n -match '^(USB Composite Device|USB Device|Unknown Device)$' -and $_.InstanceId -match 'VID_08E4|VID_2B73') { $n = 'Pioneer DJ controller' }
    if ($n) { $names.Add($n) }
  }
} catch {}
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class FreqWinMm {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct MIDIINCAPS {
    public ushort wMid;
    public ushort wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string szPname;
    public uint dwSupport;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct MIDIOUTCAPS {
    public ushort wMid;
    public ushort wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string szPname;
    public ushort wTechnology;
    public ushort wVoices;
    public ushort wNotes;
    public ushort wChannelMask;
    public uint dwSupport;
  }
  [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "midiInGetNumDevs")]
  public static extern uint midiInGetNumDevs();
  [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "midiInGetDevCapsW")]
  public static extern uint midiInGetDevCaps(uint uDeviceID, ref MIDIINCAPS lpMidiInCaps, uint cbMidiInCaps);
  [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "midiOutGetNumDevs")]
  public static extern uint midiOutGetNumDevs();
  [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "midiOutGetDevCapsW")]
  public static extern uint midiOutGetDevCaps(uint uDeviceID, ref MIDIOUTCAPS lpMidiOutCaps, uint cbMidiOutCaps);
}
'@
  $inSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][FreqWinMm+MIDIINCAPS])
  $inCount = [FreqWinMm]::midiInGetNumDevs()
  for ($i = 0; $i -lt $inCount; $i++) {
    $caps = New-Object FreqWinMm+MIDIINCAPS
    $err = [FreqWinMm]::midiInGetDevCaps([uint32]$i, [ref]$caps, [uint32]$inSize)
    if ($err -eq 0 -and $caps.szPname) { $names.Add([string]$caps.szPname) }
  }
  $outSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][FreqWinMm+MIDIOUTCAPS])
  $outCount = [FreqWinMm]::midiOutGetNumDevs()
  for ($i = 0; $i -lt $outCount; $i++) {
    $caps = New-Object FreqWinMm+MIDIOUTCAPS
    $err = [FreqWinMm]::midiOutGetDevCaps([uint32]$i, [ref]$caps, [uint32]$outSize)
    if ($err -eq 0 -and $caps.szPname) { $names.Add([string]$caps.szPname) }
  }
} catch {}
$names | Sort-Object -Unique
`;

async function listMidiWindows(): Promise<MidiPortInfo[]> {
  try {
    const stdout = await runPowerShell(MIDI_SCRIPT);
    const seen = new Set<string>();
    const names: string[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const name = line.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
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
