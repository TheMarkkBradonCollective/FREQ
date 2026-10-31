/**
 * Client for the FREQ API (Cloudflare Pages Functions in functions/api, backed by Neon Postgres).
 * Web: same origin. Android listener / Studio: set VITE_FREQ_API_BASE (e.g. https://freq.pages.dev).
 */
const TOKEN_KEY = 'freq.session';

function apiBase(): string {
  const raw = import.meta.env.VITE_FREQ_API_BASE || '';
  if (raw) return raw.replace(/\/+$/, '');
  if (typeof window === 'undefined') return '';
  const { protocol, hostname } = window.location;
  // Bundled assets (APK / file://) have no API on their own origin.
  if (!protocol.startsWith('http') || hostname === 'appassets.androidplatform.net') return '';
  return window.location.origin;
}

export function isBackendConfigured(): boolean {
  return Boolean(apiBase());
}

export function getSessionToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage unavailable */ }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new ApiError(0, 'The FREQ API is not configured in this build.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getSessionToken();
  if (init.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    if (response.status === 401) setSessionToken(null);
    const message = (data as { error?: string } | null)?.error || `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}
