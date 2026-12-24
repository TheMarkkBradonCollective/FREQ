// Verify the packaged Windows app contains the native WASAPI helper and that
// the helper runs. Runs after electron-builder in dist:win on the Windows
// runner. This is what proves Setup and Portable both carry the helper: both
// targets are built from the same electron-builder appOutDir checked here.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') {
  console.error('[verify-native] This check runs on Windows only.');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const release = path.join(root, 'release');
const unpacked = path.join(release, 'win-unpacked', 'resources', 'native', 'freq-wasapi.exe');
const problems = [];

if (!existsSync(unpacked)) {
  problems.push(`Missing helper in packaged app: ${unpacked}`);
} else {
  console.log(`[verify-native] packaged helper: ${unpacked} (${statSync(unpacked).size} bytes)`);
  // Load and run the helper. --version proves the exe starts; --list proves
  // Windows audio COM APIs load on this machine.
  const version = spawnSync(unpacked, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  console.log(`[verify-native] --version: exit ${version.status} ${String(version.stdout || '').trim()}`);
  if (version.status !== 0 || !String(version.stdout || '').includes('"backend":"wasapi"')) {
    problems.push(`Packaged helper did not run --version correctly: ${version.stderr || version.stdout || version.error}`);
  }
  const list = spawnSync(unpacked, ['--list'], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  console.log(`[verify-native] --list: exit ${list.status}`);
  if (list.status !== 0 || !String(list.stdout || '').includes('"type":"list"')) {
    problems.push(`Packaged helper did not list audio endpoints: ${list.stderr || list.stdout || list.error}`);
  }
}

const installers = existsSync(release)
  ? readdirSync(release).filter((name) => /^FREQ-Studio-.*(Setup|Portable)\.exe$/i.test(name))
  : [];
console.log(`[verify-native] installers: ${installers.join(', ') || 'none'}`);
if (!installers.some((name) => /Setup\.exe$/i.test(name))) problems.push('Setup exe was not built.');
if (!installers.some((name) => /Portable\.exe$/i.test(name))) problems.push('Portable exe was not built.');

// The app main process resolves the helper from process.resourcesPath/native.
// electron-builder extraResources copies native/bin -> resources/native.
// unpacked = .../resources/native/freq-wasapi.exe -> app.asar is .../resources/app.asar
const appMain = path.join(path.dirname(unpacked), '..', 'app.asar');
if (!existsSync(appMain)) {
  problems.push('Missing app.asar next to the native helper.');
} else {
  // Prove the packaged main process really carries the helper lookup, not a stale build.
  let asarHasHelper = false;
  try {
    asarHasHelper = readFileSync(appMain).includes(Buffer.from('freq-wasapi.exe')) && readFileSync(appMain).includes(Buffer.from('freq:native-audio-start'));
  } catch {
    asarHasHelper = false;
  }
  if (!asarHasHelper) problems.push('Packaged app.asar does not reference the native WASAPI helper or its IPC channel.');
  else console.log('[verify-native] app.asar references freq-wasapi.exe and freq:native-audio-start');
}

if (problems.length) {
  console.error('[verify-native] FAILED:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('[verify-native] OK: native WASAPI helper is packed and runs from win-unpacked; Setup and Portable exes exist.');
