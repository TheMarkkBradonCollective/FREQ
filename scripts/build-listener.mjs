// Cross-platform listener build: sets VITE_FREQ_CLIENT=listener and runs Vite.
// Works in cmd.exe / PowerShell on Windows and in bash on Linux and macOS.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const result = spawnSync(process.execPath, [vite, 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_FREQ_CLIENT: 'listener' },
});
process.exit(result.status ?? 1);
