/**
 * Creates the FREQ tabs in the Google Sheet and writes their header rows.
 * Safe to re-run: missing tabs are added, header row 1 is (re)written, data rows are untouched.
 *
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL=... GOOGLE_PRIVATE_KEY="..." SHEET_ID=... \
 *     node scripts/setup-sheet.mjs
 *
 * (Or `vercel env pull .env.local` and `node --env-file=.env.local scripts/setup-sheet.mjs`.)
 */
import { createSign } from 'node:crypto';
import { TABS } from '../api/_lib/schema.js';

function need(name) {
  const v = process.env[name];
  if (!v) { console.error(`Missing ${name}`); process.exit(1); }
  return v;
}

const email = need('GOOGLE_SERVICE_ACCOUNT_EMAIL');
const key = need('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n');
const sheetId = need('SHEET_ID');

const b64 = (x) => Buffer.from(x).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
  iss: email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600,
}))}`;
const signer = createSign('RSA-SHA256');
signer.update(unsigned);
const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64(signer.sign(key))}` }),
});
const { access_token: token } = (await tokenRes.json());
if (!token) { console.error('Google auth failed. Check the service account email/key.'); process.exit(1); }

const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;
const call = async (path, init = {}) => {
  const r = await fetch(base + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};

const meta = (await call('?fields=sheets.properties.title'));
const existing = new Set(meta.sheets.map((s) => s.properties.title));
const missing = Object.keys(TABS).filter((t) => !existing.has(t));
if (missing.length) {
  await call(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) }) });
  console.log('Added tabs:', missing.join(', '));
}
await call('/values:batchUpdate', {
  method: 'POST',
  body: JSON.stringify({ valueInputOption: 'RAW', data: Object.entries(TABS).map(([tab, cols]) => ({ range: `${tab}!A1`, values: [cols] })) }),
});
console.log('Headers written for:', Object.keys(TABS).join(', '));
