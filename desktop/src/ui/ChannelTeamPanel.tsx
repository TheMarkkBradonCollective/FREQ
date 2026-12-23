import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INVITE_ROLES, type InviteRole } from '../../../shared/channelTeam';
import {
  cancelTeamInvite,
  fetchHostHistory,
  handoverDeck,
  inviteTeamMember,
  refreshTeam,
  removeTeamMember,
  setDeckPositions,
  setTeamMemberCommands,
  setTeamMemberRole,
  setTeamPanelOpen,
  useTeamState,
} from '../team/teamStore';
import {
  holderNameOf,
  holderOptions,
  teamPermissionsFor,
  teamRoleLabel,
  teamStatusMessage,
  type HostHistoryEntry,
} from '../team/teamLogic';

const ROLE_HELP: Array<{ role: InviteRole; title: string; help: string }> = [
  { role: 'dj', title: 'DJ', help: 'Loads tracks and plays on their deck, can go live, and can use the desk.' },
  { role: 'producer', title: 'Producer', help: 'Watches and chats. Desk commands only if you allow them.' },
  { role: 'moderator', title: 'Moderator', help: 'Clears chat and drops song requests.' },
];

function formatWhen(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Channel team panel for Studio's Go Live area.
 * Same words and rules as the website panel; it talks to the same
 * /api/channel-team endpoints and updates the Studio deck locks at once.
 */
export function TeamPanel({ stationId, channelName }: { stationId: string | null; channelName?: string }) {
  const state = useTeamState();
  const team = state.team && state.team.station.id === stationId ? state.team : null;
  const [history, setHistory] = useState<HostHistoryEntry[]>([]);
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
  const deckDirty = useRef(false);

  // While this panel is open the store refreshes team and deck state every few seconds.
  useEffect(() => {
    setTeamPanelOpen(true);
    return () => setTeamPanelOpen(false);
  }, []);

  useEffect(() => {
    setError('');
    setNotice('');
    setHistory([]);
    setDeckA('');
    setDeckB('');
    deckDirty.current = false;
    setHandoverTo('');
    if (stationId) void refreshTeam();
  }, [stationId]);

  const loadHistory = useCallback(async (station: string | null) => {
    if (!station) {
      setHistory([]);
      return;
    }
    try {
      setHistory(await fetchHostHistory(station));
    } catch {
      /* recent hosts are optional */
    }
  }, []);

  const serverA = team?.deckPositions.A?.userId || '';
  const serverB = team?.deckPositions.B?.userId || '';

  useEffect(() => {
    if (!team || deckDirty.current) return;
    setDeckA(serverA);
    setDeckB(serverB);
  }, [team, serverA, serverB]);

  const historyKey = team
    ? `${team.members.length}|${serverA}|${serverB}|${team.live ? '1' : '0'}|${team.invites.length}`
    : '';
  useEffect(() => {
    if (!stationId) return;
    void loadHistory(stationId);
  }, [stationId, historyKey, loadHistory]);

  const holders = useMemo(() => holderOptions(team), [team]);
  const perms = teamPermissionsFor(team);
  const isOwner = perms.isOwner;

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const message = await fn();
      if (message) setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not go through. Try again.');
    } finally {
      setBusy('');
    }
  };

  const doRefresh = () => run('refresh', async () => {
    await refreshTeam();
    await loadHistory(stationId);
  });

  if (!team) {
    const loading = state.status === 'idle' || state.status === 'loading';
    const message = teamStatusMessage(state);
    return (
      <section className="tm-panel">
        <header className="tm-head">
          <div>
            <h2>Channel team</h2>
            <p className="tm-sub">Invite your team, pick who holds Deck A and Deck B, and hand a deck over during a show.</p>
          </div>
          {!loading && (
            <button type="button" className="tm-btn tm-btn-ghost" disabled={busy === 'refresh'} onClick={doRefresh}>
              Refresh
            </button>
          )}
        </header>
        <p className={`tm-msg ${loading ? 'tm-msg-quiet' : 'tm-msg-error'}`} role="status">
          {message}
        </p>
      </section>
    );
  }

  const sendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !stationId) return;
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

  const saveDecks = async () => {
    if (!stationId) return;
    await run('decks', async () => {
      const result = await setDeckPositions(stationId, deckA || null, deckB || null);
      deckDirty.current = false;
      return `Deck holders saved. On air: ${result.onAirName}.`;
    });
  };

  const sendHandover = async () => {
    if (!stationId || !handoverTo) return;
    await run('handover', async () => {
      const result = await handoverDeck(stationId, handoverDeckId, handoverTo || null);
      setHandoverTo('');
      return `${result.message} On air: ${result.onAirName}.`;
    });
  };

  return (
    <section className="tm-panel">
      <header className="tm-head">
        <div>
          <h2>Channel team</h2>
          <p className="tm-sub">
            {channelName || team.station.name} · You are <b>{team.me.roleLabel}</b>
            {team.live ? ' · Show is live' : ''}
          </p>
        </div>
        <button type="button" className="tm-btn tm-btn-ghost" disabled={busy === 'refresh'} onClick={doRefresh}>
          {busy === 'refresh' ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      <div className="tm-chips">
        <span className={`tm-chip ${team.onAirName ? 'tm-chip-live' : ''}`}>On air: <b>{team.onAirName || team.station.name}</b></span>
        <span className="tm-chip">Deck A: <b>{holderNameOf(team, 'A') || 'No one'}</b></span>
        <span className="tm-chip">Deck B: <b>{holderNameOf(team, 'B') || 'No one'}</b></span>
      </div>
      <p className="tm-sub">Stays up to date while this panel is open. Go live and End show on the On air page mark the live session and host history.</p>

      {error && <p className="tm-msg tm-msg-error" role="alert">{error}</p>}
      {notice && <p className="tm-msg tm-msg-ok" role="status">{notice}</p>}
      {state.message && !error && (
        <p className="tm-msg tm-msg-quiet" role="status">{state.message}</p>
      )}

      <div className="tm-grid2">
        <div className="tm-card">
          <p className="tm-kicker">You can</p>
          <ul className="tm-list">
            {team.me.abilities.can.map((line) => <li key={line}>• {line}</li>)}
          </ul>
        </div>
        <div className="tm-card">
          <p className="tm-kicker tm-kicker-dim">You cannot</p>
          <ul className="tm-list">
            {team.me.abilities.cannot.length === 0
              ? <li>Nothing is blocked for you.</li>
              : team.me.abilities.cannot.map((line) => <li key={line}>• {line}</li>)}
          </ul>
        </div>
      </div>

      {isOwner && stationId && (
        <>
          <div className="tm-card">
            <h3>Add someone by username</h3>
            <form onSubmit={(e) => void sendInvite(e)} className="tm-form">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="@username"
                aria-label="Username to invite"
                className="tm-input"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                aria-label="Role for invite"
                className="tm-select"
              >
                {INVITE_ROLES.map((role) => <option key={role} value={role}>{teamRoleLabel(role)}</option>)}
              </select>
              <button
                type="submit"
                disabled={busy === 'invite' || !username.trim()}
                className="tm-btn tm-btn-primary"
              >
                {busy === 'invite' ? 'Sending…' : 'Send invite'}
              </button>
            </form>
            {inviteRole === 'producer' && (
              <label className="tm-check">
                <input type="checkbox" checked={inviteCommands} onChange={(e) => setInviteCommands(e.target.checked)} />
                Let this producer use desk commands (FX and mixer only, no decks).
              </label>
            )}
            <p className="tm-sub">They get the invite on their FREQ account and accept or decline it there.</p>
          </div>

          {team.invites.length > 0 && (
            <div className="tm-card">
              <h3>Pending invites</h3>
              <ul className="tm-list">
                {team.invites.map((invite) => (
                  <li key={invite.id} className="tm-row">
                    <span className="tm-row-main">
                      <b>{invite.displayName} @{invite.handle} · {invite.roleLabel}</b>
                      {invite.role === 'producer' && invite.commandsAllowed ? <small>Desk commands allowed</small> : null}
                    </span>
                    <span className="tm-row-tools">
                      <button
                        type="button"
                        disabled={busy === `cancel-${invite.id}`}
                        onClick={() => void run(`cancel-${invite.id}`, async () => {
                          await cancelTeamInvite(stationId, invite.id);
                          return 'Invite cancelled.';
                        })}
                        className="tm-btn tm-btn-danger tm-btn-ghost"
                      >
                        Cancel invite
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="tm-card">
            <h3>Members</h3>
            <ul className="tm-list">
              {team.members.map((member) => (
                <li key={member.userId} className="tm-row">
                  <div className="tm-row-main">
                    <b>{member.displayName}</b>
                    <small>@{member.handle || 'user'}{member.isOwner ? ' · channel owner' : ''}</small>
                  </div>
                  {member.isOwner ? (
                    <span className="tm-owner-tag">Owner</span>
                  ) : (
                    <div className="tm-row-tools">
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
                        className="tm-select tm-select-sm"
                      >
                        {INVITE_ROLES.map((role) => <option key={role} value={role}>{teamRoleLabel(role)}</option>)}
                      </select>
                      {member.role === 'producer' && (
                        <label className="tm-check">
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
                        className="tm-btn tm-btn-danger tm-btn-ghost"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="tm-card">
            <h3>Who holds each deck</h3>
            <p className="tm-sub">
              Solo show: pick the same DJ for Deck A and Deck B. B2B: pick one DJ for each deck. Only the holder can load or play that deck.
            </p>
            <div className="tm-decks">
              <label className="tm-field">
                Deck A
                <select
                  value={deckA}
                  onChange={(e) => { deckDirty.current = true; setDeckA(e.target.value); }}
                  className="tm-select"
                >
                  <option value="">No one</option>
                  {holders.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.displayName} ({teamRoleLabel(member.role)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="tm-field">
                Deck B
                <select
                  value={deckB}
                  onChange={(e) => { deckDirty.current = true; setDeckB(e.target.value); }}
                  className="tm-select"
                >
                  <option value="">No one</option>
                  {holders.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.displayName} ({teamRoleLabel(member.role)})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy === 'decks'}
                onClick={() => void saveDecks()}
                className="tm-btn tm-btn-primary tm-self-end"
              >
                {busy === 'decks' ? 'Saving…' : 'Save decks'}
              </button>
            </div>
            <hr className="tm-divider" />
            <h4>Hand a deck over during a show</h4>
            <div className="tm-decks tm-decks-handover">
              <select
                value={handoverDeckId}
                onChange={(e) => setHandoverDeckId(e.target.value as 'A' | 'B')}
                aria-label="Deck to hand over"
                className="tm-select"
              >
                <option value="A">Deck A</option>
                <option value="B">Deck B</option>
              </select>
              <select
                value={handoverTo}
                onChange={(e) => setHandoverTo(e.target.value)}
                aria-label="Hand deck to"
                className="tm-select"
              >
                <option value="">Choose DJ…</option>
                {holders.map((member) => (
                  <option key={member.userId} value={member.userId}>{member.displayName}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy === 'handover' || !handoverTo}
                onClick={() => void sendHandover()}
                className="tm-btn tm-btn-outline"
              >
                Hand over
              </button>
            </div>
            <div className="tm-chips">
              <span className="tm-chip">Deck A: <b>{team.deckPositions.A?.name || 'No one'}</b></span>
              <span className="tm-chip">Deck B: <b>{team.deckPositions.B?.name || 'No one'}</b></span>
            </div>
            <p className="tm-sub">A handover posts a line in station chat and updates who is on air.</p>
          </div>

          <div className="tm-card">
            <h3>What each role can do</h3>
            <div className="tm-roles">
              {ROLE_HELP.map((item) => (
                <div key={item.role} className="tm-role">
                  <b>{item.title}</b>
                  <span>{item.help}</span>
                </div>
              ))}
            </div>
          </div>

          {history.length > 0 && (
            <div className="tm-card">
              <h3>Recent hosts</h3>
              <ul className="tm-history">
                {history.slice(0, 6).map((entry) => (
                  <li key={entry.id}>
                    <b>{entry.displayName}{entry.deck ? ` · Deck ${entry.deck}` : ''}</b>
                    <span>
                      {formatWhen(entry.startedAt)}
                      {entry.endedAt ? '' : ' · now'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {!isOwner && (
        <div className="tm-card">
          <h3>Who holds each deck</h3>
          <div className="tm-chips">
            <span className="tm-chip">Deck A: <b>{holderNameOf(team, 'A') || 'No one'}</b></span>
            <span className="tm-chip">Deck B: <b>{holderNameOf(team, 'B') || 'No one'}</b></span>
          </div>
          <p className="tm-sub">
            Only the holder can load or play that deck. Only the channel owner can invite people, change roles or hand a deck over.
          </p>
        </div>
      )}
    </section>
  );
}

export default TeamPanel;
