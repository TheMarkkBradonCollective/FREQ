import React, { useState } from 'react';

const REACTIONS = ['+1', '♥', '★', '♪', '●'];

interface LiveReactionsProps {
  onReact: (emoji: string) => void;
  disabled?: boolean;
  onNeedSignIn: () => void;
  signedIn: boolean;
}

/** Floating listener reactions over the station stage. Radio energy, no video. */
const LiveReactions: React.FC<LiveReactionsProps> = ({ onReact, disabled = false, onNeedSignIn, signedIn }) => {
  const [floats, setFloats] = useState<{ id: number; emoji: string; left: number; drift: number }[]>([]);

  const react = (emoji: string) => {
    if (disabled) return;
    if (!signedIn) {
      onNeedSignIn();
      return;
    }
    const id = Date.now() + Math.random();
    const next = { id, emoji, left: 30 + Math.random() * 40, drift: Math.round((Math.random() - 0.5) * 110) };
    setFloats((current) => [...current.slice(-14), next]);
    onReact(emoji);
    window.setTimeout(() => setFloats((current) => current.filter((item) => item.id !== id)), 2100);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {floats.map((item) => (
        <span
          key={item.id}
          className="freq-reaction-float"
          style={{ left: `${item.left}%`, ['--drift' as string]: `${item.drift}px` }}
        >
          {item.emoji}
        </span>
      ))}
      <div className="pointer-events-auto absolute right-3 top-3 flex flex-col gap-1.5 sm:flex-row">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => react(emoji)}
            aria-label={`React ${emoji}`}
            className="grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-black/45 text-base backdrop-blur transition hover:-translate-y-0.5 hover:border-freq-neon hover:bg-freq-neon/15"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
};

export const REACTION_EMOJIS = REACTIONS;
export default LiveReactions;
