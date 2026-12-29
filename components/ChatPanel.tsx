import React, { useEffect, useRef, useState } from 'react';
import { Crown, Gem, Music, Send, ShieldCheck, Star, X } from './FreqIcons';
import type { ChatMessage } from '../types';
import type { UserAccount } from '../types/user';
import type { ChatSendPrompt } from '../shared/stationChat';

const REACTIONS = ['+1', '♥', '★', '♪'];

interface ChatPanelProps {
  messages: ChatMessage[];
  user: UserAccount | null;
  onSend: (text: string, isRequest: boolean) => Promise<boolean | void> | boolean | void;
  onNeedSignIn: () => void;
  pinned?: React.ReactNode;
  className?: string;
  compact?: boolean;
  /** WiFi / Studio session: chat without a cloud account. */
  guestChat?: boolean;
  /** Plain error shown right under the message box. */
  error?: ChatSendPrompt | null;
}

const Badge: React.FC<{ kind: 'host' | 'mod' | 'sub' | 'vip' }> = ({ kind }) => {
  const common = 'mr-1 inline h-3.5 w-3.5 -translate-y-px align-middle';
  if (kind === 'host') return <Crown className={`${common} text-[#adc899]`} fill="currentColor" aria-label="Host" />;
  if (kind === 'mod') return <ShieldCheck className={`${common} text-[#6e8a5e]`} aria-label="Moderator" />;
  if (kind === 'sub') return <Star className={`${common} text-tw-purple-l`} fill="currentColor" aria-label="Subscriber" />;
  return <Gem className={`${common} text-[#adc899]`} aria-label="VIP" />;
};

const ChatPanel: React.FC<ChatPanelProps> = ({ messages, user, onSend, onNeedSignIn, pinned, className = '', compact = false, guestChat = false, error = null }) => {
  const [draft, setDraft] = useState('');
  const [requestMode, setRequestMode] = useState(false);
  const [sending, setSending] = useState(false);
  const [localError, setLocalError] = useState<ChatSendPrompt | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const lastId = messages[messages.length - 1]?.id || '';

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, lastId]);

  const canSend = Boolean(user) || guestChat;

  const submit = async () => {
    if (sending) return;
    if (!canSend) {
      onNeedSignIn();
      return;
    }
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setLocalError(null);
    try {
      const ok = await onSend(text, requestMode);
      if (ok !== false) {
        setDraft('');
        setRequestMode(false);
      }
    } catch {
      // Parent send flow normally returns false and sets error; this keeps an
      // unexpected throw from failing silently.
      setLocalError({ text: 'Could not send. Try again.', signIn: false });
    } finally {
      setSending(false);
    }
  };

  const shownError = error ?? localError;

  return (
    <div className={`flex min-h-0 flex-col bg-tw-card ${className}`}>
      <div className={`${compact ? 'hidden' : 'flex'} h-[50px] shrink-0 items-center justify-center gap-2 border-b border-tw-border text-[13px] font-bold uppercase tracking-[0.16em] text-white`}>
        <span className="freq-live-dot" /> Station chat
      </div>

      <div className="chat-scroll freq-edge-fade min-h-0 flex-1 overflow-y-auto py-2">
        {messages.map((message) =>
          message.isRequest ? (
            <div key={message.id} className="mx-3 my-1 rounded border border-tw-purple/40 bg-tw-purple/10 px-3 py-1.5 text-[13px] leading-5">
              <Music className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px text-tw-purple-l" />
              <span className="font-bold" style={{ color: message.color }}>{message.user}</span>
              <span className="text-tw-muted"> requested </span>
              <span className="font-semibold text-tw-text">{message.text}</span>
            </div>
          ) : (
            <div key={message.id} className="px-3 py-[3px] text-[13px] leading-5 hover:bg-white/5">
              {message.isHost && <Badge kind="host" />}
              {message.badges?.map((kind) => <Badge key={kind} kind={kind} />)}
              <span className="font-bold" style={{ color: message.color ?? '#9aa394' }}>{message.user}</span>
              <span className="text-tw-muted">: </span>
              <span className="break-words text-tw-text">{message.text}</span>
            </div>
          ),
        )}
        {messages.length === 0 && (
          <div className="px-4 py-6 text-center text-xs leading-relaxed text-tw-muted">
            {canSend ? 'No messages yet. Say hello to the room.' : 'No messages yet. Sign in to chat. You can listen without an account.'}
          </div>
        )}
        <div ref={end} />
      </div>

      {pinned && <div className="shrink-0 border-t border-tw-border p-3">{pinned}</div>}

      <div className="shrink-0 border-t border-tw-border p-3">
        {!canSend && (
          <div className="mb-2 flex w-full items-center justify-between gap-2 rounded-lg border border-tw-purple/40 bg-tw-purple/10 px-3 py-2 text-xs font-semibold text-tw-text">
            <span>Sign in to chat.</span>
            <button
              type="button"
              onClick={onNeedSignIn}
              className="shrink-0 rounded-full border border-freq-neon/50 bg-freq-neon/10 px-2.5 py-1 text-[11px] font-bold text-freq-neon transition hover:bg-freq-neon/20"
            >
              Sign in
            </button>
          </div>
        )}
        <div className={`flex items-center gap-1 rounded-md border-2 bg-tw-border/60 pl-2 pr-1 ${requestMode ? 'border-tw-purple' : 'border-transparent focus-within:border-tw-purple'}`}>
          {requestMode && (
            <span className="flex shrink-0 items-center gap-1 rounded bg-tw-purple/25 px-1.5 py-0.5 text-[11px] font-bold uppercase text-tw-purple-l">
              <Music className="h-3 w-3" /> Request
              <button type="button" onClick={() => setRequestMode(false)} aria-label="Cancel request">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          <input
            value={draft}
            readOnly={!canSend}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
            maxLength={400}
            placeholder={!canSend ? 'Sign in to chat' : !user ? 'Chat as guest (WiFi)' : requestMode ? 'Artist - Track name' : 'Send a message'}
            className="h-9 min-w-0 flex-1 bg-transparent px-1 text-sm text-tw-text placeholder:text-tw-muted focus:outline-none read-only:cursor-not-allowed"
          />
          <button
            type="button"
            onClick={() => (canSend ? setRequestMode((on) => !on) : onNeedSignIn())}
            className={`grid h-8 w-8 place-items-center rounded ${requestMode ? 'text-tw-purple-l' : 'text-tw-muted hover:bg-white/10 hover:text-tw-text'}`}
            aria-label="Request a song"
            title="Request a song"
          >
            <Music className="h-4 w-4" />
          </button>
        </div>
        {shownError && (
          <p
            role="alert"
            className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded border border-[#c48080]/45 bg-[#c48080]/10 px-2 py-1.5 text-[11px] font-semibold text-[#e2b7b7]"
          >
            <span>{shownError.text}</span>
            {shownError.signIn && (
              <button type="button" onClick={onNeedSignIn} className="font-bold text-freq-neon underline">
                Sign in
              </button>
            )}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  if (!canSend) return onNeedSignIn();
                  void onSend(emoji, false);
                }}
                className="grid h-8 w-8 place-items-center rounded-md bg-tw-side text-base hover:bg-tw-hover"
                aria-label={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={sending || !draft.trim()}
            className="flex h-8 items-center gap-1.5 rounded-md bg-tw-purple px-4 text-sm font-semibold text-white hover:bg-tw-purple-hover disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" /> {sending ? 'Sending' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatPanel;
