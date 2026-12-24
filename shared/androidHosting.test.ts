import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROID_HOSTING_COPY,
  HOSTING_APP_LINE,
  HOSTING_CHROMEBOOK_PAGE_URL,
  HOSTING_WINDOWS_URL,
  androidHostingUi,
  hostingStatusLabel,
} from './hosting.ts';

test('Android listener Hosting copy is plain, asks once and never starts a show', () => {
  assert.equal(HOSTING_APP_LINE, 'Hosting runs in the FREQ Studio app on a laptop.');
  assert.equal(ANDROID_HOSTING_COPY.requestButton, 'Request to host');
  assert.equal(ANDROID_HOSTING_COPY.sentButton, 'Request sent. We will review it.');
  assert.equal(ANDROID_HOSTING_COPY.windowsButton, 'Download FREQ Studio for Windows');
  assert.equal(ANDROID_HOSTING_COPY.chromebookButton, 'Get FREQ Studio for Chromebook');
  assert.match(HOSTING_WINDOWS_URL, /FREQ-Studio-1\.4\.21-Setup\.exe$/);
  assert.equal(HOSTING_CHROMEBOOK_PAGE_URL, 'https://freq.themarkkbrandoncollective.workers.dev/desk');
  for (const text of Object.values(ANDROID_HOSTING_COPY)) {
    assert.doesNotMatch(text, /go live|go on air|start show|broadcaster/i);
  }
});

test('Android Hosting status mapping shows downloads only when approved', () => {
  for (const [wire, label] of [
    ['not_requested', 'Not requested'],
    ['pending', 'Waiting'],
    ['approved', 'Approved'],
    ['declined', 'Declined'],
  ] as const) {
    assert.equal(hostingStatusLabel(wire), label);
    const ui = androidHostingUi(wire);
    assert.equal(ui.statusLabel, label);
    assert.equal(ui.canStartShow, false);
    assert.equal(ui.line, HOSTING_APP_LINE);
    assert.equal(ui.downloads.length > 0, wire === 'approved');
    assert.equal(ui.showRequestButton, wire === 'not_requested' || wire === 'pending');
    assert.equal(ui.requestEnabled, wire === 'not_requested');
    assert.equal(ui.showDeclinedLine, wire === 'declined');
  }
  const approved = androidHostingUi('approved');
  assert.deepEqual(approved.downloads.map((item) => item.label), [
    'Download FREQ Studio for Windows',
    'Get FREQ Studio for Chromebook',
  ]);
  assert.equal(approved.downloads[0].url, HOSTING_WINDOWS_URL);
  assert.equal(approved.downloads[1].url, HOSTING_CHROMEBOOK_PAGE_URL);
});

test('Android Hosting request button is disabled while sending, pending, signed out or after decline', () => {
  assert.equal(androidHostingUi('not_requested', { inFlight: true }).requestEnabled, false);
  assert.equal(androidHostingUi('not_requested', { inFlight: true }).requestLabel, 'Sending…');
  assert.equal(androidHostingUi('not_requested', { signedIn: false }).requestEnabled, false);
  const pending = androidHostingUi('pending');
  assert.equal(pending.requestEnabled, false);
  assert.equal(pending.requestLabel, 'Request sent. We will review it.');
  assert.equal(androidHostingUi('declined').requestEnabled, false);
  assert.equal(androidHostingUi('approved').requestEnabled, false);
  assert.equal(androidHostingUi('approved').showRequestButton, false);
  assert.equal(androidHostingUi('declined').showRequestButton, false);
});
