import { existsSync } from 'fs';

/**
 * Resolve a bundled binary path so it works in dev and in a packaged app.
 *
 * Windows cannot run an .exe from inside app.asar. electron-builder unpacks
 * native binaries to app.asar.unpacked (see asarUnpack in package.json), so
 * swap the "app.asar" folder segment for "app.asar.unpacked" when that file
 * exists. If it does not exist, keep the original path.
 */
export function resolveBinaryPath(
  binaryPath: string,
  exists: (filePath: string) => boolean = existsSync,
): string {
  const unpacked = binaryPath.replace(/(^|[\\/])app\.asar([\\/])/i, '$1app.asar.unpacked$2');
  if (unpacked === binaryPath) return binaryPath;
  return exists(unpacked) ? unpacked : binaryPath;
}
