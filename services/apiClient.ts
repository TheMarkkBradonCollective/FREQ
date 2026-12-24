/**
 * Client for the FREQ API (Cloudflare Pages Functions in functions/api, backed by Neon Postgres).
 * Web: same origin. Android listener / Studio: set VITE_FREQ_API_BASE (e.g. https://freq.pages.dev).
 *
 * Every request has a timeout, safe reads retry once, and failures carry a short
 * plain message so a slow network never leaves a spinner running forever.
 */
import { SESSION_ENDED_MESSAGE } from '../shared/activeSession';
import {
  API_MAX_RETRIES,
  API_TIMEOUT_MS,
  apiFailureText,
  failureKindForStatus,
  isRetryableMethod,
  retryDelayMs,
  shouldRetryApi,
  type ApiFailureKind,
} from '../shared/apiPolicy';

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
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public kind: ApiFailureKind = 'client',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequestInit {
  method?: string;
  body?: unknown;
  auth?: boolean;
  /** Per-request timeout. Defaults to 10 seconds. */
  timeoutMs?: number;
  /** Automatic retries for safe reads. Defaults to 1 for GET/HEAD and 0 for sends. */
  retries?: number;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function api<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
  const base = apiBase();
  if (!base) throw new ApiError(0, apiFailureText('config'), 'config', 'config');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getSessionToken();
  const authenticated = init.auth !== false && Boolean(token);
  if (authenticated && token) headers.Authorization = `Bearer ${token}`;
  const method = (init.method ?? 'GET').toUpperCase();
  const timeoutMs = Math.max(1_000, init.timeoutMs ?? API_TIMEOUT_MS);
  const maxRetries = init.retries ?? (isRetryableMethod(method) ? API_MAX_RETRIES : 0);
  let attempt = 0;

  for (;;) {
    const controller = new AbortController();
    if (authenticated) pendingControllers.add(controller);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    let response: Response;
    try {
      response = await fetch(`${base}/api${path}`, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
    } catch {
      const kind: ApiFailureKind = timedOut
        ? 'timeout'
        : typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'offline'
          : 'network';
      attempt += 1;
      if (shouldRetryApi({ attempt, method, kind: kind === 'timeout' ? 'timeout' : 'network', maxRetries })) {
        await wait(retryDelayMs(attempt));
        continue;
      }
      throw new ApiError(0, apiFailureText(kind), kind, kind);
    } finally {
      clearTimeout(timer);
      pendingControllers.delete(controller);
    }

    const text = await response.text().catch(() => '');
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!response.ok) {
      const code = (data as { code?: string } | null)?.code;
      const message = (data as { error?: string } | null)?.error || '';
      if (response.status === 401) {
        if (authenticated && token) {
          // Dead session: this account signed in on another device.
          setSessionToken(null);
          cancelPendingSaves();
          if (lastEndedToken !== token) {
            lastEndedToken = token;
            notifySessionEnded(SESSION_ENDED_MESSAGE);
          }
          throw new ApiError(401, SESSION_ENDED_MESSAGE, code ?? 'session_replaced', 'auth');
        }
        throw new ApiError(401, message || apiFailureText('auth'), code, 'auth');
      }
      attempt += 1;
      if (shouldRetryApi({ attempt, method, kind: 'http', status: response.status, maxRetries })) {
        await wait(retryDelayMs(attempt));
        continue;
      }
      const kind = failureKindForStatus(response.status);
      const plain = message || (kind === 'server' ? apiFailureText('server') : apiFailureText(kind, response.status));
      throw new ApiError(response.status, plain, code, kind);
    }
    return data as T;
  }
}
