import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  MAX_JSON_BODY_CHARS,
  hasThreeJwtParts,
  isValidJwtHeader,
  normalizeIdentity,
  parseJsonBody,
  sniffVisualType,
} from './security.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const b64u = (value: string) => Buffer.from(value, 'utf8').toString('base64url');

test('JSON body parser drops prototype keys and rejects oversized text', () => {
  const parsed = parseJsonBody<Record<string, any>>(
    '{"name":"ok","__proto__":{"admin":true},"nested":{"constructor":{"x":1},"prototype":"no","keep":2}}',
  );
  assert.equal(parsed?.name, 'ok');
  assert.equal(Object.hasOwn(parsed ?? {}, '__proto__'), false);
  assert.equal(Object.hasOwn(parsed?.nested ?? {}, 'constructor'), false);
  assert.equal(Object.hasOwn(parsed?.nested ?? {}, 'prototype'), false);
  assert.equal(parsed?.nested?.keep, 2);
  assert.equal(parseJsonBody('not json'), null);
  assert.equal(parseJsonBody(''), null);
  assert.equal(parseJsonBody('{"a":1}'.padEnd(MAX_JSON_BODY_CHARS + 1, ' ')), null);
});

test('identity normalization folds lookalike Unicode before checks', () => {
  // Fullwidth letters normalize to plain ASCII, so a lookalike handle cannot dodge checks.
  assert.equal(normalizeIdentity('ｍａｒｋｋ'), 'markk');
  assert.equal(normalizeIdentity('  @Markk  ', 20, true), '@markk');
  assert.equal(normalizeIdentity('Café', 10, false), 'Café');
  assert.equal(normalizeIdentity('x'.repeat(100), 20), 'x'.repeat(20));
});

test('upload sniffing accepts real pictures and videos and rejects other files', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const gif = new TextEncoder().encode('GIF89a....');
  const webp = new TextEncoder().encode('RIFF....WEBP');
  const mp4 = new TextEncoder().encode('\0\0\0\x18ftypmp42');
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x84, ...new TextEncoder().encode('webm')]);
  const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
  const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
  assert.equal(sniffVisualType(png), 'image/png');
  assert.equal(sniffVisualType(jpeg), 'image/jpeg');
  assert.equal(sniffVisualType(gif), 'image/gif');
  assert.equal(sniffVisualType(webp), 'image/webp');
  assert.equal(sniffVisualType(mp4), 'video/mp4');
  assert.equal(sniffVisualType(webm), 'video/webm');
  assert.equal(sniffVisualType(html), '');
  assert.equal(sniffVisualType(exe), '');
});

test('JWT header check rejects alg none and accepts HS256 JWT only', () => {
  const good = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const none = b64u(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const rs = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const noTyp = b64u(JSON.stringify({ alg: 'HS256' }));
  assert.equal(isValidJwtHeader(good), true);
  assert.equal(isValidJwtHeader(none), false);
  assert.equal(isValidJwtHeader(rs), false);
  assert.equal(isValidJwtHeader(noTyp), false);
  assert.equal(isValidJwtHeader('***'), false);
  assert.equal(hasThreeJwtParts(`${good}.body.sig`), true);
  assert.equal(hasThreeJwtParts('two.parts'), false);
  assert.equal(hasThreeJwtParts(`${good}..sig`), false);
});

test('API and Worker enforce station ownership, token headers, body limits and upload sniffing', () => {
  const api = read('functions/api/[[path]].ts');
  const cohost = read('functions/api/cohost.ts');
  const worker = read('worker/index.ts');
  assert.match(api, /station-relay-access/);
  assert.match(api, /owner_id = \$\{uid\}[^`]*coalesce\(nullif\(relay_key, ''\), host_name\)|coalesce\(nullif\(relay_key, ''\), host_name\) = \$\{station\}/);
  assert.match(worker, /\/api\/station-relay-access\?station=/);
  assert.match(worker, /sniffVisualType\(body\)/);
  assert.match(cohost, /isValidJwtHeader\(head\)/);
  assert.match(api, /isValidJwtHeader\(head\)/);
  assert.match(api, /parseJsonBody/);
  assert.match(api, /MAX_JSON_BODY_CHARS/);
  assert.match(api, /MAX_PASSWORD_LENGTH/);
  assert.equal(/Math\.random/.test(api), false, 'no Math.random in the API handler');
  assert.equal(/relay\.start|relay\.stop/.test(cohost), true);
});

test('RLS migration turns on row level security for every table in the schema', () => {
  const schema = read('db/schema.sql');
  const migration = read('db/migrations/20261229_enable_rls.sql');
  const tables = [...schema.matchAll(/create table if not exists (\w+)/g)].map((match) => match[1]);
  const extra = ['studio_sessions'];
  for (const table of [...new Set([...tables, ...extra])]) {
    assert.match(
      migration,
      new RegExp(`alter table if exists ${table} enable row level security;`),
      `${table} must have RLS enabled`,
    );
  }
});

test('No secrets are committed in the working tree', () => {
  const root = new URL('../', import.meta.url).pathname;
  const files = ['wrangler.toml', 'wrangler.pages.toml', '.env.example'];
  for (const file of files) {
    const text = read(file);
    assert.equal(/npg_[A-Za-z0-9]{8,}/.test(text), false, `${file} holds a Neon key`);
    assert.equal(/postgres(ql)?:\/\/[^U\s]/.test(text), false, `${file} holds a real database URL`);
    assert.equal(/JWT_SECRET\s*=\s*['"][A-Za-z0-9+/=_-]{20,}/.test(text), false, `${file} holds a JWT secret`);
  }
  const apiDir = readdirSync(new URL('../functions/api/', import.meta.url));
  assert.ok(apiDir.length > 0);
});
