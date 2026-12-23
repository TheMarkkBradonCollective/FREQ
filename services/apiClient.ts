/**
 * Client for the FREQ API (Cloudflare Pages Functions in functions/api, backed by Neon Postgres).
 * Web: same origin. Android listener / Studio: set VITE_FREQ_API_BASE (e.g. https://freq.pages.dev).
 */
import { SESSION_ENDED_MESSAGE } from '../shared/activeSession';

export { SESSION_ENDED_MESSAGE };

const TOKEN_KEY = 'freq.session';

export type SessionEndedListener = (message: string) => void;

const sessionEndedListeners = new Set<SessionEndedListener>();
const pendingControllers = new Set<AbortController>();
let lastEndedToken: string | null = null;

/** Subscribe to dead-session events (a newer login replaced this session). */
export function onSessionEnded(listener: SessionEndedListener): () => void {
  sessionEndedListeners.add(listener);
  return () => sessionEndedListeners.delete(listener);
}

/** Abort in-flight saves and clear the "already signed out" guard when signing in again. */
export function resetSessionEndedGuard(): void {
  lastEndedToken = null;
}

/** Cancel pending authenticated saves (used when the session ends). */
export function cancelPendingSaves(): void {
  for (const controller of pendingControllers) controller.abort();
  pendingControllers.clear();
}

function notifySessionEnded(message: string): void {
  for (const listener of sessionEndedListeners) listener(message);
}

export function apiBase(): string {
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
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new ApiError(0, 'The FREQ API is not configured in this build.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getSessionToken();
  const authenticated = init.auth !== false && Boolean(token);
  if (authenticated && token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  if (authenticated) pendingControllers.add(controller);
  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
  } finally {
    pendingControllers.delete(controller);
  }
  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const code = (data as { code?: string } | null)?.code;
    const message = (data as { error?: string } | null)?.error || `Request failed (${response.status})`;
    if (response.status === 401) {
      if (authenticated && token) {
        // Dead session: this account signed in on another device.
        setSessionToken(null);
        cancelPendingSaves();
        if (lastEndedToken !== token) {
          lastEndedToken = token;
          notifySessionEnded(SESSION_ENDED_MESSAGE);
        }
        throw new ApiError(401, SESSION_ENDED_MESSAGE, code ?? 'session_replaced');
      }
      throw new ApiError(401, message, code);
    }
    throw new ApiError(response.status, message, code);
  }
  return data as T;
}
