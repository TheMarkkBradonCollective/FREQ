/**
 * Plain API timeout, retry and error rules shared by the listener app and the
 * website. A slow or broken network must show a short plain message with Retry,
 * never a spinner that never ends.
 */

export type ApiFailureKind = 'offline' | 'timeout' | 'network' | 'server' | 'client' | 'auth' | 'config' | 'cancelled';

export const API_TIMEOUT_MS = 10_000;
export const API_MAX_RETRIES = 1;
export const API_RETRY_BASE_MS = 500;
export const API_RETRY_MAX_MS = 2_000;

/** Only safe reads retry on their own. A send is never repeated silently. */
export function isRetryableMethod(method?: string | null): boolean {
  const upper = (method || 'GET').toUpperCase();
  return upper === 'GET' || upper === 'HEAD';
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/** Backoff before retry number [attempt] (1 = first retry): 0.5s, then 1s, 2s cap. */
export function retryDelayMs(attempt: number, baseMs: number = API_RETRY_BASE_MS, maxMs: number = API_RETRY_MAX_MS): number {
  if (!Number.isFinite(attempt) || attempt <= 1) return Math.min(baseMs, maxMs);
  const delay = baseMs * 2 ** Math.min(attempt - 1, 8);
  return Math.min(delay, maxMs);
}

export interface RetryInput {
  /** Retry number that already failed (1 = first failure). */
  attempt: number;
  method?: string | null;
  kind: 'timeout' | 'network' | 'http';
  status?: number | null;
  maxRetries?: number;
}

export function shouldRetryApi(input: RetryInput): boolean {
  const maxRetries = input.maxRetries ?? API_MAX_RETRIES;
  if (!Number.isFinite(input.attempt) || input.attempt < 1 || input.attempt > maxRetries) return false;
  if (!isRetryableMethod(input.method)) return false;
  if (input.kind === 'timeout' || input.kind === 'network') return true;
  if (input.kind === 'http') return typeof input.status === 'number' && isRetryableStatus(input.status);
  return false;
}

/** Short, plain text for a failed request. Never "Failed to fetch". */
export function apiFailureText(kind: ApiFailureKind, status?: number | null): string {
  switch (kind) {
    case 'offline':
      return 'You are offline. Check your connection and try again.';
    case 'timeout':
      return 'FREQ took too long to answer. Check your connection and try again.';
    case 'network':
      return 'Can’t reach FREQ. Check your connection and try again.';
    case 'server':
      return 'FREQ has a problem right now. Try again in a moment.';
    case 'auth':
      return 'Please log in again to continue.';
    case 'config':
      return 'The FREQ API is not configured in this build.';
    case 'cancelled':
      return 'The request was cancelled.';
    case 'client':
    default:
      return status ? `That request did not work (${status}). Try again.` : 'That request did not work. Try again.';
  }
}

export function failureKindForStatus(status: number): ApiFailureKind {
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500 || status === 408 || status === 429) return 'server';
  return 'client';
}

/** True when a failed request is worth showing a Retry button for. */
export function isRetryableFailure(kind: ApiFailureKind, status?: number | null): boolean {
  if (kind === 'offline' || kind === 'timeout' || kind === 'network' || kind === 'server') return true;
  return kind === 'client' && typeof status === 'number' && status !== 400 && status !== 404;
}
