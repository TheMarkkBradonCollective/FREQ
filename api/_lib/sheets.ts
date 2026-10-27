import { createSign } from 'node:crypto';
import { TABS } from './schema.js';

export type TabName = keyof typeof TABS;

/** Minimal Google Sheets v4 client using a service account (no SDK dependency). */

type Row = Record<string, string>;
export interface SheetRow { rowNumber: number; data: Row }

let cachedToken: { token: string; expires: number } | null = null;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new HttpError(500, `Server is missing ${name}.`);
  return value;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.token;
  const email = env('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  const key = env('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${b64url(signer.sign(key))}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new HttpError(502, 'Google auth failed for the service account.');
  cachedToken = { token: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return cachedToken.token;
}

async function sheetsFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${env('SHEET_ID')}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!response.ok) throw new HttpError(502, `Google Sheets error ${response.status}: ${await response.text()}`);
  return response.json();
}

function columnLetter(count: number): string {
  let n = count;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function toValues(tab: TabName, data: Row): string[] {
  return TABS[tab].map((col) => data[col] ?? '');
}

/** All non-empty rows of a tab as objects keyed by header. rowNumber is the 1-based sheet row. */
export async function readTab(tab: TabName): Promise<SheetRow[]> {
  const cols = TABS[tab];
  const body = (await sheetsFetch(`/values/${encodeURIComponent(`${tab}!A2:${columnLetter(cols.length)}`)}`)) as { values?: string[][] };
  const rows: SheetRow[] = [];
  (body.values ?? []).forEach((values, i) => {
    if (!values.some((v) => v !== '')) return;
    const data: Row = {};
    cols.forEach((col, c) => { data[col] = values[c] ?? ''; });
    rows.push({ rowNumber: i + 2, data });
  });
  return rows;
}

export async function findRow(tab: TabName, column: string, value: string): Promise<SheetRow | null> {
  const rows = await readTab(tab);
  return rows.find((row) => row.data[column] === value) ?? null;
}

export async function appendRow(tab: TabName, data: Row): Promise<void> {
  await sheetsFetch(`/values/${encodeURIComponent(`${tab}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: [toValues(tab, data)] }),
  });
}

export async function updateRow(tab: TabName, row: SheetRow, patch: Row): Promise<Row> {
  const merged = { ...row.data, ...patch };
  const range = `${tab}!A${row.rowNumber}:${columnLetter(TABS[tab].length)}${row.rowNumber}`;
  await sheetsFetch(`/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [toValues(tab, merged)] }),
  });
  return merged;
}

/** Clears a row (leaves a blank line that readTab skips). */
export async function clearRow(tab: TabName, row: SheetRow): Promise<void> {
  const range = `${tab}!A${row.rowNumber}:${columnLetter(TABS[tab].length)}${row.rowNumber}`;
  await sheetsFetch(`/values/${encodeURIComponent(range)}:clear`, { method: 'POST', body: '{}' });
}
