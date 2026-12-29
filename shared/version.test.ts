import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('release version 1.4.22 is written everywhere the app and build read it', () => {
  const web = JSON.parse(read('package.json')) as { version: string };
  assert.equal(web.version, '1.4.22', 'web app package version');

  const webLock = JSON.parse(read('package-lock.json')) as { version: string; packages?: Record<string, { version?: string }> };
  assert.equal(webLock.version, '1.4.22', 'web lock root version');
  assert.equal(webLock.packages?.['']?.version, '1.4.22', 'web lock package version');

  const desktop = JSON.parse(read('desktop/package.json')) as { version: string };
  assert.equal(desktop.version, '1.4.22', 'desktop package version');

  const desktopLock = JSON.parse(read('desktop/package-lock.json')) as { version: string; packages?: Record<string, { version?: string }> };
  assert.equal(desktopLock.version, '1.4.22', 'desktop lock root version');
  assert.equal(desktopLock.packages?.['']?.version, '1.4.22', 'desktop lock package version');

  const gradle = read('android/app/build.gradle.kts');
  const versionName = /versionName\s*=\s*"([^"]+)"/.exec(gradle)?.[1];
  const versionCode = Number(/versionCode\s*=\s*(\d+)/.exec(gradle)?.[1]);
  assert.equal(versionName, '1.4.22', 'Android versionName');
  assert.equal(versionCode, 39, 'Android versionCode increased from 38 to 39');

  // The release notes for this version exist and name the previous release.
  const notes = read('docs/RELEASE-v1.4.22.md');
  assert.match(notes, /1\.4\.21/);
});
