import React, { useEffect, useRef, useState } from 'react';
import { Crown, Gem, Music, Send, ShieldCheck, Star, X } from 'lucide-react';
import type { ChatMessage } from '../types';
import type { UserAccount } from '../types/user';

const REACTIONS = ['🔥', '❤️', '💯', '👏'];

interface ChatPanelProps {
  messages: ChatMessage[];
  user: UserAccount | null;
  onSend: (text: string, isRequest: boolean) => void;
  onNeedSignIn: () => void;
  pinned?: React.ReactNode;
  className?: string;
  compact?: boolean;
  /** WiFi / Studio session: chat without a cloud account. */
  guestChat?: boolean;
}

const Badge: React.FC<{ kind: 'host' | 'mod' | 'sub' | 'vip' }> = ({ kind }) => {
  const common = 'mr-1 inline h-3.5 w-3.5 -translate-y-px align-middle';
  if (kind === 'host') return <Crown className={`${common} text-[#ff4ecd]`} fill="currentColor" aria-label="Host" />;
  if (kind === 'mod') return <ShieldCheck className={`${common} text-[#19d36b]`} aria-label="Moderator" />;
  if (kind === 'sub') return <Star className={`${common} text-tw-purple-l`} fill="currentColor" aria-label="Subscriber" />;
  return <Gem className={`${common} text-[#ff4ecd]`} aria-label="VIP" />;
};

const ChatPanel: React.FC<ChatPanelProps> = ({ messages, user, onSend, onNeedSignIn, pinned, className = '', compact = false, guestChat = false }) => {
  const [draft, setDraft] = useState('');
  const [requestMode, setRequestMode] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const submit = () => {
    if (!user && !guestChat) {
      onNeedSignIn();
      return;
    }
    const text = draft.trim();
    if (!text) return;
    onSend(text, requestMode);
    setDraft('');
    setRequestMode(false);
  };

  return (
    <div className={`flex min-h-0 flex-col bg-tw-card ${className}`}>
      <div className={`${compact ? 'hidden' : 'flex'} h-[50px] shrink-0 items-center justify-center gap-2 border-b border-tw-border text-[13px] font-bold uppercase tracking-[0.16em] text-white`}>
        <span className="freq-live-dot" /> Station chat
      </div>

      <div className="chat-scroll min-h-0 flex-1 overflow-y-auto py-2">
        {messages.map((message) =>
          message.isRequest ? (
            <div key={message.id} className="mx-3 my-1 rounded border-l-4 border-tw-purple bg-tw-purple/10 px-3 py-1.5 text-[13px] leading-5">
              <Music className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px text-tw-purple-l" />
              <span className="font-bold" style={{ color: message.color }}>{message.user}</span>
              <span className="text-tw-muted"> requested </span>
              <span className="font-semibold text-tw-text">{message.text}</span>
            </div>
          ) : (
            <div key={message.id} className="px-3 py-[3px] text-[13px] leading-5 hover:bg-white/5">
              {message.isHost && <Badge kind="host" />}
              {message.badges?.map((kind) => <Badge key={kind} kind={kind} />)}
              <span className="font-bold" style={{ color: message.color ?? '#adadb8' }}>{message.user}</span>
              <span className="text-tw-muted">: </span>
              <span className="break-words text-tw-text">{message.text}</span>
            </div>
          ),
        )}
        {messages.length === 0 && (
          <div className="px-4 py-6 text-center text-xs leading-relaxed text-tw-muted">
            {user || guestChat ? 'No messages yet. Say hello to the room.' : 'No messages yet. Log in to join the chat. You can listen without an account.'}
          </div>
        )}
        <div ref={end} />
      </div>

      {pinned && <div className="shrink-0 border-t border-tw-border p-3">{pinned}</div>}

      <div className="shrink-0 border-t border-tw-border p-3">
        {!user && !guestChat && (
          <button
            type="button"
            onClick={onNeedSignIn}
            className="mb-2 flex w-full items-center justify-between rounded-lg border border-tw-purple/40 bg-tw-purple/10 px-3 py-2 text-xs font-semibold text-tw-text transition hover:border-freq-neon"
          >
            Log in to chat and react <span className="text-tw-purple-l">Log in →</span>
          </button>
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
            readOnly={!user && !guestChat}
            onFocus={() => !user && !guestChat && onNeedSignIn()}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && submit()}
            placeholder={!user && !guestChat ? 'Log in to chat' : !user ? 'Chat as guest (WiFi)' : requestMode ? 'Artist - Track name' : 'Send a message'}
            className="h-9 min-w-0 flex-1 bg-transparent px-1 text-sm text-tw-text placeholder:text-tw-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => (user || guestChat ? setRequestMode((on) => !on) : onNeedSignIn())}
            className={`grid h-8 w-8 place-items-center rounded ${requestMode ? 'text-tw-purple-l' : 'text-tw-muted hover:bg-white/10 hover:text-tw-text'}`}
            aria-label="Request a song"
            title="Request a song"
          >
            <Music className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  if (!user && !guestChat) return onNeedSignIn();
                  onSend(emoji, false);
                }}
                className="grid h-8 w-8 place-items-center rounded-md bg-tw-side text-base hover:bg-tw-hover"
                aria-label={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button type="button" onClick={submit} className="flex h-8 items-center gap-1.5 rounded-md bg-tw-purple px-4 text-sm font-semibold text-white hover:bg-tw-purple-hover">
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatPanel;
