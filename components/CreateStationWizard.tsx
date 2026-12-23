import React, { useState } from 'react';
import { ArrowLeft, Loader2, Music, Plus, Radio } from 'lucide-react';
import type { StationChannel } from '../shared/liveBreakdown';
import { createChannel, rememberSelectedChannel, selectChannel } from '../services/channelService';

interface CreateStationWizardProps {
  onComplete: (data: { name?: string; channel?: StationChannel }) => void;
  onCancel: () => void;
}

/** One simple step: name a channel. FREQ Studio does the rest. */
const CreateStationWizard: React.FC<CreateStationWizardProps> = ({ onComplete, onCancel }) => {
  const [name, setName] = useState('');
  const [genre, setGenre] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Give your channel a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createChannel({ name: clean, genre: genre.trim(), description: description.trim() });
      let channel = created.channel ?? null;
      if (channel) {
        try {
          const selected = await selectChannel(channel.id);
          channel = selected.channel ?? channel;
        } catch {
          /* the channel exists even if selecting it failed */
        }
        rememberSelectedChannel(channel);
      }
      onComplete({ name: clean, channel: channel ?? undefined });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the channel.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col items-center justify-center p-4 pb-24 sm:p-6">
      <div className="w-full max-w-xl">
        <div className="mb-6 text-center">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.24em] text-freq-neon">One step · up to 3 channels</p>
          <h1 className="mt-2 text-3xl font-black tracking-tighter text-white sm:text-4xl">MAKE A CHANNEL</h1>
          <p className="mt-2 text-sm text-tw-muted">Name it once. Then open FREQ Studio, pick this channel and press Go Live.</p>
        </div>

        <form onSubmit={submit} className="freq-glass rounded-3xl p-5 sm:p-8">
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-tw-text">
                <Radio className="h-4 w-4 text-freq-neon" /> Channel name
              </span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                placeholder="e.g. Midnight Radio"
                autoFocus
                className="w-full rounded-xl border border-tw-border bg-black p-3.5 text-base text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-tw-text">
                <Music className="h-4 w-4 text-freq-electric" /> Genre (optional)
              </span>
              <input
                type="text"
                value={genre}
                onChange={(event) => setGenre(event.target.value)}
                maxLength={60}
                placeholder="House, talk, lofi, hip-hop…"
                className="w-full rounded-xl border border-tw-border bg-black p-3.5 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-tw-text">Description (optional)</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={400}
                rows={3}
                placeholder="What is this channel about?"
                className="w-full resize-none rounded-xl border border-tw-border bg-black p-3.5 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-tw-live/40 bg-tw-live/10 px-3 py-2 text-sm font-semibold text-[#f0b8b8]">
              {error}
            </p>
          )}

          <ol className="mt-5 grid gap-2 text-xs text-tw-muted sm:grid-cols-3">
            {['Sign in', 'Make a channel', 'Go Live in Studio'].map((step, index) => (
              <li key={step} className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-freq-neon/15 font-mono text-[10px] font-bold text-freq-neon">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>

          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-freq-neon text-base font-black tracking-wide text-black transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            CREATE CHANNEL
          </button>
        </form>

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-tw-muted transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to home
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreateStationWizard;
