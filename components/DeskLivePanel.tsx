import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Radio } from 'lucide-react';
import type { UseDeskGoLive } from '../lib/useDeskGoLive.ts';
import type { CohostBridgeInfo } from '../lib/useDeskCohostBridge.ts';
import StationOwnerCohosts from './StationOwnerCohosts.tsx';
import ChannelTeamPanel from './ChannelTeamPanel.tsx';
import HostSongRequests from './HostSongRequests.tsx';
import type { SongRequest } from '../shared/songRequests.ts';
import type { StationChannel } from '../shared/liveBreakdown.ts';
import { MAX_CHANNELS } from '../shared/liveBreakdown.ts';
import type { UserAccount } from '../types/user.ts';
import { EmailConfirmationRequired, loadCurrentUser, signIn, signUp } from '../services/authService.ts';
import { isBackendConfigured } from '../services/apiClient.ts';
import { useOnline } from '../lib/useOnline.ts';
import { MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR, PASSWORD_MIN_PLACEHOLDER } from '../shared/passwordRules.ts';
import {
  createChannel,
  rememberSelectedChannel,
  renameChannel,
  selectChannel as selectServerChannel,
} from '../services/channelService.ts';

type Props = {
  api: UseDeskGoLive;
  bridgeInfo: CohostBridgeInfo;
  onLoadSongRequest?: (request: SongRequest) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
};

const inputClass =
  'rounded border border-tw-border bg-tw-card px-2 py-2 text-xs font-normal normal-case tracking-normal text-tw-text placeholder:text-tw-muted focus:border-freq-neon focus:outline-none';
const fieldLabelClass =
  'flex min-w-0 flex-1 flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted';

function defaultChannelName(user: UserAccount | null): string {
  return user?.stationName?.trim() || user?.displayName?.trim() || user?.handle?.trim() || '';
}

const DeskLivePanel: React.FC<Props> = ({ api, bridgeInfo, onLoadSongRequest }) => {
  const online = useOnline();
  const live = api.state.phase === 'live';
  const connecting = api.state.phase === 'connecting';
  const dotClass = live ? 'bg-freq-neon' : connecting ? 'bg-freq-hot' : 'bg-tw-border';

  const [account, setAccount] = useState<UserAccount | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const [formMode, setFormMode] = useState<'' | 'new' | 'rename'>('');
  const [createName, setCreateName] = useState('');
  const [createGenre, setCreateGenre] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [renameId, setRenameId] = useState('');
  const [renameName, setRenameName] = useState('');
  const [busy, setBusy] = useState('');
  const [channelError, setChannelError] = useState('');
  const seededFirst = useRef(false);

  const noChannels = api.signedIn && api.authChecked && api.channels.length === 0;
  const selected = api.selectedChannel;

  // Keep the signed-in account name handy for the first channel defaults.
  useEffect(() => {
    if (!api.signedIn || account) return;
    let active = true;
    void loadCurrentUser()
      .then((user) => {
        if (active && user) setAccount(user);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api.signedIn, account]);

  // Seed the first channel with plain defaults so one click makes it ready.
  useEffect(() => {
    if (!noChannels || seededFirst.current) return;
    seededFirst.current = true;
    setCreateName((prev) => prev || defaultChannelName(account));
    setCreateGenre((prev) => prev || 'Music');
    setCreateDescription((prev) => prev || 'Live from my FREQ desk.');
  }, [noChannels, account]);

  useEffect(() => {
    if (!noChannels) seededFirst.current = false;
  }, [noChannels]);

  const resetAuthMessages = () => {
    setAuthError('');
    setAuthNotice('');
  };

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    resetAuthMessages();
    if (!isBackendConfigured()) {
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
      const user =
        authMode === 'signup'
          ? await signUp({ email: authEmail.trim(), password: authPassword, displayName: authName.trim() })
          : await signIn({ email: authEmail.trim(), password: authPassword });
      setAccount(user);
      setAuthPassword('');
      setAuthMode('signin');
      resetAuthMessages();
      await api.refreshChannels();
    } catch (error) {
      if (error instanceof EmailConfirmationRequired) {
        setAuthNotice(error.message);
        return;
      }
      setAuthError(error instanceof Error ? error.message : 'Could not sign in. Try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openNewChannel = () => {
    setFormMode('new');
    setChannelError('');
    setCreateName('');
    setCreateGenre('Music');
    setCreateDescription('Live from my FREQ desk.');
  };

  const openRename = (channel: StationChannel | null) => {
    if (!channel) return;
    setFormMode('rename');
    setChannelError('');
    setRenameId(channel.id);
    setRenameName(channel.name);
  };

  const cancelForm = () => {
    setFormMode('');
    setChannelError('');
    setRenameId('');
    setRenameName('');
  };

  const pickChannel = async (channel: StationChannel) => {
    if (live || connecting || busy) return;
    setChannelError('');
    setBusy(`select:${channel.id}`);
    api.selectChannel(channel.id);
    try {
      await selectServerChannel(channel.id);
    } catch {
      /* keep the pick on this desk even if the server call fails */
    } finally {
      setBusy('');
    }
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = createName.trim();
    if (!name) {
      setChannelError('Give your channel a name.');
      return;
    }
    setChannelError('');
    setBusy('create');
    const beforeIds = new Set(api.channels.map((channel) => channel.id));
    try {
      const created = await createChannel({
        name,
        genre: createGenre.trim(),
        description: createDescription.trim(),
      });
      const made =
        created.channel ??
        created.channels?.find((channel) => !beforeIds.has(channel.id)) ??
        created.channels?.find((channel) => channel.name === name) ??
        null;
      if (made) {
        rememberSelectedChannel({ id: made.id, name: made.name });
        try {
          await selectServerChannel(made.id);
        } catch {
          /* the channel exists even if selecting it on the server failed */
        }
      }
      await api.refreshChannels();
      if (made) api.selectChannel(made.id);
      setFormMode('');
      setCreateName('');
      setCreateGenre('');
      setCreateDescription('');
    } catch (error) {
      setChannelError(error instanceof Error ? error.message : 'Could not create the channel.');
    } finally {
      setBusy('');
    }
  };

  const submitRename = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = renameName.trim();
    if (!name) {
      setChannelError('A channel needs a name.');
      return;
    }
    const id = renameId;
    setChannelError('');
    setBusy('rename');
    try {
      await renameChannel(id, { name });
      await api.refreshChannels();
      if (api.selectedChannelId === id) rememberSelectedChannel({ id, name });
      setFormMode('');
      setRenameId('');
      setRenameName('');
    } catch (error) {
      setChannelError(error instanceof Error ? error.message : 'Could not rename that channel.');
    } finally {
      setBusy('');
    }
  };

  const signInBox = (
    <div className="rounded-lg border border-tw-border bg-black/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-white">Sign in with your FREQ account</p>
        <div className="flex gap-1" role="tablist" aria-label="Account options">
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'signin'}
            onClick={() => {
              setAuthMode('signin');
              resetAuthMessages();
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              authMode === 'signin' ? 'bg-freq-neon text-black' : 'border border-tw-border text-tw-muted hover:text-white'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'signup'}
            onClick={() => {
              setAuthMode('signup');
              resetAuthMessages();
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              authMode === 'signup' ? 'bg-freq-neon text-black' : 'border border-tw-border text-tw-muted hover:text-white'
            }`}
          >
            Sign up
          </button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-tw-muted">
        {authMode === 'signin' ? 'Use the same account as the FREQ site. You stay right here.' : 'One account for listening and hosting.'}
      </p>
      <form onSubmit={submitAuth} className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        {authMode === 'signup' && (
          <label className={`${fieldLabelClass} sm:min-w-[150px]`}>
            Display name
            <input
              value={authName}
              onChange={(event) => setAuthName(event.target.value)}
              className={inputClass}
              placeholder="How listeners see you"
              autoComplete="name"
              maxLength={60}
            />
          </label>
        )}
        <label className={`${fieldLabelClass} sm:min-w-[170px]`}>
          Email
          <input
            type="email"
            value={authEmail}
            onChange={(event) => setAuthEmail(event.target.value)}
            className={inputClass}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </label>
        <label className={`${fieldLabelClass} sm:min-w-[140px]`}>
          Password
          <input
            type="password"
            value={authPassword}
            onChange={(event) => setAuthPassword(event.target.value)}
            className={inputClass}
            placeholder={authMode === 'signup' ? PASSWORD_MIN_PLACEHOLDER : 'Your password'}
            autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
          />
        </label>
        <button
          type="submit"
          disabled={authBusy}
          className="freq-btn freq-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-50"
        >
          {authBusy ? 'Please wait…' : authMode === 'signin' ? 'Log in' : 'Create account'}
        </button>
      </form>
      {authNotice && (
        <p role="status" className="mt-2 text-[11px] text-freq-neon">
          {authNotice}
        </p>
      )}
      {authError && (
        <p role="alert" className="mt-2 text-[11px] text-freq-alert">
          {authError}
        </p>
      )}
    </div>
  );

  const createForm = (first: boolean) => (
    <form onSubmit={submitCreate} className="rounded-lg border border-tw-border bg-black/30 p-3">
      <p className="text-xs font-bold text-white">{first ? 'Make your first channel' : 'New channel'}</p>
      <p className="mt-0.5 text-[11px] text-tw-muted">Type a name. It is ready for Go Live right away.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <label className={fieldLabelClass}>
          Channel name
          <input
            value={createName}
            onChange={(event) => setCreateName(event.target.value)}
            className={inputClass}
            placeholder="Midnight Radio"
            maxLength={60}
            autoFocus
          />
        </label>
        <label className={fieldLabelClass}>
          Genre
          <input
            value={createGenre}
            onChange={(event) => setCreateGenre(event.target.value)}
            className={inputClass}
            placeholder="Music"
            maxLength={60}
          />
        </label>
        <label className={fieldLabelClass}>
          Description
          <input
            value={createDescription}
            onChange={(event) => setCreateDescription(event.target.value)}
            className={inputClass}
            placeholder="Live from my FREQ desk."
            maxLength={400}
          />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={busy === 'create' || !createName.trim()}
          className="freq-btn freq-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-50"
        >
          {busy === 'create' ? 'Creating…' : 'Create channel'}
        </button>
        {!first && (
          <button type="button" onClick={cancelForm} disabled={busy === 'create'} className="freq-btn px-3 py-2 text-xs">
            Cancel
          </button>
        )}
        {channelError && (
          <span role="alert" className="text-[11px] text-freq-alert">
            {channelError}
          </span>
        )}
      </div>
    </form>
  );

  const renameForm = (
    <form onSubmit={submitRename} className="flex flex-wrap items-end gap-2 rounded-lg border border-tw-border bg-black/30 p-3">
      <label className={`${fieldLabelClass} min-w-[180px]`}>
        Channel name
        <input
          value={renameName}
          onChange={(event) => setRenameName(event.target.value)}
          className={inputClass}
          maxLength={60}
          autoFocus
        />
      </label>
      <button
        type="submit"
        disabled={busy === 'rename' || !renameName.trim()}
        className="freq-btn freq-btn-primary px-3 py-2 text-xs font-bold disabled:opacity-50"
      >
        {busy === 'rename' ? 'Saving…' : 'Save'}
      </button>
      <button type="button" onClick={cancelForm} disabled={busy === 'rename'} className="freq-btn px-3 py-2 text-xs">
        Cancel
      </button>
      {channelError && (
        <span role="alert" className="text-[11px] text-freq-alert">
          {channelError}
        </span>
      )}
    </form>
  );

  return (
    <section
      className="freq-panel mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[1500px] flex-col gap-3 p-4"
      aria-label="Go Live and co-hosts"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white">Go Live</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-tw-muted">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden="true" />
            <span className={live ? 'text-freq-neon' : ''}>{api.statusText || 'Off air'}</span>
            {live && selected && <span className="text-tw-muted">· {selected.name}</span>}
          </p>
        </div>
        {live && api.stationPage && (
          <a href={api.stationPage} target="_blank" rel="noreferrer" className="freq-btn px-3 py-2 text-xs">
            Open station page
          </a>
        )}
      </div>

      {api.supportMessage ? (
        <p className="rounded border border-freq-neon/35 px-2 py-1 text-[11px] leading-relaxed text-tw-text/85">{api.supportMessage}</p>
      ) : !api.signedIn ? (
        signInBox
      ) : !api.authChecked || (api.channelsLoading && api.channels.length === 0) ? (
        <p className="text-[11px] text-tw-muted">Checking your channels…</p>
      ) : api.channels.length === 0 ? (
        <>
          {api.channelError ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="rounded border border-freq-neon/35 px-2 py-1 text-[11px] leading-relaxed text-tw-text/85">
                Could not load your channels. Check your connection, then try again.
              </p>
              <button type="button" onClick={() => void api.refreshChannels()} className="freq-btn px-3 py-1.5 text-xs">
                Try again
              </button>
            </div>
          ) : (
            createForm(true)
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-white">Your channels</h3>
              <span className="font-mono text-[10px] text-tw-muted">
                {api.channels.length} / {MAX_CHANNELS}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => openRename(selected)}
                disabled={!selected || live || connecting || Boolean(busy)}
                className="freq-btn px-3 py-1.5 text-xs disabled:opacity-50"
              >
                Rename
              </button>
              <button
                type="button"
                onClick={openNewChannel}
                disabled={live || connecting || api.channels.length >= MAX_CHANNELS || Boolean(busy)}
                className="freq-btn px-3 py-1.5 text-xs disabled:opacity-50"
              >
                New channel
              </button>
            </div>
          </div>

          {formMode === 'rename' && renameForm}
          {formMode === 'new' && createForm(false)}
          {channelError && formMode === '' && (
            <p role="alert" className="text-[11px] text-freq-alert">
              {channelError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {api.channels.map((channel) => {
              const picked = channel.id === api.selectedChannelId;
              const selecting = busy === `select:${channel.id}`;
              return (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => void pickChannel(channel)}
                  disabled={live || connecting || Boolean(busy)}
                  aria-pressed={picked}
                  className={`flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition disabled:opacity-60 ${
                    picked ? 'border-freq-neon bg-freq-neon/10' : 'border-tw-border bg-black/30 hover:border-freq-neon/60'
                  }`}
                >
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                      picked ? 'bg-freq-neon text-black' : 'bg-black/50 text-freq-neon ring-1 ring-tw-border'
                    }`}
                  >
                    {selecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : picked ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Radio className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">{channel.name}</span>
                      {channel.isLive && (
                        <span className="rounded-full border border-freq-hot/50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-freq-hot">
                          Live
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] text-tw-muted">
                      @{channel.relayKey}
                      {channel.genre ? ` · ${channel.genre}` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {live || connecting ? (
              <button
                type="button"
                onClick={() => void api.stop()}
                className="freq-btn border-freq-neon/60 px-4 py-2 text-xs font-bold text-freq-neon"
              >
                Stop show
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void api.goLive()}
                disabled={!online}
                className="freq-btn freq-btn-primary px-4 py-2 text-xs font-bold disabled:opacity-50"
                title={!online ? 'Go Live waits for the network' : undefined}
              >
                Go Live
              </button>
            )}
            <span className="text-[11px] text-tw-muted">
              {!online
                ? 'Offline. Go Live waits for the network. Local mixing and set prep still work.'
                : live
                  ? `On air on ${selected?.name ?? ''}`
                  : connecting
                    ? 'Starting…'
                    : selected
                      ? `Ready on ${selected.name}`
                      : 'Pick a channel first'}
            </span>
            {api.state.error && (
              <span role="alert" className="text-[11px] text-freq-alert">
                {api.state.error}
              </span>
            )}
          </div>
        </>
      )}

      {api.signedIn && api.selectedChannelId && (
        <p className="font-mono text-[11px] text-tw-muted">
          {bridgeInfo.studioOnline
            ? `Co-host bridge online · ${bridgeInfo.activeCohosts} active ${bridgeInfo.activeCohosts === 1 ? 'co-host' : 'co-hosts'}`
            : 'Co-host bridge waiting for the first update…'}
        </p>
      )}

      {api.signedIn && api.selectedChannelId && (
        <ChannelTeamPanel
          stationId={api.selectedChannelId}
          channelName={selected?.name}
          onChanged={() => { void api.refreshChannels(); }}
        />
      )}

      {api.signedIn && api.selectedChannelId && (
        <HostSongRequests stationId={api.selectedChannelId} onLoadTrack={onLoadSongRequest} />
      )}

      {api.signedIn && api.selectedChannelId && (
        <details className="rounded-lg border border-tw-border bg-black/30 px-3 py-2">
          <summary className="cursor-pointer text-xs font-bold text-tw-text">Co-hosts &amp; invite links</summary>
          <p className="mt-2 text-[11px] leading-relaxed text-tw-muted">
            Invite a Co-host or Producer from another browser or phone. Invites last 24 hours, work once by default, and can be revoked at any time. The invited person opens the link, signs in with their own FREQ account, and controls this desk live.
          </p>
          <div className="mt-3">
            <StationOwnerCohosts stationId={api.selectedChannelId} />
          </div>
        </details>
      )}
    </section>
  );
};

export default DeskLivePanel;
