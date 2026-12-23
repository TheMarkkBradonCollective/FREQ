// Put the FREQ Windows FFmpeg binary into ffmpeg-static's folder before packaging.
//
// FREQ ships a small purpose-built FFmpeg 6.1.1 (libmp3lame MP3 encoder and
// DirectShow audio capture only). It is about 2.5 MB instead of the 82 MB full
// ffmpeg-static download, which was the largest file in the installer.
// Build notes and the exact script are in desktop/vendor/ffmpeg/.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = path.join(root, 'node_modules', 'ffmpeg-static');
const target = path.join(pkgDir, 'ffmpeg.exe');
const vendor = path.join(root, 'vendor', 'ffmpeg', 'ffmpeg.exe');

if (!existsSync(vendor)) {
  throw new Error(`[ensure-ffmpeg-win] Missing ${vendor}. Restore desktop/vendor/ffmpeg/ffmpeg.exe.`);
}
mkdirSync(pkgDir, { recursive: true });
if (existsSync(target) && statSync(target).size === statSync(vendor).size) {
  console.log('[ensure-ffmpeg-win] minimal ffmpeg.exe is already in place');
  process.exit(0);
}
copyFileSync(vendor, target);
console.log(`[ensure-ffmpeg-win] copied minimal ffmpeg.exe (${statSync(target).size} bytes)`);
