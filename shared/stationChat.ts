/**
 * Station page chat send flow.
 * Pure helpers so the listener page and the tests use the same rules:
 * optimistic line, server confirmation, rollback and plain error text.
 */
import type { StationChatMessage } from './cohost.ts';
import { randomTokenHex } from './security.ts';

export const CHAT_SIGN_IN_TEXT = 'Sign in to chat.';
export const CHAT_SEND_FAILED_TEXT = 'Could not send. Try again.';
export const CHAT_RATE_LIMIT_TEXT = 'You can send 5 messages a minute. Wait a moment, then try again.';

export type ChatSendPrompt = { text: string; signIn: boolean };

type ChatUserLike = {
  displayName?: string | null;
  handle?: string | null;
  email?: string | null;
} | null | undefined;

/** Name shown on a chat line: display name first, then username, then email. */
export function chatAuthorName(user: ChatUserLike, fallback = 'Listener'): string {
  const name = String(user?.displayName || '').trim()
    || String(user?.handle || '').trim().replace(/^@+/, '')
    || String(user?.email || '').trim()
    || fallback;
  return name.replace(/\s+/g, ' ').slice(0, 40);
}

/** The exact JSON body the station chat API expects. */
export function stationChatBody(stationId: string, text: string): { stationId: string; text: string } {
  return { stationId: String(stationId || '').trim(), text: String(text || '').trim().slice(0, 400) };
}

/** Turn API and network failures into plain words shown right under the box. */
export function chatSendError(error: unknown): ChatSendPrompt {
  const err = error as { status?: number; code?: string; message?: string } | null | undefined;
  const code = String(err?.code || '');
  const message = String(err?.message || '');
  if (
    err?.status === 401 ||
    code === 'not_signed_in' ||
    code === 'session_expired' ||
    code === 'session_revoked' ||
    code === 'session_replaced' ||
    /not signed in|sign in again|session/i.test(message)
  ) {
    return { text: CHAT_SIGN_IN_TEXT, signIn: true };
  }
  if (err?.status === 429 || code === 'rate_limited' || /slow down|too many|rate limit/i.test(message)) {
    return { text: CHAT_RATE_LIMIT_TEXT, signIn: false };
  }
  return { text: CHAT_SEND_FAILED_TEXT, signIn: false };
}

export function optimisticChatMessage(input: {
  stationId: string;
  text: string;
  authorName: string;
  userId?: string | null;
  now?: number;
  id?: string;
}): StationChatMessage {
  const at = input.now ?? Date.now();
  const author = input.authorName.trim() || 'Listener';
  return {
    id: input.id || `pending-${at}-${randomTokenHex(3)}`,
    stationId: input.stationId,
    userId: input.userId ?? null,
    authorKey: input.userId ? `user:${input.userId}` : 'pending',
    authorName: author,
    body: input.text,
    kind: 'listener',
    createdAt: new Date(at).toISOString(),
    deleted: false,
  };
}

export type ChatSendResult =
  | { ok: true; pendingId: string; message: StationChatMessage }
  | { ok: false; pendingId?: string; error: ChatSendPrompt };

/**
 * Send one chat line with an optimistic insert, server confirmation and rollback.
 * Never drops the line silently: a failure returns plain words and rolls back.
 */
export async function sendStationChat(input: {
  signedIn: boolean;
  stationId: string;
  text: string;
  authorName: string;
  post: (stationId: string, text: string) => Promise<StationChatMessage>;
  onOptimistic?: (message: StationChatMessage) => void;
  onConfirm?: (pendingId: string, message: StationChatMessage) => void;
  onRollback?: (pendingId: string) => void;
  now?: () => number;
}): Promise<ChatSendResult> {
  const text = String(input.text || '').trim();
  if (!input.signedIn) {
    return { ok: false, error: { text: CHAT_SIGN_IN_TEXT, signIn: true } };
  }
  if (!text) {
    return { ok: false, error: { text: CHAT_SEND_FAILED_TEXT, signIn: false } };
  }
  const now = input.now ? input.now() : Date.now();
  const pendingId = `pending-${now}-${randomTokenHex(3)}`;
  const optimistic = optimisticChatMessage({
    stationId: input.stationId,
    text,
    authorName: input.authorName,
    now,
    id: pendingId,
  });
  input.onOptimistic?.(optimistic);
  try {
    const message = await input.post(input.stationId, text);
    if (!message || typeof message.id !== 'string' || !message.id || typeof message.body !== 'string') {
      throw new Error('The chat server returned an empty message.');
    }
    input.onConfirm?.(pendingId, message);
    return { ok: true, pendingId, message };
  } catch (error) {
    input.onRollback?.(pendingId);
    return { ok: false, pendingId, error: chatSendError(error) };
  }
}
