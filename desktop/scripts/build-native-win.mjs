// Compile the small native WASAPI helper for Windows (freq-wasapi.exe).
//
// Runs on the Windows build runner before electron-builder, and on a Windows
// developer machine. It needs the MSVC C++ build tools (Visual Studio 2019/2022
// with "Desktop development with C++"). The helper is deliberately a plain
// console exe with no Node ABI dependency, so there is no node-gyp or
// electron-rebuild step and no native module version mismatch.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'native', 'freq-wasapi.cpp');
const outDir = path.join(root, 'native', 'bin');
const output = path.join(outDir, 'freq-wasapi.exe');

if (process.platform !== 'win32') {
  console.error('[native] freq-wasapi.exe can only be built on Windows (MSVC).');
  process.exit(1);
}
if (!existsSync(source)) {
  console.error(`[native] Missing source: ${source}`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const clArgs = [
  '/nologo',
  '/O2',
  '/EHsc',
  '/std:c++17',
  '/DUNICODE',
  '/D_UNICODE',
  '/MT',
  source,
  `/Fe:${output}`,
  '/link',
  'ole32.lib',
  'oleaut32.lib',
  'propsys.lib',
  'avrt.lib',
  'user32.lib',
  'uuid.lib',
];

function findVcvars() {
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const vswhere = path.join(programFilesX86, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  if (!existsSync(vswhere)) return '';
  try {
    const installPath = execFileSync(vswhere, [
      '-latest',
      '-products', '*',
      '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property', 'installationPath',
    ], { encoding: 'utf8' }).trim();
    if (!installPath) return '';
    const candidate = path.join(installPath, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
    return existsSync(candidate) ? candidate : '';
  } catch {
    return '';
  }
}

let built = false;
if (existsSync(output)) {
  try { unlinkSync(output); } catch { /* overwrite anyway */ }
}

// Direct cl.exe when it is already in the developer prompt PATH.
const direct = spawnSync('cl.exe', clArgs, { cwd: root, stdio: 'inherit', windowsHide: true });
if (direct.status === 0 && existsSync(output)) built = true;

if (!built) {
  const vcvars = findVcvars();
  if (!vcvars) {
    console.error('[native] MSVC C++ build tools were not found. Install Visual Studio 2019/2022 with Desktop development with C++.');
    process.exit(1);
  }
  // A small temporary batch file avoids cmd.exe nested-quote problems when the
  // Visual Studio path or workspace path contains spaces.
  const quote = (arg) => (/[\s"]/.test(arg) ? `"${String(arg).replace(/"/g, '\\"')}"` : arg);
  const batPath = path.join(outDir, 'build-helper.cmd');
  const batLines = [
    '@echo off',
    `call "${vcvars}" >nul`,
    'if errorlevel 1 exit /b 1',
    `cl.exe ${clArgs.map(quote).join(' ')}`,
  ];
  writeFileSync(batPath, batLines.join('\r\n') + '\r\n');
  const viaCmd = spawnSync('cmd.exe', ['/d', '/s', '/c', batPath], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  try { unlinkSync(batPath); } catch { /* temp file */ }
  if (viaCmd.status === 0 && existsSync(output)) built = true;
}

if (!built) {
  console.error('[native] Failed to build freq-wasapi.exe.');
  process.exit(1);
}
console.log(`[native] built ${output} (${statSync(output).size} bytes)`);
