import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createOwnerInvite,
  fetchOwnerOverview,
  revokeOwnerInvite,
  revokeOwnerMember,
  type OwnerOverview,
} from '../services/cohostService';
import { roleLabel, type CohostRole } from '../shared/cohost';

function when(value: string | null | undefined): string {
  if (!value) return 'Not yet';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Not yet';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Owner-only panel shown on the station page: manage co-hosts, create invite
 * links, revoke live, and read the action log. Matches the Studio panel.
 */
export const StationOwnerCohosts: React.FC<{ stationId: string }> = ({ stationId }) => {
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [error, setError] = useState('');
  const [role, setRole] = useState<CohostRole>('cohost');
  const [target, setTarget] = useState('');
  const [expiresHours, setExpiresHours] = useState(24);
  const [singleUse, setSingleUse] = useState(true);
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);
  const stationRef = useRef(stationId);
  stationRef.current = stationId;

  const refresh = useCallback(async () => {
    const target = stationId;
    try {
      const next = await fetchOwnerOverview(target);
      if (stationRef.current !== target) return;
      setOverview(next);
      setError('');
    } catch (err) {
      if (stationRef.current !== target) return;
      setError(err instanceof Error ? err.message : 'Could not load the co-host panel.');
    }
  }, [stationId]);

  useEffect(() => {
    setOverview(null);
    setError('');
    setLink('');
    setTarget('');
    setCopied(false);
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy('create');
    setError('');
    setCopied(false);
    try {
      const made = await createOwnerInvite(stationId, {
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
      try { document.execCommand('copy'); setCopied(true); } catch { setCopied(false); }
    }
    window.setTimeout(() => setCopied(false), 2200);
  };

  const revokeMember = async (memberId: string) => {
    if (busy) return;
    setBusy(`m:${memberId}`);
    setError('');
    try { await revokeOwnerMember(stationId, memberId); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not revoke that co-host.'); }
    finally { setBusy(''); }
  };

  const revokeInvite = async (inviteId: string) => {
    if (busy) return;
    setBusy(`i:${inviteId}`);
    setError('');
    try { await revokeOwnerInvite(stationId, inviteId); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not revoke that link.'); }
    finally { setBusy(''); }
  };

  const cohosts = overview?.cohosts ?? [];
  const activeInvites = overview?.invites.filter((invite) => invite.status === 'active') ?? [];
  const actions = overview?.actions ?? [];

  return (
    <div className="rounded-2xl border border-tw-border bg-tw-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-black text-white">Co-hosts &amp; action log</h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-tw-muted">
            Owner-only panel. Invite another FREQ account without sharing your password. Co-hosts control decks, mix, FX, relay and chat moderation. Producers read and post in chat only. Revoking stops their controls immediately.
          </p>
        </div>
        {overview && (
          <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${overview.studioOnline ? 'border-freq-neon/45 bg-freq-neon/10 text-freq-neon' : 'border-tw-border text-tw-muted'}`}>
            {overview.studioOnline ? (overview.studioWindowClosed ? 'Studio in background' : 'Studio online') : 'Studio bridge offline'}
          </span>
        )}
      </div>

      {overview && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border border-tw-border bg-black/20 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Driving now</div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs font-bold text-tw-text">
              {overview.driver?.name || 'Someone'}
              {overview.driver && (
                <span className="rounded border border-tw-border px-1 text-[9px] font-semibold uppercase tracking-wide text-tw-muted">{roleLabel(overview.driver.role)}</span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-tw-border bg-black/20 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Co-hosts</div>
            <div className="mt-0.5 text-xs font-bold text-tw-text">{cohosts.length ? `${cohosts.length} active` : 'None yet'}</div>
          </div>
          <div className="rounded-xl border border-tw-border bg-black/20 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Pending invites</div>
            <div className="mt-0.5 text-xs font-bold text-tw-text">{activeInvites.length}</div>
          </div>
          <div className="rounded-xl border border-tw-border bg-black/20 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Studio bridge</div>
            <div className="mt-0.5 text-xs font-bold text-tw-text">{overview.studioOnline ? (overview.studioWindowClosed ? 'Background for co-hosts' : 'Online') : 'Offline'}</div>
          </div>
        </div>
      )}

      {overview?.studioWindowClosed && overview.studioOnline && (
        <p className="mt-3 rounded-xl border border-freq-neon/40 bg-freq-neon/10 px-3 py-2 text-xs font-semibold text-freq-neon">
          Studio window is closed. FREQ kept the stream and desk running in the background for co-hosts.
        </p>
      )}

      <form onSubmit={(event) => void submit(event)} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_auto_auto_auto] sm:items-end">
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-tw-muted">Role</span>
          <select value={role} onChange={(event) => setRole(event.target.value as CohostRole)} className="h-10 w-full rounded-xl border border-tw-border bg-tw-bg px-2 text-xs text-tw-text focus:border-freq-neon focus:outline-none">
            <option value="cohost">Co-host: decks, mix, FX, relay, chat moderation</option>
            <option value="producer">Producer: read and chat only</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-tw-muted">Username or email (optional)</span>
          <input value={target} onChange={(event) => setTarget(event.target.value)} autoComplete="off" spellCheck={false} placeholder="@handle or name@example.com"
            className="h-10 w-full rounded-xl border border-tw-border bg-tw-bg px-3 text-xs text-tw-text placeholder:text-tw-muted focus:border-freq-neon focus:outline-none" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-tw-muted">Expires</span>
          <select value={expiresHours} onChange={(event) => setExpiresHours(Number(event.target.value))} className="h-10 w-full rounded-xl border border-tw-border bg-tw-bg px-2 text-xs text-tw-text focus:border-freq-neon focus:outline-none">
            <option value={1}>1 hour</option>
            <option value={24}>24 hours</option>
            <option value={168}>7 days</option>
          </select>
        </label>
        <label className="flex h-10 items-center gap-1.5 px-1 text-xs font-semibold text-tw-text">
          <input type="checkbox" checked={singleUse} onChange={(event) => setSingleUse(event.target.checked)} className="accent-[#8fae7b]" />
          Single use
        </label>
        <button type="submit" disabled={busy === 'create'} className="h-10 rounded-xl bg-freq-neon px-4 text-xs font-black text-black transition hover:brightness-110 disabled:opacity-40">
          {busy === 'create' ? 'Creating…' : target.trim() ? 'Send invite link' : 'Create invite link'}
        </button>
      </form>

      {link && (
        <div className="mt-3 rounded-xl border border-freq-neon/45 bg-freq-neon/10 p-3" role="status">
          <div className="text-xs font-bold text-tw-text">Invite link ready. It is shown once and is never your password or stream key.</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input ref={linkRef} readOnly value={link} onFocus={(event) => event.currentTarget.select()} aria-label="Invite link"
              className="h-9 min-w-0 flex-1 rounded-lg border border-tw-border bg-tw-bg px-2 font-mono text-[11px] text-tw-text" />
            <button type="button" onClick={() => void copyLink()} className="h-9 rounded-lg bg-freq-neon px-3 text-xs font-black text-black">{copied ? 'Copied' : 'Copy link'}</button>
          </div>
          <p className="mt-2 text-[11px] text-tw-muted">The invited person opens this link in a browser, signs in with their own FREQ account, and lands in the co-host console. {singleUse ? 'It works once.' : 'It works until it expires or you revoke it.'}</p>
        </div>
      )}

      {error && <p role="alert" className="mt-3 rounded-xl border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{error}</p>}

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-freq-neon">Current co-hosts</h4>
            <span className="text-[10px] text-tw-muted">{cohosts.length} on this channel</span>
          </div>
          {cohosts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-tw-border px-3 py-4 text-xs text-tw-muted">No co-hosts yet. Create an invite link above.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {cohosts.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-2 rounded-xl border border-tw-border bg-black/20 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-tw-text">{member.displayName}{member.handle ? <span className="font-normal text-tw-muted"> @{member.handle.replace(/^@/, '')}</span> : null}</div>
                    <div className="text-[10.5px] text-tw-muted">{member.roleLabel} · {member.active ? (member.online ? 'In console now' : 'Invite active') : 'Invite expired'} · until {when(member.expiresAt)}</div>
                  </div>
                  <button type="button" disabled={busy === `m:${member.id}`} onClick={() => void revokeMember(member.id)}
                    className="shrink-0 rounded-lg border border-[#c48080]/45 px-3 py-1.5 text-[11px] font-bold text-[#e2b7b7] transition hover:bg-[#c48080]/15 disabled:opacity-40">
                    {busy === `m:${member.id}` ? 'Revoking…' : 'Revoke'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {activeInvites.length > 0 && (
            <>
              <div className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-wider text-freq-neon">Unused invite links</div>
              <ul className="flex flex-col gap-2">
                {activeInvites.map((invite) => (
                  <li key={invite.id} className="flex items-center justify-between gap-2 rounded-xl border border-tw-border bg-black/20 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-tw-text">{invite.roleLabel}{invite.target ? ` → ${invite.target}` : ' · link for anyone'}</div>
                      <div className="text-[10.5px] text-tw-muted">{invite.singleUse ? 'Single use' : `${invite.useCount}/${invite.maxUses} uses`} · expires {when(invite.expiresAt)}</div>
                    </div>
                    <button type="button" disabled={busy === `i:${invite.id}`} onClick={() => void revokeInvite(invite.id)}
                      className="shrink-0 rounded-lg border border-[#c48080]/45 px-3 py-1.5 text-[11px] font-bold text-[#e2b7b7] transition hover:bg-[#c48080]/15 disabled:opacity-40">
                      {busy === `i:${invite.id}` ? 'Revoking…' : 'Revoke link'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-freq-neon">Action log</h4>
            <span className="text-[10px] text-tw-muted">Who did what, when</span>
          </div>
          {actions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-tw-border px-3 py-4 text-xs text-tw-muted">No co-host actions yet. Invites, deck changes, relay switches and chat moderation show here.</p>
          ) : (
            <ul className="flex max-h-[330px] flex-col gap-1 overflow-y-auto pr-1">
              {actions.slice(0, 50).map((item) => (
                <li key={item.id} className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-lg bg-black/20 px-2 py-1.5 text-[11px]">
                  <time className="font-mono text-[10px] text-tw-muted">{new Date(item.createdAt || '').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                  <span className="truncate font-bold text-tw-text">{item.actorName}<em className="ml-1 not-italic text-[9px] uppercase tracking-wider text-freq-neon">{item.actorRole}</em></span>
                  <span className="col-span-1 text-[10px] text-tw-muted">{when(item.createdAt)}</span>
                  <span className="break-words text-tw-muted">{item.description}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default StationOwnerCohosts;
