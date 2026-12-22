import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBinaryPath } from '../electron/binaries.ts';

test('packaged path becomes app.asar.unpacked when that file exists', () => {
  const packaged = '/opt/FREQ Studio/resources/app.asar/node_modules/ffmpeg-static/ffmpeg.exe';
  const seen: string[] = [];
  const result = resolveBinaryPath(packaged, (filePath) => {
    seen.push(filePath);
    return true;
  });
  assert.equal(result, '/opt/FREQ Studio/resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg.exe');
  assert.deepEqual(seen, ['/opt/FREQ Studio/resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg.exe']);
});

test('packaged path falls back to the original when the unpacked file is missing', () => {
  const packaged = '/opt/FREQ Studio/resources/app.asar/node_modules/ffmpeg-static/ffmpeg.exe';
  const result = resolveBinaryPath(packaged, () => false);
  assert.equal(result, packaged);
});

test('Windows packaged path becomes app.asar.unpacked when that file exists', () => {
  const packaged = 'C:\\Program Files\\FREQ Studio\\resources\\app.asar\\node_modules\\ffmpeg-static\\ffmpeg.exe';
  const result = resolveBinaryPath(packaged, () => true);
  assert.equal(result, 'C:\\Program Files\\FREQ Studio\\resources\\app.asar.unpacked\\node_modules\\ffmpeg-static\\ffmpeg.exe');
});

test('dev path is unchanged and does not check the file system', () => {
  let calls = 0;
  const dev = '/home/dev/freq/desktop/node_modules/ffmpeg-static/ffmpeg';
  const result = resolveBinaryPath(dev, () => {
    calls += 1;
    return true;
  });
  assert.equal(result, dev);
  assert.equal(calls, 0);
});

test('path already in app.asar.unpacked is unchanged', () => {
  const unpacked = '/opt/FREQ Studio/resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg.exe';
  const result = resolveBinaryPath(unpacked, () => false);
  assert.equal(result, unpacked);
});
