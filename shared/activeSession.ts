/** Rules for single active session per account (shared by the API, website and Studio). */
export const SESSION_ENDED_MESSAGE = 'Your account signed in on another device. You were signed out here.';
export const SESSION_REVOKED_BY_NEW_LOGIN = 'new_login';

export type SessionRejectionCode = 'session_revoked' | 'session_expired' | 'session_replaced';

export type SessionRejection = { code: SessionRejectionCode; message: string };

export type SessionRecord = {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
  revokedReason: string | null;
};

/**
 * A token is valid only if its session row is not revoked, not expired, and is
 * the newest active row for that account. Returns null when the session is usable.
 */
export function sessionRejection(
  session: SessionRecord | null,
  newestActiveId: string | null,
  now: number,
): SessionRejection | null {
  if (!session) {
    return { code: 'session_revoked', message: 'Session is no longer active. Sign in again.' };
  }
  if (session.revokedAt !== null) {
    if (session.revokedReason === SESSION_REVOKED_BY_NEW_LOGIN) {
      return { code: 'session_replaced', message: SESSION_ENDED_MESSAGE };
    }
    return { code: 'session_revoked', message: 'Session was revoked. Sign in again.' };
  }
  if (session.expiresAt <= now) {
    return { code: 'session_expired', message: 'Session expired. Sign in again.' };
  }
  if (newestActiveId !== session.id) {
    return { code: 'session_replaced', message: SESSION_ENDED_MESSAGE };
  }
  return null;
}

/** Pick the newest active session id for an account (newest createdAt, then id). */
export function newestActiveSessionId(sessions: SessionRecord[]): string | null {
  let newest: SessionRecord | null = null;
  for (const session of sessions) {
    if (session.revokedAt !== null) continue;
    if (
      !newest ||
      session.createdAt > newest.createdAt ||
      (session.createdAt === newest.createdAt && session.id > newest.id)
    ) {
      newest = session;
    }
  }
  return newest?.id ?? null;
}
