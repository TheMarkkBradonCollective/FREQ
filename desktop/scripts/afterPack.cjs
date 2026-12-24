// Strip runtime files FREQ never uses after electron-builder packs the app folder.
// Cuts installed size and installer size without touching features.
const fs = require('fs');
const path = require('path');

function sizeOf(file) {
  try { return fs.statSync(file).size; } catch { return 0; }
}
function remove(file, isDir = false) {
  try {
    if (!fs.existsSync(file)) return 0;
    const size = isDir ? 0 : sizeOf(file);
    fs.rmSync(file, { recursive: true, force: true });
    return size;
  } catch {
    return 0;
  }
}

exports.default = async function afterPack(context) {
  const dir = context.appOutDir;
  let removed = 0;
  // Chromium license page (~12 MB), Electron's demo app, and stray license files.
  removed += remove(path.join(dir, 'LICENSES.chromium.html'));
  removed += remove(path.join(dir, 'LICENSE.electron.txt'));
  removed += remove(path.join(dir, 'LICENSE'));
  removed += remove(path.join(dir, 'resources', 'default_app.asar'));
  // Locale packs other than en-US (builder already trims these; keep it safe).
  const locales = path.join(dir, 'locales');
  try {
    for (const name of fs.readdirSync(locales)) {
      if (!name.startsWith('en-US.')) removed += remove(path.join(locales, name));
    }
  } catch { /* no locales folder */ }
  // Unused ffmpeg copies: only the tiny .exe encoder is used on Windows.
  removed += remove(path.join(dir, 'resources', 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', 'ffmpeg'));
  // Windows builds must carry the native WASAPI helper for the controller PHONES jack.
  if (context.electronPlatformName === 'win32') {
    const helper = path.join(dir, 'resources', 'native', 'freq-wasapi.exe');
    if (!fs.existsSync(helper) || fs.statSync(helper).size < 4096) {
      throw new Error(`[afterPack] Missing native WASAPI helper in packaged app: ${helper}. Run scripts/build-native-win.mjs before electron-builder.`);
    }
    console.log(`[afterPack] native WASAPI helper packed: ${helper} (${fs.statSync(helper).size} bytes)`);
  }
  console.log(`[afterPack] removed ${(removed / (1024 * 1024)).toFixed(2)} MB of unused runtime files from ${dir}`);
};
