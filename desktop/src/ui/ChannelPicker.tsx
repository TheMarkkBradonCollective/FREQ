import React, { useEffect, useState } from 'react';
import type { StationChannel } from '../../../shared/liveBreakdown';
import { MAX_CHANNELS } from '../../../shared/liveBreakdown';
import { readStudioAccount, signInStudioAccount, studioAccountReady } from '../liveCatalog';
import { refreshChannels, useChannels } from '../channels';

export type ChannelPickerMode = 'go-live' | 'manage';
export type ChannelPickerStart = 'pick' | 'create' | 'rename';

type ChannelPickerProps = {
  open: boolean;
  mode: ChannelPickerMode;
  live: boolean;
  startAction?: ChannelPickerStart;
  onClose: () => void;
  /** Called after the chosen channel is selected, when Go Live is pressed. */
  onGoLive?: (channel: StationChannel) => void;
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function ChannelPicker({
  open,
  mode,
  live,
  startAction = 'pick',
  onClose,
  onGoLive,
}: ChannelPickerProps) {
  const store = useChannels();
  const { channels, selected, status, error: storeError, refresh, create, rename, select, remove } = store;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createGenre, setCreateGenre] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const signedOut = status === 'signed-out' || (!readStudioAccount() && status !== 'loading');

  useEffect(() => {
    if (!open) return;
    setError('');
    setNotice('');
    setBusyId('');
    setEditingId('');
    setCreating(false);
    setCreateName('');
    setCreateGenre('');
    setCreateDesc('');
    setAuthPassword('');
    setAuthError('');
    if (startAction === 'create') setCreating(true);
    if (startAction === 'rename' && selected) beginEdit(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startAction]);

  useEffect(() => {
    if (!open || signedOut) return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, signedOut]);

  useEffect(() => {
    if (!open || signedOut || startAction !== 'rename' || creating || editingId || !selected) return;
    beginEdit(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startAction, signedOut, selected?.id]);

  // No channels yet: open straight on the create form with plain defaults.
  useEffect(() => {
    if (!open || signedOut || status !== 'ready' || channels.length !== 0) return;
    setCreating(true);
    const account = readStudioAccount();
    setCreateName((prev) => prev || account?.stationName || account?.displayName || account?.handle || '');
    setCreateGenre((prev) => prev || 'Music');
    setCreateDesc((prev) => prev || 'Live from my FREQ desk.');
  }, [open, signedOut, status, channels.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function beginEdit(channel: StationChannel) {
    setEditingId(channel.id);
    setEditName(channel.name);
    setEditGenre(channel.genre || '');
    setEditDesc(channel.description || '');
    setError('');
    setNotice('');
  }

  const submitSignIn = async () => {
    setAuthError('');
    if (!studioAccountReady()) {
      setAuthError('FREQ account is not configured in this build.');
      return;
    }
    if (!authEmail.trim() || !authPassword) {
      setAuthError('Type your FREQ account email and password.');
      return;
    }
    setAuthBusy(true);
    try {
      await signInStudioAccount(authEmail, authPassword);
      setAuthPassword('');
      await refreshChannels();
    } catch (err) {
      setAuthError(messageOf(err, 'Sign in failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const run = async (id: string, task: () => Promise<void>) => {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (err) {
      setError(messageOf(err, 'That did not work. Try again.'));
    } finally {
      setBusyId('');
    }
  };

  const pick = async (channel: StationChannel, launch = false) => {
    if (live && selected && channel.id !== selected.id) {
      setError(`You are live on ${selected.name}. Go off air to switch channels.`);
      return;
    }
    await run(channel.id, async () => {
      await select(channel.id);
      if (launch && mode === 'go-live') {
        onGoLive?.(channel);
        onClose();
      }
    });
  };

  const goLiveSelected = async () => {
    if (!selected) {
      setCreating(true);
      return;
    }
    if (live) {
      setError(`You are already live on ${selected.name}.`);
      return;
    }
    setBusyId(selected.id);
    setError('');
    try {
      await select(selected.id);
      onGoLive?.(selected);
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Could not go live on that channel.'));
    } finally {
      setBusyId('');
    }
  };

  const submitCreate = async () => {
    const name = createName.trim();
    if (!name) {
      setError('Type a name for the channel first.');
      return;
    }
    await run('new', async () => {
      const made = await create({ name, genre: createGenre, description: createDesc });
      setCreating(false);
      setCreateName('');
      setCreateGenre('');
      setCreateDesc('');
      setEditingId('');
      setNotice(`Channel "${made.name}" is ready${mode === 'go-live' ? '. Press Go Live.' : '.'}`);
    });
  };

  const submitRename = async (channel: StationChannel) => {
    const name = editName.trim();
    if (!name) {
      setError('Type the channel name first.');
      return;
    }
    await run(channel.id, async () => {
      await rename(channel.id, { name, genre: editGenre, description: editDesc });
      setEditingId('');
      setNotice('Channel updated. Listeners see the new name and details.');
    });
  };

  const submitDelete = async (channel: StationChannel) => {
    if (channel.isLive) {
      setError('Go off air before you delete a channel.');
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(`Delete channel "${channel.name}"? Its ratings and followers are removed.`)) return;
    await run(channel.id, async () => {
      await remove(channel.id);
      if (editingId === channel.id) setEditingId('');
      setNotice('Channel deleted.');
    });
  };

  const atLimit = channels.length >= (store.maxChannels || MAX_CHANNELS);
  const shownError = error || storeError;

  return (
    <div className="fq-chan-overlay" role="dialog" aria-modal="true" aria-label="Choose your channel" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="fq-chan-card">
        <div className="fq-chan-head">
          <div>
            <h3>{mode === 'go-live' ? 'Which channel are you going live on?' : 'Your channels'}</h3>
            <p>
              Each FREQ account can run up to {store.maxChannels || MAX_CHANNELS} channels. Pick one for this show, rename it,
              or make a new one. The channel name, genre and description are what listeners see.
            </p>
          </div>
          <button type="button" className="fq-chan-close" onClick={onClose} aria-label="Close channels">×</button>
        </div>

        {signedOut && (
          <form
            className="fq-chan-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitSignIn();
            }}
          >
            <b style={{ fontSize: 12 }}>Sign in with your FREQ account</b>
            <p className="fq-chan-row-meta">Use the same account as the FREQ site. You stay right here.</p>
            <div className="fq-chan-form-row">
              <label>
                Email
                <input
                  type="email"
                  autoFocus
                  value={authEmail}
                  maxLength={120}
                  placeholder="you@example.com"
                  onChange={(event) => setAuthEmail(event.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={authPassword}
                  maxLength={120}
                  placeholder="Your password"
                  onChange={(event) => setAuthPassword(event.target.value)}
                />
              </label>
            </div>
            {authError && <p className="fq-chan-error" role="alert">{authError}</p>}
            <div className="fq-chan-actions">
              <button type="submit" className="btn btn-sm btn-go" disabled={authBusy || !authEmail.trim() || !authPassword}>
                {authBusy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </form>
        )}

        {!signedOut && live && selected && (
          <div className="fq-chan-note fq-chan-note-warn">
            You are live on <b>{selected.name}</b>. Go off air to switch channels. You can still rename a channel.
          </div>
        )}
        {!signedOut && notice && <div className="fq-chan-note" role="status">{notice}</div>}
        {!signedOut && shownError && <p className="fq-chan-error" role="alert">{shownError}</p>}

        {!signedOut && (
          <>
            {status === 'idle' || (status === 'loading' && channels.length === 0) ? (
              <p className="fq-chan-row-meta">Loading your channels…</p>
            ) : null}

            <div className="fq-chan-list">
              {channels.map((channel) => {
                const isSelected = channel.id === selected?.id;
                const editing = editingId === channel.id;
                const busy = busyId === channel.id;
                return (
                  <div key={channel.id} className={`fq-chan-row ${isSelected ? 'selected' : ''} ${channel.isLive ? 'live' : ''}`}>
                    <div className="fq-chan-row-top">
                      <button type="button" className="fq-chan-pick" disabled={busy} onClick={() => void pick(channel)} title={isSelected ? 'Selected channel' : 'Use this channel'}>
                        <span className="fq-chan-radio" aria-hidden="true" />
                        <span>
                          <b>{channel.name}</b>
                          <small>@{channel.relayKey} · channel {channel.channelSlot}</small>
                        </span>
                      </button>
                      {isSelected && <span className="fq-chan-badge">Selected</span>}
                      {channel.isLive && <span className="fq-chan-badge live"><i />Live · {channel.listeners}</span>}
                    </div>
                    <div className="fq-chan-actions">
                      {mode === 'go-live' && !live && (
                        <button type="button" className="btn btn-sm btn-go" disabled={Boolean(busyId)} onClick={() => void pick(channel, true)}>
                          {busy ? 'Starting…' : `Go Live on ${channel.name}`}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busyId)}
                        onClick={() => (editing ? setEditingId('') : beginEdit(channel))}
                      >
                        {editing ? 'Cancel rename' : 'Rename'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busyId) || channel.isLive}
                        title={channel.isLive ? 'Go off air before deleting this channel' : 'Delete this channel'}
                        onClick={() => void submitDelete(channel)}
                      >
                        Delete
                      </button>
                    </div>
                    {editing && (
                      <div className="fq-chan-form">
                        <div className="fq-chan-form-row">
                          <label>
                            Channel name
                            <input value={editName} maxLength={60} placeholder="Channel name" onChange={(event) => setEditName(event.target.value)} />
                          </label>
                          <label>
                            Genre
                            <input value={editGenre} maxLength={60} placeholder="House / Talk" onChange={(event) => setEditGenre(event.target.value)} />
                          </label>
                        </div>
                        <label>
                          Description
                          <textarea value={editDesc} maxLength={400} rows={2} placeholder="Short line listeners see on the station page" onChange={(event) => setEditDesc(event.target.value)} />
                        </label>
                        <div className="fq-chan-actions">
                          <button type="button" className="btn btn-sm btn-go" disabled={busy || !editName.trim()} onClick={() => void submitRename(channel)}>
                            {busy ? 'Saving…' : 'Save channel'}
                          </button>
                          <span className="fq-chan-row-meta">Link stays @{channel.relayKey}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {channels.length === 0 && !creating && status !== 'loading' && (
              <div className="fq-chan-note">
                No channels yet. Make channel 1 and it becomes your main channel on the FREQ site.
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn btn-sm btn-go" onClick={() => setCreating(true)}>Create your first channel</button>
                </div>
              </div>
            )}

            {creating ? (
              <form className="fq-chan-form" onSubmit={(event) => { event.preventDefault(); void submitCreate(); }}>
                <b style={{ fontSize: 12 }}>New channel</b>
                <div className="fq-chan-form-row">
                  <label>
                    Channel name
                    <input autoFocus value={createName} maxLength={60} placeholder="Night Drive" onChange={(event) => setCreateName(event.target.value)} />
                  </label>
                  <label>
                    Genre (optional)
                    <input value={createGenre} maxLength={60} placeholder="House / Talk" onChange={(event) => setCreateGenre(event.target.value)} />
                  </label>
                </div>
                <label>
                  Description (optional)
                  <textarea value={createDesc} maxLength={400} rows={2} placeholder="Short line listeners see on the station page" onChange={(event) => setCreateDesc(event.target.value)} />
                </label>
                <div className="fq-chan-actions">
                  <button type="submit" className="btn btn-sm btn-go" disabled={busyId === 'new' || !createName.trim()}>
                    {busyId === 'new' ? 'Creating…' : 'Create channel'}
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busyId === 'new'} onClick={() => setCreating(false)}>Cancel</button>
                </div>
              </form>
            ) : !atLimit && channels.length > 0 ? (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => { setCreating(true); setEditingId(''); setError(''); }}>+ Create another channel</button>
              </div>
            ) : atLimit ? (
              <p className="fq-chan-row-meta">You have {channels.length} of {store.maxChannels || MAX_CHANNELS} channels. Rename one, or delete a channel to make room.</p>
            ) : null}

            <div className="fq-chan-foot">
              <small>{channels.length} of {store.maxChannels || MAX_CHANNELS} channels · {selected ? `@${selected.relayKey} selected` : 'none selected'}</small>
              <div className="fq-chan-actions">
                <button type="button" className="btn btn-sm" disabled={Boolean(busyId)} onClick={() => void refresh()}>Refresh</button>
                {mode === 'go-live' ? (
                  live ? (
                    <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
                  ) : (
                    <button
                      type="button"
                      className="btn-air fq-chan-go"
                      disabled={!selected || Boolean(busyId) || status === 'loading'}
                      onClick={() => void goLiveSelected()}
                    >
                      {busyId === selected?.id ? 'Starting…' : `Go Live on ${selected?.name || 'channel'}`}
                    </button>
                  )
                ) : (
                  <button type="button" className="btn btn-sm btn-go" onClick={onClose}>Done</button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Compact channel row for the Setup screen. */
export function ChannelCard({ live }: { live: boolean }) {
  const { selected, channels, status } = useChannels();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<ChannelPickerStart>('pick');
  const openWith = (next: ChannelPickerStart) => {
    setStart(next);
    setOpen(true);
  };
  return (
    <>
      <div className="fq-chan-card-row">
        <div>
          <b>{selected ? `Channel: ${selected.name}` : status === 'loading' ? 'Loading channels…' : 'No channel yet'}</b>
          <small>
            {selected
              ? `@${selected.relayKey}${selected.genre ? ` · ${selected.genre}` : ''}${selected.isLive ? ' · LIVE' : ''}`
              : status === 'signed-out'
                ? 'Sign in to make a channel.'
                : 'Make a channel to go live. You can have up to 3.'}
          </small>
        </div>
        <div className="fq-chan-actions">
          <button type="button" className="btn btn-sm" onClick={() => openWith('pick')}>Change</button>
          <button type="button" className="btn btn-sm" disabled={!selected} onClick={() => openWith('rename')}>Rename</button>
          <button type="button" className="btn btn-sm" disabled={channels.length >= MAX_CHANNELS} onClick={() => openWith('create')}>Create</button>
        </div>
      </div>
      <ChannelPicker
        open={open}
        mode="manage"
        live={live}
        startAction={start}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
