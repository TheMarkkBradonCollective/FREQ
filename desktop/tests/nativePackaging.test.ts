import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(path.join(desktopRoot, rel), 'utf8');

test('electron-builder packs freq-wasapi.exe into resources/native for Setup and Portable', () => {
  const pkg = JSON.parse(read('package.json'));
  const extra = pkg.build.extraResources as { from: string; to: string; filter?: string[] }[];
  const helper = extra.find((item) => item.from === 'native/bin' && item.to === 'native');
  assert.ok(helper, 'extraResources must copy native/bin to resources/native');
  assert.deepEqual(helper?.filter, ['freq-wasapi.exe']);
  assert.deepEqual(pkg.build.win.target.map((target: { target: string }) => target.target).sort(), ['nsis', 'portable']);
  assert.equal(pkg.build.afterPack, 'scripts/afterPack.cjs');

  // Main resolves the helper from process.resourcesPath/native in the packaged app.
  const mainBridge = read('electron/nativeAudio.ts');
  assert.match(mainBridge, /process\.resourcesPath,\s*'native',\s*exe/);
  assert.match(mainBridge, /'freq-wasapi\.exe'/);
  assert.match(mainBridge, /'--device'/);
  assert.match(mainBridge, /'--master'/);
  assert.match(mainBridge, /'--cue'/);
  assert.match(mainBridge, /'--mode'/);
});

test('Windows dist scripts build the helper before electron-builder and verify the packaged helper after', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const name of ['dist:win', 'dist:dir']) {
    const script: string = pkg.scripts[name];
    const buildAt = script.indexOf('node scripts/build-native-win.mjs');
    const packAt = script.indexOf('electron-builder');
    const verifyAt = script.indexOf('node scripts/verify-native-win.mjs');
    assert.ok(buildAt >= 0, `${name} must compile the helper`);
    assert.ok(packAt > buildAt, `${name} must build the helper before electron-builder`);
    assert.ok(verifyAt > packAt, `${name} must verify the packaged helper after electron-builder`);
  }
  assert.equal(pkg.scripts['build:native:win'], 'node scripts/build-native-win.mjs');
  assert.equal(pkg.scripts['verify:native:win'], 'node scripts/verify-native-win.mjs');

  const buildScript = read('scripts/build-native-win.mjs');
  for (const lib of ['ole32.lib', 'oleaut32.lib', 'propsys.lib', 'avrt.lib']) {
    assert.ok(buildScript.includes(lib), `helper links ${lib}`);
  }
  assert.ok(existsSync(path.join(desktopRoot, 'native', 'freq-wasapi.cpp')));
  assert.ok(existsSync(path.join(desktopRoot, 'scripts', 'afterPack.cjs')));
});

test('afterPack fails Windows builds when the helper is missing; verify script runs it from win-unpacked', () => {
  const afterPack = read('scripts/afterPack.cjs');
  assert.match(afterPack, /win32/);
  assert.match(afterPack, /resources',\s*'native',\s*'freq-wasapi\.exe'/);
  assert.match(afterPack, /throw new Error/);
  assert.match(afterPack, /size < 4096/);

  const verify = read('scripts/verify-native-win.mjs');
  assert.match(verify, /win-unpacked/);
  assert.match(verify, /resources',\s*'native',\s*'freq-wasapi\.exe'/);
  assert.match(verify, /'--version'/);
  assert.match(verify, /'--list'/);
  assert.match(verify, /app\.asar/);
  assert.ok(!/appMain\s*=\s*path\.join\(unpacked,[^\n]*'resources',\s*'app\.asar'\)/.test(verify), 'app.asar path must not add a second resources folder');
  assert.match(verify, /freq:native-audio-start/);
  assert.match(verify, /Setup\\\.exe/);
  assert.match(verify, /Portable\\\.exe/);
});

test('native helper source is a real WASAPI render client with shared and exclusive modes', () => {
  const cpp = read('native/freq-wasapi.cpp');
  assert.match(cpp, /#include <mmdeviceapi\.h>/);
  assert.match(cpp, /#include <audioclient\.h>/);
  assert.match(cpp, /AUDCLNT_SHAREMODE_SHARED/);
  assert.match(cpp, /AUDCLNT_SHAREMODE_EXCLUSIVE/);
  assert.match(cpp, /AUDCLNT_E_DEVICE_INVALIDATED/);
  assert.match(cpp, /GetBuffer\(/);
  assert.match(cpp, /ReleaseBuffer\(/);
  assert.match(cpp, /IAudioRenderClient/);
  assert.match(cpp, /freq-native-pcm|masterL|cueL/);
  // Cue must be refused in shared mode when the Windows mix format is stereo.
  assert.match(cpp, /if \(mixChannels < 4\) return false;/);
  // Rate comes from the Web Audio engine so 44.1 kHz laptops stay in tune.
  assert.match(cpp, /--rate/);
  assert.match(cpp, /streamRate/);
});
