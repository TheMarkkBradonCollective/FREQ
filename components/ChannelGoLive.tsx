import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Headphones,
  Loader2,
  Plus,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import type { Station } from '../types';
import type { StationChannel } from '../shared/liveBreakdown';
import { MAX_CHANNELS } from '../shared/liveBreakdown';
import { dedupeStations } from '../shared/stationList';
import {
  createChannel,
  deleteChannel,
  listChannels,
  readSelectedChannelId,
  rememberSelectedChannel,
  renameChannel,
  selectChannel,
  type ChannelResult,
} from '../services/channelService';
import { useAuth } from '../context/AuthContext';
import { EmailConfirmationRequired } from '../services/authService';
import { MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR, PASSWORD_MIN_PLACEHOLDER } from '../shared/passwordRules';

interface HostChannelBarProps {
  signedIn: boolean;
  onOpenStudio: (channel: StationChannel | null) => void;
  onChannelsChanged?: () => void;
  variant?: 'bar' | 'dashboard';
  desktopStudio?: boolean;
}

/** Main-page Go Live button + channel picker (create, rename, pick which channel is live). */
export const HostChannelBar: React.FC<HostChannelBarProps> = ({
  signedIn,
  onOpenStudio,
  onChannelsChanged,
  variant = 'bar',
  desktopStudio = false,
}) => {
  const [open, setOpen] = useState(false);
  const [channels, setChannels] = useState<StationChannel[]>([]);
  const [maxChannels, setMaxChannels] = useState(MAX_CHANNELS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [newGenre, setNewGenre] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const { user, signIn, signUp, backendReady } = useAuth();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newDesc, setNewDesc] = useState('');

  const selected = channels.find((channel) => channel.id === selectedId) ?? null;

  const adopt = useCallback((result: ChannelResult, pickId?: string | null) => {
    const nextChannels = result.channels ?? [];
    setChannels(nextChannels);
    setMaxChannels(result.maxChannels ?? MAX_CHANNELS);
    const wanted = pickId || selectedId;
    const pick =
      nextChannels.find((channel) => channel.id === wanted) ??
      nextChannels.find((channel) => channel.id === result.activeChannelId) ??
      nextChannels[0] ??
      null;
    setSelectedId(pick?.id ?? null);
    if (pick) rememberSelectedChannel(pick);
  }, [selectedId]);

  const load = useCallback(async () => {
    if (!signedIn) {
      setChannels([]);
      setSelectedId(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await listChannels();
      const next = data.channels ?? [];
      setChannels(next);
      setMaxChannels(data.maxChannels ?? MAX_CHANNELS);
      const stored = readSelectedChannelId();
      const pick =
        next.find((channel) => channel.id === stored) ??
        next.find((channel) => channel.id === data.activeChannelId) ??
        next[0] ??
        null;
      setSelectedId(pick?.id ?? null);
      if (pick) rememberSelectedChannel(pick);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your channels.');
    } finally {
      setLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const openPicker = () => {
    setError('');
    setAuthError('');
    setAuthNotice('');
    setOpen(true);
    if (signedIn) void load();
  };

  const switchAuthMode = (next: 'signin' | 'signup') => {
    setAuthMode(next);
    setAuthError('');
    setAuthNotice('');
  };

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError('');
    setAuthNotice('');
    if (!backendReady) {
      setAuthError('Log in is not available right now.');
      return;
    }
    if (authMode === 'signup' && !authName.trim()) {
      setAuthError('Enter a display name so listeners know who you are.');
      return;
    }
    if (authMode === 'signup' && authPassword.length < MIN_PASSWORD_LENGTH) {
      setAuthError(PASSWORD_MIN_ERROR);
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        await signUp(authEmail.trim(), authPassword, authName.trim());
      } else {
        await signIn(authEmail.trim(), authPassword);
      }
      setAuthPassword('');
      setAuthMode('signin');
    } catch (err) {
      if (err instanceof EmailConfirmationRequired) {
        setAuthNotice(err.message);
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Could not sign in. Try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openNewChannel = () => {
    setCreateOpen(true);
    setRenamingId(null);
    setNewName('');
    setNewGenre('Music');
    setNewDesc('Live from my FREQ desk.');
    setError('');
  };

  // First channel: seed plain defaults so one click makes it ready.
  useEffect(() => {
    if (!open || !signedIn || loading || channels.length > 0) return;
    setNewName((prev) => prev || user?.stationName || user?.displayName || user?.handle || '');
    setNewGenre((prev) => prev || 'Music');
    setNewDesc((prev) => prev || 'Live from my FREQ desk.');
  }, [open, signedIn, loading, channels.length, user]);

  const chooseChannel = async (channel: StationChannel) => {
    setSelectedId(channel.id);
    rememberSelectedChannel(channel);
    setError('');
    setBusy(`select:${channel.id}`);
    try {
      const result = await selectChannel(channel.id);
      adopt(result, channel.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not select that channel.');
    } finally {
      setBusy('');
    }
  };

  const onCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) {
      setError('Give your channel a name.');
      return;
    }
    setError('');
    setBusy('create');
    try {
      const created = await createChannel({ name, genre: newGenre.trim(), description: newDesc.trim() });
      const id = created.channel?.id;
      let next: ChannelResult = created;
      if (id) {
        try {
          next = await selectChannel(id);
        } catch {
          next = created;
        }
      }
      adopt(next, id);
      setNewName('');
      setNewGenre('');
      setNewDesc('');
      setCreateOpen(false);
      onChannelsChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the channel.');
    } finally {
      setBusy('');
    }
  };

  const onRename = async (channel: StationChannel) => {
    const name = renameDraft.trim();
    if (!name) {
      setError('A channel needs a name.');
      return;
    }
    setError('');
    setBusy(`rename:${channel.id}`);
    try {
      const result = await renameChannel(channel.id, { name });
      adopt(result, selectedId);
      if (selectedId === channel.id) rememberSelectedChannel({ id: channel.id, name });
      setRenamingId(null);
      setRenameDraft('');
      onChannelsChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename that channel.');
    } finally {
      setBusy('');
    }
  };

  const onDelete = async (channel: StationChannel) => {
    if (channel.isLive) {
      setError('Go off air before you delete this channel.');
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${channel.name}"? This cannot be undone.`)) return;
    setError('');
    setBusy(`delete:${channel.id}`);
    try {
      const result = await deleteChannel(channel.id);
      adopt(result, selectedId === channel.id ? null : selectedId);
      onChannelsChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete that channel.');
    } finally {
      setBusy('');
    }
  };

  const isDashboard = variant === 'dashboard';
  const summary = selected
    ? `${selected.name}${selected.isLive ? ' · LIVE' : ''}`
    : loading
      ? 'Loading channels…'
      : channels.length === 0
        ? 'No channel yet — make one'
        : `${channels.length} of ${maxChannels} channels`;

  return (
    <>
      <section
        className={`freq-glass relative overflow-hidden rounded-2xl border border-freq-neon/20 ${
          isDashboard ? 'p-5' : 'p-4 sm:p-5'
        }`}
      >
        <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-freq-neon/10 blur-3xl" />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[0.22em] text-freq-neon">
              <Radio className="h-3.5 w-3.5" /> Go live on FREQ
            </p>
            <h2 className="mt-1 text-lg font-black tracking-tight text-white sm:text-xl">
              {channels.length === 0 && signedIn ? 'Make your first channel' : 'Your channel, on air in a few clicks.'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-tw-muted sm:text-[13px]">
              {desktopStudio ? 'Sign in, pick a channel, then press Go Live in Studio.' : 'Sign in, pick a channel, then press Go Live in the desk.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {signedIn && selected && (
              <span className="inline-flex max-w-[220px] items-center gap-1.5 truncate rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[11px] font-bold text-tw-text">
                <i className={`h-1.5 w-1.5 rounded-full ${selected.isLive ? 'bg-tw-live' : 'bg-freq-neon'}`} />
                <span className="truncate">{summary}</span>
              </span>
            )}
            <button
              type="button"
              onClick={openPicker}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-freq-neon px-6 text-sm font-black text-black transition hover:-translate-y-0.5 hover:bg-white"
            >
              <Radio className="h-4 w-4" /> Go Live
            </button>
            {signedIn && (
              <button
                type="button"
                onClick={openPicker}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-bold text-tw-text transition hover:border-freq-neon"
              >
                {channels.length ? 'Switch channel' : 'Create channel'} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {open && (
        <div
          className="fixed inset-0 z-[95] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Go Live channel picker"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0b0f0b] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-extrabold uppercase tracking-[0.22em] text-freq-neon">Go Live</p>
                <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
                  {!signedIn ? 'Sign in to go live' : channels.length === 0 ? 'Make your first channel' : 'Which channel is going live?'}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-tw-muted">
                  {!signedIn
                    ? 'Use your FREQ account. You stay right here.'
                    : channels.length === 0
                      ? 'Type a name. It is ready for Go Live right away.'
                      : `Pick one of your channels. You can rename it or make a new one here (up to ${maxChannels}).`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close channel picker"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-tw-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-tw-live/40 bg-tw-live/10 px-3 py-2 text-sm font-semibold text-[#f0b8b8]">
                {error}
              </p>
            )}

            {!signedIn ? (
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex gap-1 rounded-full border border-white/10 bg-black/40 p-1" role="tablist" aria-label="Account options">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signin'}
                    onClick={() => switchAuthMode('signin')}
                    className={`flex-1 rounded-full py-2 text-xs font-bold transition ${authMode === 'signin' ? 'bg-freq-neon text-black' : 'text-tw-muted hover:text-white'}`}
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signup'}
                    onClick={() => switchAuthMode('signup')}
                    className={`flex-1 rounded-full py-2 text-xs font-bold transition ${authMode === 'signup' ? 'bg-freq-neon text-black' : 'text-tw-muted hover:text-white'}`}
                  >
                    Sign up
                  </button>
                </div>
                <form onSubmit={submitAuth} className="mt-3 grid gap-2 sm:grid-cols-2">
                  {authMode === 'signup' && (
                    <label className="block sm:col-span-2">
                      <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Display name</span>
                      <input
                        value={authName}
                        onChange={(event) => setAuthName(event.target.value)}
                        maxLength={60}
                        placeholder="How listeners see you"
                        autoComplete="name"
                        className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                      />
                    </label>
                  )}
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Email</span>
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Password</span>
                    <input
                      type="password"
                      value={authPassword}
                      onChange={(event) => setAuthPassword(event.target.value)}
                      placeholder={authMode === 'signup' ? PASSWORD_MIN_PLACEHOLDER : 'Your password'}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                    />
                  </label>
                  {authNotice && <p role="status" className="text-xs text-freq-neon sm:col-span-2">{authNotice}</p>}
                  {authError && <p role="alert" className="text-xs text-freq-alert sm:col-span-2">{authError}</p>}
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex h-11 items-center justify-center rounded-full bg-freq-neon px-5 text-sm font-black text-black transition hover:bg-white disabled:opacity-50 sm:col-span-2"
                  >
                    {authBusy ? 'Please wait…' : authMode === 'signin' ? 'Log in' : 'Create account'}
                  </button>
                </form>
              </div>
            ) : (
              <>
            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-[0.16em] text-tw-muted">Your channels</h3>
                  <span className="font-mono text-[11px] text-tw-muted">{channels.length} / {maxChannels}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!selected) return;
                      setRenamingId(selected.id);
                      setRenameDraft(selected.name);
                      setCreateOpen(false);
                      setError('');
                    }}
                    disabled={!selected || Boolean(busy)}
                    className="inline-flex h-8 items-center rounded-lg border border-white/15 px-3 text-xs font-bold text-tw-text transition hover:border-freq-neon disabled:opacity-40"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={openNewChannel}
                    disabled={channels.length >= maxChannels || Boolean(busy)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 px-3 text-xs font-bold text-tw-text transition hover:border-freq-neon disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5 text-freq-neon" /> New channel
                  </button>
                </div>
              </div>
              {loading && channels.length === 0 ? (
                <div className="space-y-2">
                  {[0, 1].map((row) => <div key={row} className="freq-skeleton h-16 rounded-2xl" />)}
                </div>
              ) : channels.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/15 bg-black/30 px-4 py-4 text-sm text-tw-muted">
                  No channels yet. Make your first one below — name it and you are ready.
                </p>
              ) : (
                <ul className="space-y-2">
                  {channels.map((channel) => {
                    const isSelected = channel.id === selectedId;
                    const renaming = renamingId === channel.id;
                    return (
                      <li
                        key={channel.id}
                        className={`rounded-2xl border p-3 transition ${
                          isSelected ? 'border-freq-neon bg-freq-neon/10' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        {renaming ? (
                          <form
                            className="flex flex-wrap items-center gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void onRename(channel);
                            }}
                          >
                            <input
                              value={renameDraft}
                              onChange={(event) => setRenameDraft(event.target.value)}
                              maxLength={60}
                              autoFocus
                              aria-label={`New name for ${channel.name}`}
                              className="h-10 min-w-0 flex-1 rounded-xl border border-tw-border bg-black px-3 text-sm font-semibold text-white focus:border-freq-neon focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={busy === `rename:${channel.id}`}
                              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-freq-neon px-3 text-xs font-black text-black disabled:opacity-50"
                            >
                              {busy === `rename:${channel.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
                            </button>
                            <button
                              type="button"
                              onClick={() => { setRenamingId(null); setRenameDraft(''); }}
                              className="h-10 rounded-xl border border-white/15 px-3 text-xs font-bold text-tw-muted hover:text-white"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => void chooseChannel(channel)}
                              disabled={Boolean(busy)}
                              aria-pressed={isSelected}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:opacity-60"
                            >
                              <span
                                className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                                  isSelected ? 'bg-freq-neon text-black' : 'bg-black/50 text-freq-neon ring-1 ring-white/10'
                                }`}
                              >
                                {busy === `select:${channel.id}` ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : isSelected ? (
                                  <Check className="h-4 w-4" />
                                ) : (
                                  <Radio className="h-4 w-4" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-extrabold text-white">{channel.name}</span>
                                  {channel.isLive && (
                                    <span className="rounded-full bg-tw-live px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-white">LIVE</span>
                                  )}
                                  {isSelected && !channel.isLive && (
                                    <span className="rounded-full bg-freq-neon/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-freq-neon">Selected</span>
                                  )}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] text-tw-muted">
                                  Channel {channel.channelSlot}{channel.genre ? ` · ${channel.genre}` : ''}{channel.isLive ? ` · ${channel.listeners} listening` : ''}
                                </span>
                              </span>
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              {!channel.isLive && (
                                <button
                                  type="button"
                                  onClick={() => void onDelete(channel)}
                                  disabled={busy === `delete:${channel.id}`}
                                  aria-label={`Delete ${channel.name}`}
                                  title="Delete channel"
                                  className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-tw-muted hover:border-tw-live/50 hover:text-[#f0b8b8] disabled:opacity-50"
                                >
                                  {busy === `delete:${channel.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {(channels.length === 0 || createOpen) && channels.length < maxChannels && (
              <form onSubmit={onCreate} className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-white">
                  <Plus className="h-4 w-4 text-freq-neon" />
                  {channels.length === 0 ? 'Create your first channel' : 'New channel'}
                </h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)]">
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Channel name</span>
                    <input
                      value={newName}
                      onChange={(event) => setNewName(event.target.value)}
                      maxLength={60}
                      placeholder="e.g. Midnight Radio"
                      autoFocus={channels.length === 0}
                      className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Genre (optional)</span>
                    <input
                      value={newGenre}
                      onChange={(event) => setNewGenre(event.target.value)}
                      maxLength={60}
                      placeholder="Music"
                      className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Description (optional)</span>
                    <input
                      value={newDesc}
                      onChange={(event) => setNewDesc(event.target.value)}
                      maxLength={400}
                      placeholder="Live from my FREQ desk."
                      className="h-10 w-full rounded-xl border border-tw-border bg-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
                    />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy === 'create' || !newName.trim()}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-black text-black transition hover:bg-freq-neon disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create channel
                  </button>
                  {channels.length > 0 && (
                    <button
                      type="button"
                      onClick={() => { setCreateOpen(false); setNewName(''); setNewGenre(''); setNewDesc(''); setError(''); }}
                      className="inline-flex h-10 items-center rounded-xl border border-white/15 px-4 text-sm font-bold text-tw-muted transition hover:text-white"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="mt-6 flex flex-col gap-2 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-tw-muted">
                {selected
                  ? `Selected: ${selected.name}. ${desktopStudio ? 'Next, go live in Studio.' : 'Next, press Go Live in the desk.'}`
                  : 'Pick or create a channel.'}
              </p>
              {desktopStudio ? (
                <button
                  type="button"
                  disabled={!selected}
                  onClick={() => {
                    if (!selected) return;
                    rememberSelectedChannel(selected);
                    setOpen(false);
                    onOpenStudio(selected);
                  }}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-freq-neon px-5 text-sm font-black text-black transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Open Studio <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <a
                  href="/desk"
                  onClick={() => {
                    if (selected) rememberSelectedChannel(selected);
                    setOpen(false);
                  }}
                  aria-disabled={!selected}
                  className={`inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-freq-neon px-5 text-sm font-black text-black transition hover:bg-white ${
                    selected ? '' : 'pointer-events-none opacity-40'
                  }`}
                >
                  Open desk <ArrowRight className="h-4 w-4" />
                </a>
              )}
            </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

interface LiveNowRowProps {
  stations: Station[];
  onTuneIn: (station: Station) => void;
}

/** One obvious row of every live channel with listener counts. One tap opens and listens. */
export const LiveNowRow: React.FC<LiveNowRowProps> = ({ stations, onTuneIn }) => {
  const live = dedupeStations<Station>(stations).filter((station) => station.isLive).sort((a, b) => b.listeners - a.listeners);
  return (
    <section className="freq-glass rounded-2xl p-4 sm:p-5" aria-label="Live channels">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black tracking-tight text-white sm:text-lg">
          <span className="flex items-center gap-1.5 rounded-full bg-tw-live/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[#f0b8b8]">
            <i className="freq-live-dot" /> Live now
          </span>
          <span className="text-sm font-bold text-tw-muted">{live.length} {live.length === 1 ? 'channel' : 'channels'} on air</span>
        </h2>
        <span className="hidden text-[11px] font-bold uppercase tracking-wider text-tw-muted sm:inline">Tap a channel to listen</span>
      </div>
      {live.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 bg-black/25 px-4 py-4 text-sm text-tw-muted">
          No channels are live right now. Be the first — press <b className="text-freq-neon">Go Live</b>.
        </p>
      ) : (
        <div className="tw-scroll flex gap-2.5 overflow-x-auto pb-1">
          {live.map((station) => (
            <button
              key={station.id}
              type="button"
              onClick={() => onTuneIn(station)}
              className="group flex min-w-[215px] max-w-[260px] flex-1 items-center gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 text-left transition hover:border-freq-neon hover:bg-freq-neon/10"
            >
              <span className="relative shrink-0">
                <img src={station.avatarUrl} alt="" className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/10" draggable={false} />
                <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#0b0f0b] bg-tw-live" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-white group-hover:text-freq-neon">{station.name}</span>
                <span className="block truncate text-[11px] text-tw-muted">@{station.host}{station.genre ? ` · ${station.genre}` : ''}</span>
                <span className="mt-1 flex items-center gap-1 text-[11px] font-bold text-freq-neon">
                  <Headphones className="h-3 w-3" /> {station.listeners} {station.listeners === 1 ? 'listener' : 'listeners'}
                </span>
              </span>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-freq-neon/15 text-freq-neon transition group-hover:bg-freq-neon group-hover:text-black">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

export default HostChannelBar;
