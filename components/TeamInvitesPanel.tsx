import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  acceptTeamInvite,
  declineTeamInvite,
  fetchMyTeamInvites,
  fetchMyTeams,
  type MyTeam,
  type TeamInvite,
} from '../services/teamService';

/** Profile inbox: pending channel team invites and the channels where I am a team member. */
const TeamInvitesPanel: React.FC = () => {
  const { user } = useAuth();
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [nextInvites, nextTeams] = await Promise.all([fetchMyTeamInvites(), fetchMyTeams()]);
      setInvites(nextInvites);
      setTeams(nextTeams);
      setError('');
    } catch {
      /* profile stays quiet when offline */
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setInvites([]);
      setTeams([]);
      return;
    }
    void load();
  }, [user, load]);

  const respond = async (invite: TeamInvite, accept: boolean) => {
    setBusyId(invite.id);
    setError('');
    setNotice('');
    try {
      if (accept) {
        const result = await acceptTeamInvite(invite.id);
        setNotice(`You joined ${invite.stationName || result.station.name} as ${invite.roleLabel}.`);
      } else {
        await declineTeamInvite(invite.id);
        setNotice(`You declined the invite to ${invite.stationName || 'the channel'}.`);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not answer that invite. Try again.');
    } finally {
      setBusyId('');
    }
  };

  if (!user || (invites.length === 0 && teams.length === 0)) return null;

  return (
    <section className="space-y-3 rounded-lg border border-freq-neon/35 bg-freq-black p-4 text-white">
      <div>
        <h2 className="text-base font-bold text-white">Channel team</h2>
        <p className="text-xs text-tw-muted">Invites to join a channel team, and the teams you are on.</p>
      </div>

      {error && <p role="alert" className="rounded border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{error}</p>}
      {notice && <p className="rounded border border-freq-neon/40 bg-freq-neon/10 px-3 py-2 text-xs text-freq-neon">{notice}</p>}

      {invites.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-tw-muted">Invites waiting for you</h3>
          {invites.map((invite) => (
            <div key={invite.id} className="flex flex-col gap-2 rounded-lg border border-tw-border bg-tw-card p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{invite.stationName || 'FREQ channel'}</p>
                <p className="text-xs text-tw-muted">
                  {invite.invitedBy} invited you as <span className="font-semibold text-freq-neon">{invite.roleLabel}</span>
                  {invite.role === 'producer' && invite.commandsAllowed ? ' with desk commands' : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyId === invite.id}
                  onClick={() => void respond(invite, true)}
                  className="h-9 rounded-md bg-freq-neon px-3 text-xs font-bold text-black hover:bg-freq-neon-hot disabled:opacity-40"
                >
                  Accept
                </button>
                <button
                  type="button"
                  disabled={busyId === invite.id}
                  onClick={() => void respond(invite, false)}
                  className="h-9 rounded-md border border-tw-border px-3 text-xs font-bold text-tw-text hover:border-freq-neon disabled:opacity-40"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {teams.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-tw-muted">Your channel teams</h3>
          {teams.map((team) => (
            <div key={team.stationId} className="flex flex-col gap-2 rounded-lg border border-tw-border bg-tw-card p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{team.stationName}</p>
                <p className="text-xs text-tw-muted">
                  Your role: <span className="font-semibold text-freq-neon">{team.roleLabel}</span>
                  {team.role === 'producer' ? (team.commandsAllowed ? ' · desk commands allowed' : ' · watch and chat') : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { window.location.hash = `#team=${team.stationId}`; }}
                className="h-9 rounded-md border border-freq-neon/60 px-3 text-xs font-bold text-freq-neon hover:bg-freq-neon/10"
              >
                Open team room
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default TeamInvitesPanel;
