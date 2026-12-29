// Build the listener-only web bundle that ships inside the FREQ Android APK.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const out = process.env.FREQ_LISTENER_OUT || path.join(repo, 'android/app/src/main/assets/freq-web');

let apiBase = (process.env.VITE_FREQ_API_BASE || process.env.FREQ_API_BASE || '').trim();
if (!apiBase) {
  try {
    apiBase = fs.readFileSync(path.join(repo, 'android/freq-api-base.txt'), 'utf8').trim();
  } catch {
    apiBase = '';
  }
}
apiBase = apiBase.replace(/\/+$/, '');
if (!apiBase) {
  console.warn('warning: building a LOCAL-ONLY listener (no FREQ API). Accounts and the cloud catalog will be unavailable.');
}

const vite = path.join(repo, 'node_modules', 'vite', 'bin', 'vite.js');
const result = spawnSync(
  process.execPath,
  [vite, 'build', '--config', path.join(here, 'vite.listener.config.mjs')],
  {
    cwd: repo,
    stdio: 'inherit',
    env: { ...process.env, VITE_FREQ_CLIENT: 'listener', VITE_FREQ_API_BASE: apiBase, FREQ_LISTENER_OUT: out },
  },
);
process.exit(result.status ?? 1);
