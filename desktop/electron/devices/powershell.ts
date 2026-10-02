import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/** Run a script file so quoting inside the driver and MIDI queries stays intact. */
export async function runPowerShell(script: string): Promise<string> {
  const file = path.join(
    os.tmpdir(),
    `freq-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.ps1`,
  );
  fs.writeFileSync(file, script, 'utf8');
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file],
      { timeout: 20000, windowsHide: true, maxBuffer: 1024 * 1024 },
    );
    return stdout;
  } finally {
    try {
      fs.unlinkSync(file);
    } catch {
      /* temp script already gone */
    }
  }
}
