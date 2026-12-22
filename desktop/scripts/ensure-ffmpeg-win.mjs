// Make sure node_modules/ffmpeg-static has the Windows ffmpeg.exe before a Windows build.
// On a Windows host npm install already puts ffmpeg.exe there. On Linux/macOS hosts
// ffmpeg-static installs the host binary only, so fetch the win32-x64 release binary.
import { existsSync, readFileSync, statSync, createWriteStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(root, 'node_modules', 'ffmpeg-static');
const target = path.join(pkgDir, 'ffmpeg.exe');

if (process.platform === 'win32' && existsSync(target)) {
  console.log('[ensure-ffmpeg-win] ffmpeg.exe is present');
  process.exit(0);
}
if (existsSync(target) && statSync(target).size > 1024 * 1024) {
  console.log('[ensure-ffmpeg-win] ffmpeg.exe is present');
  process.exit(0);
}

const pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
const tag = pkg['ffmpeg-static']['binary-release-tag'];
const base = process.env.FFMPEG_BINARIES_URL || 'https://github.com/eugeneware/ffmpeg-static/releases/download';
const url = `${base}/${tag}/ffmpeg-win32-x64.gz`;

console.log(`[ensure-ffmpeg-win] downloading ${url}`);
const response = await fetch(url, { redirect: 'follow' });
if (!response.ok || !response.body) {
  throw new Error(`Could not download Windows ffmpeg: ${response.status} ${response.statusText}`);
}
await pipeline(
  Readable.fromWeb(response.body),
  createGunzip(),
  createWriteStream(target),
);
const size = statSync(target).size;
if (size < 1024 * 1024) {
  throw new Error(`Downloaded Windows ffmpeg is too small (${size} bytes)`);
}
console.log(`[ensure-ffmpeg-win] saved ${target} (${size} bytes)`);
