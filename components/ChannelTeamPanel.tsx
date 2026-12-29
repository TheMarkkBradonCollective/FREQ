import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  INVITE_ROLES,
  roleAbilities,
  teamRoleLabel,
  type InviteRole,
  type TeamRole,
} from '../shared/channelTeam';
import AvatarFan from './AvatarFan';
import {
  cancelTeamInvite,
  fetchChannelTeam,
  fetchHostHistory,
  handoverDeck,
  inviteTeamMember,
  removeTeamMember,
  setDeckPositions,
  setTeamMemberCommands,
  setTeamMemberRole,
  type ChannelTeam,
  type HostHistoryEntry,
  type TeamMember,
} from '../services/teamService';

interface ChannelTeamPanelProps {
  stationId: string;
  channelName?: string;
  /** Called after deck positions or live state change so a parent desk can refresh locks. */
  onChanged?: () => void;
}

const ROLE_HELP: Array<{ role: InviteRole; title: string; help: string }> = [
  { role: 'dj', title: 'DJ', help: 'Loads tracks and plays on their deck and can use the desk for this channel. This role does not approve them to host their own station.' },
  { role: 'producer', title: 'Producer', help: 'Watches and chats. Desk commands only if you allow them.' },
  { role: 'moderator', title: 'Moderator', help: 'Clears chat and drops song requests.' },
];

const ChannelTeamPanel: React.FC<ChannelTeamPanelProps> = ({ stationId, channelName, onChanged }) => {
  const [team, setTeam] = useState<ChannelTeam | null>(null);
  const [history, setHistory] = useState<HostHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [username, setUsername] = useState('');
  const [inviteRole, setInviteRole] = useState<InviteRole>('dj');
  const [inviteCommands, setInviteCommands] = useState(false);

  const [deckA, setDeckA] = useState('');
  const [deckB, setDeckB] = useState('');
  const [handoverDeckId, setHandoverDeckId] = useState<'A' | 'B'>('A');
  const [handoverTo, setHandoverTo] = useState('');

  const load = useCallback(async () => {
    try {
      const next = await fetchChannelTeam(stationId);
      setTeam(next);
      setDeckA(next.deckPositions.A?.userId || '');
      setDeckB(next.deckPositions.B?.userId || '');
      setError('');
      try {
        setHistory(await fetchHostHistory(stationId));
      } catch { /* history is optional */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the channel team.');
    } finally {
      setLoading(false);
    }
  }, [stationId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const message = await fn();
      if (message) setNotice(message);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not go through. Try again.');
    } finally {
      setBusy('');
    }
  };

  const holderOptions = useMemo(() => {
    if (!team) return [] as TeamMember[];
    return team.members.filter((member) => member.isOwner || member.role === 'dj');
  }, [team]);

  if (loading && !team) {
    return <section className="freq-panel p-4 text-sm text-tw-muted">Loading channel team…</section>;
  }
  if (!team) {
    return (
      <section className="freq-panel p-4 text-sm text-[#e2b7b7]">
        {error || 'Could not load the channel team.'}
      </section>
    );
  }

  const isOwner = team.me.isOwner;
  const abilities = team.me.abilities;
  const nameOf = (userId: string) => team.members.find((m) => m.userId === userId)?.displayName || 'that person';

  const sendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim()) return;
    await run('invite', async () => {
      const result = await inviteTeamMember(stationId, {
        username,
        role: inviteRole,
        commandsAllowed: inviteRole === 'producer' ? inviteCommands : false,
      });
      setUsername('');
      setInviteCommands(false);
      return `Invite sent to ${result.invite.displayName} (@${result.invite.handle}) as ${result.invite.roleLabel}.`;
    });
  };

  return (
    <section className="space-y-4 rounded-lg border border-freq-neon/35 bg-freq-black p-4 text-white">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white">Channel team</h2>
          <p className="text-xs text-tw-muted">
            {channelName || team.station.name} · You are <span className="font-semibold text-freq-neon">{team.me.displayName || team.me.handle || 'Someone'}</span>
            <span className="ml-1 rounded border border-tw-border px-1 text-[9px] font-semibold uppercase tracking-wide text-tw-muted">{team.me.roleLabel}</span>
            {team.onAirName ? ` · On air: ${team.onAirName}` : ''}
          </p>
          <AvatarFan
            className="mt-2"
            label={`${team.members.length} on the team`}
            people={team.members.map((member) => ({
              id: member.userId,
              name: member.displayName || member.handle,
              role: member.roleLabel,
            }))}
          />
        </div>
        <button type="button" onClick={() => void load()} className="freq-btn text-xs">Refresh</button>
      </header>

      {error && <p role="alert" className="rounded border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{error}</p>}
      {notice && <p className="rounded border border-freq-neon/40 bg-freq-neon/10 px-3 py-2 text-xs text-freq-neon">{notice}</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-tw-border bg-tw-card p-3">
          <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-freq-neon">You can</h3>
          <ul className="space-y-1 text-xs text-tw-text">
            {abilities.can.map((line) => <li key={line}>• {line}</li>)}
          </ul>
        </div>
        <div className="rounded-lg border border-tw-border bg-tw-card p-3">
          <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-tw-muted">You cannot</h3>
          <ul className="space-y-1 text-xs text-tw-muted">
            {abilities.cannot.length === 0 ? <li>Nothing is blocked for you.</li> : abilities.cannot.map((line) => <li key={line}>• {line}</li>)}
          </ul>
        </div>
      </div>

      {isOwner && (
        <>
          <div className="rounded-lg border border-tw-border bg-tw-card p-3">
            <h3 className="mb-2 text-sm font-bold text-white">Add someone by username</h3>
            <form onSubmit={(e) => void sendInvite(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="@username"
                aria-label="Username to invite"
                className="h-10 min-w-0 rounded-md border border-tw-border bg-tw-black px-3 text-sm text-white placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                aria-label="Role for invite"
                className="h-10 rounded-md border border-tw-border bg-tw-black px-2 text-sm text-white"
              >
                {INVITE_ROLES.map((role) => <option key={role} value={role}>{teamRoleLabel(role)}</option>)}
              </select>
              <button
                type="submit"
                disabled={busy === 'invite' || !username.trim()}
                className="h-10 rounded-md bg-freq-neon px-4 text-sm font-bold text-black hover:bg-freq-neon-hot disabled:opacity-40"
              >
                {busy === 'invite' ? 'Sending…' : 'Send invite'}
              </button>
            </form>
            {inviteRole === 'producer' && (
              <label className="mt-2 flex items-center gap-2 text-xs text-tw-text">
                <input type="checkbox" checked={inviteCommands} onChange={(e) => setInviteCommands(e.target.checked)} />
                Let this producer use desk commands (FX and mixer only, no decks).
              </label>
            )}
            <p className="mt-2 text-[11px] text-tw-muted">They get the invite on their FREQ account and accept or decline it there.</p>
          </div>

          {team.invites.length > 0 && (
            <div className="rounded-lg border border-tw-border bg-tw-card p-3">
              <h3 className="mb-2 text-sm font-bold text-white">Pending invites</h3>
              <ul className="space-y-2">
                {team.invites.map((invite) => (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-tw-border px-3 py-2">
                    <span className="min-w-0 text-xs text-tw-text">
                      <span className="font-bold">{invite.displayName}</span> @{invite.handle} · {invite.roleLabel}
                      {invite.role === 'producer' && invite.commandsAllowed ? ' · desk commands' : ''}
                    </span>
                    <button
                      type="button"
                      disabled={busy === `cancel-${invite.id}`}
                      onClick={() => void run(`cancel-${invite.id}`, async () => { await cancelTeamInvite(stationId, invite.id); return 'Invite cancelled.'; })}
                      className="rounded border border-[#c48080]/40 px-2 py-1 text-[11px] font-bold text-[#e2b7b7] hover:bg-[#c48080]/15 disabled:opacity-40"
                    >
                      Cancel invite
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-lg border border-tw-border bg-tw-card p-3">
            <h3 className="mb-2 text-sm font-bold text-white">Members</h3>
            <ul className="space-y-2">
              {team.members.map((member) => (
                <li key={member.userId} className="flex flex-col gap-2 rounded-md border border-tw-border px-3 py-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{member.displayName}</p>
                    <p className="truncate text-[11px] text-tw-muted">@{member.handle || 'user'}{member.isOwner ? ' · channel owner' : ''}</p>
                  </div>
                  {member.isOwner ? (
                    <span className="rounded-full border border-freq-neon/50 px-2 py-0.5 text-[11px] font-bold text-freq-neon">Owner</span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={member.role}
                        aria-label={`Role for ${member.displayName}`}
                        disabled={busy === `role-${member.userId}`}
                        onChange={(e) => {
                          const role = e.target.value as InviteRole;
                          void run(`role-${member.userId}`, async () => {
                            await setTeamMemberRole(stationId, member.userId, role);
                            return `${member.displayName} is now ${teamRoleLabel(role)}.`;
                          });
                        }}
                        className="h-8 rounded border border-tw-border bg-tw-black px-2 text-xs text-white"
                      >
                        {INVITE_ROLES.map((role) => <option key={role} value={role}>{teamRoleLabel(role)}</option>)}
                      </select>
                      {member.role === 'producer' && (
                        <label className="flex items-center gap-1 text-[11px] text-tw-muted">
                          <input
                            type="checkbox"
                            checked={member.commandsAllowed}
                            disabled={busy === `cmd-${member.userId}`}
                            onChange={(e) => {
                              const allowed = e.target.checked;
                              void run(`cmd-${member.userId}`, async () => {
                                await setTeamMemberCommands(stationId, member.userId, allowed);
                                return allowed
                                  ? `${member.displayName} can use desk commands.`
                                  : `${member.displayName} can no longer use desk commands.`;
                              });
                            }}
                          />
                          Desk commands
                        </label>
                      )}
                      <button
                        type="button"
                        disabled={busy === `remove-${member.userId}`}
                        onClick={() => void run(`remove-${member.userId}`, async () => {
                          await removeTeamMember(stationId, member.userId);
                          return `${member.displayName} was removed from the channel team.`;
                        })}
                        className="rounded border border-[#c48080]/40 px-2 py-1 text-[11px] font-bold text-[#e2b7b7] hover:bg-[#c48080]/15 disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-tw-border bg-tw-card p-3">
            <h3 className="mb-1 text-sm font-bold text-white">Who holds each deck</h3>
            <p className="mb-3 text-[11px] text-tw-muted">
              Solo show: pick the same DJ for Deck A and Deck B. B2B: pick one DJ for each deck. Only the holder can load or play that deck.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <label className="block text-xs text-tw-muted">
                Deck A
                <select value={deckA} onChange={(e) => setDeckA(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-tw-border bg-tw-black px-2 text-sm text-white">
                  <option value="">No one</option>
                  {holderOptions.map((member) => <option key={member.userId} value={member.userId}>{member.displayName} ({teamRoleLabel(member.role)})</option>)}
                </select>
              </label>
              <label className="block text-xs text-tw-muted">
                Deck B
                <select value={deckB} onChange={(e) => setDeckB(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-tw-border bg-tw-black px-2 text-sm text-white">
                  <option value="">No one</option>
                  {holderOptions.map((member) => <option key={member.userId} value={member.userId}>{member.displayName} ({teamRoleLabel(member.role)})</option>)}
                </select>
              </label>
              <button
                type="button"
                disabled={busy === 'decks'}
                onClick={() => void run('decks', async () => {
                  const result = await setDeckPositions(stationId, deckA || null, deckB || null);
                  return `Deck holders saved. On air: ${result.onAirName}.`;
                })}
                className="h-10 self-end rounded-md bg-freq-neon px-4 text-sm font-bold text-black hover:bg-freq-neon-hot disabled:opacity-40"
              >
                {busy === 'decks' ? 'Saving…' : 'Save decks'}
              </button>
            </div>

            <div className="mt-4 border-t border-tw-border pt-3">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-freq-neon">Hand a deck over during a show</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_auto]">
                <select value={handoverDeckId} onChange={(e) => setHandoverDeckId(e.target.value as 'A' | 'B')} aria-label="Deck to hand over" className="h-10 rounded-md border border-tw-border bg-tw-black px-2 text-sm text-white">
                  <option value="A">Deck A</option>
                  <option value="B">Deck B</option>
                </select>
                <select value={handoverTo} onChange={(e) => setHandoverTo(e.target.value)} aria-label="Hand deck to" className="h-10 min-w-0 rounded-md border border-tw-border bg-tw-black px-2 text-sm text-white">
                  <option value="">Choose DJ…</option>
                  {holderOptions.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}
                </select>
                <button
                  type="button"
                  disabled={busy === 'handover' || !handoverTo}
                  onClick={() => void run('handover', async () => {
                    const result = await handoverDeck(stationId, handoverDeckId, handoverTo || null);
                    setHandoverTo('');
                    return `${result.message} On air: ${result.onAirName}.`;
                  })}
                  className="h-10 rounded-md border border-freq-neon/60 px-4 text-sm font-bold text-freq-neon hover:bg-freq-neon/10 disabled:opacity-40"
                >
                  Hand over
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full border border-tw-border px-2 py-1 text-tw-muted">
                  Deck A: {team.deckPositions.A?.name || 'No one'}
                </span>
                <span className="rounded-full border border-tw-border px-2 py-1 text-tw-muted">
                  Deck B: {team.deckPositions.B?.name || 'No one'}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-tw-muted">A handover posts a line in station chat and updates who is on air.</p>
            </div>
          </div>

          <div className="rounded-lg border border-tw-border bg-tw-card p-3">
            <h3 className="mb-2 text-sm font-bold text-white">What each role can do</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ROLE_HELP.map((item) => (
                <div key={item.role} className="rounded-md border border-tw-border px-3 py-2">
                  <p className="text-xs font-bold text-freq-neon">{item.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-tw-muted">{item.help}</p>
                </div>
              ))}
            </div>
          </div>

          {history.length > 0 && (
            <div className="rounded-lg border border-tw-border bg-tw-card p-3">
              <h3 className="mb-2 text-sm font-bold text-white">Recent hosts</h3>
              <ul className="space-y-1 text-xs text-tw-muted">
                {history.slice(0, 6).map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-tw-text">{entry.displayName}{entry.deck ? ` · Deck ${entry.deck}` : ''}</span>
                    <span className="font-mono text-[10px]">
                      {entry.startedAt ? new Date(entry.startedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                      {entry.endedAt ? '' : ' · now'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default ChannelTeamPanel;
