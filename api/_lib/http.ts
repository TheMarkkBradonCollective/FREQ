import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './sheets.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

/** Minimal request/response shapes for Vercel Node functions (avoids a @vercel/node dependency). */
export interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
}
export interface Res {
  status(code: number): Res;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  end(): void;
}

export type Handler = (req: Req, res: Res) => Promise<void>;

/** CORS (Android listener + Studio call the API from a non-web origin), OPTIONS, and error mapping. */
export function route(handler: Handler): Handler {
  return async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    try {
      await handler(req, res);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof Error ? error.message : 'Server error';
      res.status(status).json({ error: message });
    }
  };
}

export function body<T>(req: Req): T {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body) as T; } catch { throw new HttpError(400, 'Invalid JSON'); }
  }
  return (req.body ?? {}) as T;
}

// ---------------------------------------------------------------- passwords (scrypt)
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

// ---------------------------------------------------------------- sessions (HS256 JWT)
const SESSION_SECONDS = 60 * 60 * 24 * 30;

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new HttpError(500, 'Server is missing JWT_SECRET (32+ chars).');
  return value;
}

export function signSession(userId: string, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: userId, email, iat: now, exp: now + SESSION_SECONDS })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function sessionUserId(req: Req): string {
  const raw = req.headers.authorization;
  const auth = Array.isArray(raw) ? raw[0] : raw;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : '';
  const [header, payload, sig] = token.split('.');
  if (!header || !payload || !sig) throw new HttpError(401, 'Not signed in');
  const expected = createHmac('sha256', secret()).update(`${header}.${payload}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'Invalid session');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string; exp?: number };
  if (!claims.sub || !claims.exp || claims.exp < Date.now() / 1000) throw new HttpError(401, 'Session expired');
  return claims.sub;
}
