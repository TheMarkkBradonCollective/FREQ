import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('release version 1.4.14 is written everywhere the app and build read it', () => {
  const web = JSON.parse(read('package.json')) as { version: string };
  assert.equal(web.version, '1.4.14', 'web app package version');

  const desktop = JSON.parse(read('desktop/package.json')) as { version: string };
  assert.equal(desktop.version, '1.4.14', 'desktop package version');

  const desktopLock = JSON.parse(read('desktop/package-lock.json')) as { version: string; packages?: Record<string, { version?: string }> };
  assert.equal(desktopLock.version, '1.4.14', 'desktop lock root version');
  assert.equal(desktopLock.packages?.['']?.version, '1.4.14', 'desktop lock package version');

  const gradle = read('android/app/build.gradle.kts');
  const versionName = /versionName\s*=\s*"([^"]+)"/.exec(gradle)?.[1];
  const versionCode = Number(/versionCode\s*=\s*(\d+)/.exec(gradle)?.[1]);
  assert.equal(versionName, '1.4.14', 'Android versionName');
  assert.equal(versionCode, 31, 'Android versionCode increased from 30 to 31');

  // The release notes for this version exist and name the version.
  const notes = read('docs/RELEASE-v1.4.14.md');
  assert.match(notes, /1\.4\.14/);
});
