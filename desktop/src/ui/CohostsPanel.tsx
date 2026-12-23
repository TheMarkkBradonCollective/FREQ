import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useChannels } from '../channels';
import {
  createCohostInvite,
  fetchCohostOverview,
  revokeCohostInvite,
  revokeCohostMember,
  type OwnerCohostOverview,
} from '../cohostClient';
import { describeDriver, type CohostRole } from '../../../shared/cohost';
import { readStudioAccount } from '../liveCatalog';
import { Dock } from './Dock';

function when(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function clock(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * Owner panel on Studio's Live and Station tabs: create a one-time invite link
 * for a Co-host or Producer, see current co-hosts, revoke live, and read the action log.
 */
export function CohostsPanel() {
  const { selected: channel } = useChannels();
  const stationId = channel?.id ?? null;
  const [accountId, setAccountId] = useState(() => readStudioAccount()?.user_id ?? '');
  const [overview, setOverview] = useState<OwnerCohostOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [role, setRole] = useState<CohostRole>('cohost');
  const [target, setTarget] = useState('');
  const [expiresHours, setExpiresHours] = useState(24);
  const [singleUse, setSingleUse] = useState(true);
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const refreshAccount = () => setAccountId(readStudioAccount()?.user_id ?? '');
    refreshAccount();
    window.addEventListener('focus', refreshAccount);
    window.addEventListener('storage', refreshAccount);
    const timer = window.setInterval(refreshAccount, 4000);
    return () => {
      window.removeEventListener('focus', refreshAccount);
      window.removeEventListener('storage', refreshAccount);
      window.clearInterval(timer);
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!stationId || !readStudioAccount()) {
      setOverview(null);
      return;
    }
    setLoading(true);
    try {
      const next = await fetchCohostOverview(stationId);
      setOverview(next);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load co-hosts.');
    } finally {
      setLoading(false);
    }
  }, [stationId]);

  useEffect(() => {
    setOverview(null);
    setLink('');
    setError('');
    if (!stationId) return;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 2500);
    return () => window.clearInterval(timer);
  }, [stationId, accountId, refresh]);

  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => setLink(''), 10 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [link]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!stationId || busy) return;
    setBusy('create');
    setError('');
    setCopied(false);
    try {
      const made = await createCohostInvite(stationId, {
        role,
        target: target.trim() || undefined,
        expiresHours,
        singleUse,
      });
      setLink(made.link);
      setTarget('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the invite.');
    } finally {
      setBusy('');
    }
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      linkRef.current?.select();
      try {
        document.execCommand('copy');
        setCopied(true);
      } catch {
        setCopied(false);
      }
    }
    window.setTimeout(() => setCopied(false), 2200);
  };

  const revokeMember = async (memberId: string) => {
    if (!stationId || busy) return;
    setBusy(`member:${memberId}`);
    setError('');
    try {
      await revokeCohostMember(stationId, memberId);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke that co-host.');
    } finally {
      setBusy('');
    }
  };

  const revokeInvite = async (inviteId: string) => {
    if (!stationId || busy) return;
    setBusy(`invite:${inviteId}`);
    setError('');
    try {
      await revokeCohostInvite(stationId, inviteId);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke that invite link.');
    } finally {
      setBusy('');
    }
  };

  const activeInvites = overview?.invites.filter((invite) => invite.status === 'active') ?? [];
  const cohosts = overview?.cohosts ?? [];
  const actions = overview?.actions ?? [];
  const signedIn = Boolean(readStudioAccount());

  return (
    <Dock
      title="Co-hosts"
      actions={overview ? (
        <span className={`cohost-pill ${overview.studioOnline ? 'on' : ''}`}>
          <i /> {overview.studioOnline ? (overview.studioWindowClosed ? 'Studio in background' : 'Studio online') : 'Studio bridge offline'}
        </span>
      ) : undefined}
    >
      <div className="cohost-panel">
        <p className="cohost-lead">
          Invite another FREQ account to run this station live without sharing your password. A co-host controls decks, mix, FX, chat moderation and the relay. A Producer can read and post in chat only.
        </p>

        {!channel && (
          <p className="cohost-hint">Choose or create a channel on the Station tab to invite co-hosts.</p>
        )}
        {channel && !signedIn && (
          <p className="cohost-hint">Sign in with your FREQ account on the Station tab to invite co-hosts.</p>
        )}

        {channel && signedIn && (
          <>
            {overview && (
              <div className="cohost-status-grid">
                <div>
                  <span>Driving now</span>
                  <b>{describeDriver(overview.driver)}</b>
                </div>
                <div>
                  <span>Co-hosts</span>
                  <b>{cohosts.length ? `${cohosts.length} active` : 'None yet'}</b>
                </div>
                <div>
                  <span>Pending invites</span>
                  <b>{activeInvites.length}</b>
                </div>
                <div>
                  <span>Studio bridge</span>
                  <b>{overview.studioOnline ? (overview.studioWindowClosed ? 'Window closed — running for co-hosts' : 'Online') : 'Not connected'}</b>
                </div>
              </div>
            )}

            {overview?.studioWindowClosed && overview.studioOnline && (
              <p className="cohost-notice" role="status">
                Studio window is closed. FREQ kept the stream and desk running in the background for co-hosts. Use the tray icon to bring Studio back or quit.
              </p>
            )}

            <form className="cohost-form" onSubmit={(event) => void submit(event)}>
              <label className="field cohost-field-role">
                <span>Role</span>
                <select className="input" value={role} onChange={(event) => setRole(event.target.value as CohostRole)}>
                  <option value="cohost">Co-host — decks, mix, FX, relay, chat moderation</option>
                  <option value="producer">Producer — read + chat only</option>
                </select>
              </label>
              <label className="field cohost-field-target">
                <span>Username or email (optional)</span>
                <input
                  className="input"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  placeholder="@handle or name@example.com — leave empty for a link for anyone"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="field cohost-field-expiry">
                <span>Link expires</span>
                <select className="input" value={expiresHours} onChange={(event) => setExpiresHours(Number(event.target.value))}>
                  <option value={1}>In 1 hour</option>
                  <option value={24}>In 24 hours</option>
                  <option value={168}>In 7 days</option>
                </select>
              </label>
              <label className="cohost-check">
                <input type="checkbox" checked={singleUse} onChange={(event) => setSingleUse(event.target.checked)} />
                <span>Single use</span>
              </label>
              <button type="submit" className="btn btn-primary cohost-create" disabled={busy === 'create'}>
                {busy === 'create' ? 'Creating…' : target.trim() ? 'Send invite link' : 'Create invite link'}
              </button>
            </form>

            {link && (
              <div className="cohost-link-box" role="status">
                <div className="cohost-link-head">
                  <b>Invite link ready</b>
                  <span>Send this to your {role === 'producer' ? 'Producer' : 'co-host'}. It is shown once and is not your password or stream key.</span>
                </div>
                <div className="cohost-link-row">
                  <input ref={linkRef} className="input mono" readOnly value={link} onFocus={(event) => event.currentTarget.select()} aria-label="Invite link" />
                  <button type="button" className="btn btn-primary" onClick={() => void copyLink()}>{copied ? 'Copied' : 'Copy link'}</button>
                </div>
                <small>They open the link in any browser, sign in with their own FREQ account, and land on the co-host console. {singleUse ? 'The link works once.' : 'The link can be reused until it expires or is revoked.'}</small>
              </div>
            )}

            {error && <p className="cohost-error" role="alert">{error}</p>}

            <div className="cohost-section">
              <div className="cohost-section-head">
                <b>Current co-hosts</b>
                <small>{loading && !overview ? 'Loading…' : `${cohosts.length} on this channel`}</small>
              </div>
              {cohosts.length === 0 ? (
                <p className="cohost-empty">No co-hosts yet. Create an invite link above.</p>
              ) : (
                <ul className="cohost-list">
                  {cohosts.map((member) => (
                    <li key={member.id} className={member.active ? '' : 'expired'}>
                      <div className="cohost-who">
                        <b>{member.displayName}{member.handle ? <span> @{member.handle.replace(/^@/, '')}</span> : null}</b>
                        <small>
                          {member.roleLabel} · {member.active ? (member.online ? 'In console now' : 'Invite active') : 'Invite expired'} · until {when(member.expiresAt)}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm cohost-revoke"
                        disabled={busy === `member:${member.id}`}
                        onClick={() => void revokeMember(member.id)}
                        title="Revoke now. Their controls stop immediately."
                      >
                        {busy === `member:${member.id}` ? 'Revoking…' : 'Revoke'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {activeInvites.length > 0 && (
              <div className="cohost-section">
                <div className="cohost-section-head">
                  <b>Unused invite links</b>
                  <small>Revocable before first use</small>
                </div>
                <ul className="cohost-list">
                  {activeInvites.map((invite) => (
                    <li key={invite.id}>
                      <div className="cohost-who">
                        <b>{invite.roleLabel}{invite.target ? <span> → {invite.target}</span> : <span> · link for anyone</span>}</b>
                        <small>{invite.singleUse ? 'Single use' : `${invite.useCount}/${invite.maxUses} uses`} · expires {when(invite.expiresAt)}</small>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm cohost-revoke"
                        disabled={busy === `invite:${invite.id}`}
                        onClick={() => void revokeInvite(invite.id)}
                      >
                        {busy === `invite:${invite.id}` ? 'Revoking…' : 'Revoke link'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="cohost-section">
              <div className="cohost-section-head">
                <b>Action log</b>
                <small>Who did what, when</small>
              </div>
              {actions.length === 0 ? (
                <p className="cohost-empty">No co-host actions yet. Invites, deck changes, relay switches and chat moderation appear here.</p>
              ) : (
                <ul className="cohost-log">
                  {actions.slice(0, 30).map((item) => (
                    <li key={item.id}>
                      <time className="mono" title={when(item.createdAt)}>{clock(item.createdAt)}</time>
                      <span className="cohost-log-actor">{item.actorName}<em>{item.actorRole}</em></span>
                      <span className="cohost-log-what">{item.description}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </Dock>
  );
}
