import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Shield, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { staffBadgeClass, useStaff } from '../lib/useStaff';
import * as staffService from '../services/staffService';
import {
  STAFF_ROLE_LABEL,
  STAFF_ROLE_SUMMARY,
  STAFF_ROLES,
  type StaffRole,
  type StaffRosterEntry,
} from '../types/staff';

interface StaffConsoleViewProps {
  onBack: () => void;
}

const StaffConsoleView: React.FC<StaffConsoleViewProps> = ({ onBack }) => {
  const { user, refreshUser } = useAuth();
  const { role, hasPermission, assignableRoles } = useStaff();
  const [roster, setRoster] = useState<StaffRosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [handleInput, setHandleInput] = useState('');
  const [pickRole, setPickRole] = useState<StaffRole>('support');
  const [busy, setBusy] = useState(false);

  const canViewRoster = hasPermission('staff.view_roster');
  const canAssign = assignableRoles.length > 0;

  const loadRoster = useCallback(async () => {
    if (!canViewRoster) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRoster(await staffService.loadStaffRoster());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load staff roster.');
    } finally {
      setLoading(false);
    }
  }, [canViewRoster]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (assignableRoles.length > 0 && !assignableRoles.includes(pickRole)) {
      setPickRole(assignableRoles[0]);
    }
  }, [assignableRoles, pickRole]);

  const onAssign = async () => {
    if (!canAssign) return;
    setBusy(true);
    setError(null);
    try {
      const userId = await staffService.findProfileIdByHandle(handleInput);
      if (!userId) {
        setError('No profile found for that handle.');
        return;
      }
      await staffService.assignStaffRole({ userId, role: pickRole });
      setHandleInput('');
      await loadRoster();
      if (userId === user?.id) await refreshUser();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Assign failed.');
    } finally {
      setBusy(false);
    }
  };

  const onRevoke = async (entry: StaffRosterEntry) => {
    if (!canAssign) return;
    if (!window.confirm(`Remove ${entry.displayName} (@${entry.handle}) from staff?`)) return;
    setBusy(true);
    setError(null);
    try {
      await staffService.revokeStaffRole(entry.userId);
      await loadRoster();
      if (entry.userId === user?.id) await refreshUser();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revoke failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!role) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <button type="button" onClick={onBack} className="mb-6 flex items-center gap-2 text-tw-muted hover:text-tw-text">
          <ArrowLeft className="h-5 w-5" /> Back
        </button>
        <p className="text-tw-muted">You are not on the FREQ staff roster.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl animate-fade-in space-y-6 p-4 pb-24 sm:p-6">
      <button type="button" onClick={onBack} className="flex items-center gap-2 text-tw-muted hover:text-tw-text">
        <ArrowLeft className="h-5 w-5" /> Back
      </button>

      <div className="flex items-start gap-4 rounded-xl border border-tw-border bg-tw-card p-5">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-tw-purple/20">
          <Shield className="h-7 w-7 text-tw-purple-l" />
        </span>
        <div>
          <h1 className="text-2xl font-black tracking-tight text-tw-text">Staff console</h1>
          <p className="mt-1 text-sm text-tw-muted">
            Signed in as{' '}
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-bold ${staffBadgeClass(role)}`}>
              {user?.staff?.title ?? STAFF_ROLE_LABEL[role]}
            </span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-tw-muted">{STAFF_ROLE_SUMMARY[role]}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-freq-alert/40 bg-freq-alert/10 px-4 py-3 text-sm text-freq-alert">{error}</div>
      )}

      <section className="rounded-xl border border-tw-border bg-tw-card p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-tw-muted">
          <Users className="h-4 w-4" /> Role ladder
        </h2>
        <ul className="mt-4 space-y-3">
          {STAFF_ROLES.map((r) => (
            <li key={r} className={`rounded-lg border px-4 py-3 ${r === role ? 'border-tw-purple bg-tw-purple/10' : 'border-tw-border'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${staffBadgeClass(r)}`}>{STAFF_ROLE_LABEL[r]}</span>
                {r === role && <span className="text-[10px] font-mono uppercase text-tw-purple-l">You</span>}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-tw-muted">{STAFF_ROLE_SUMMARY[r]}</p>
            </li>
          ))}
        </ul>
      </section>

      {canViewRoster && (
        <section className="rounded-xl border border-tw-border bg-tw-card p-5">
          <h2 className="text-sm font-bold uppercase tracking-wide text-tw-muted">Team roster</h2>
          {loading ? (
            <p className="mt-4 text-sm text-tw-muted">Loading…</p>
          ) : roster.length === 0 ? (
            <p className="mt-4 text-sm text-tw-muted">No staff rows yet. Add your first teammate below.</p>
          ) : (
            <ul className="mt-4 divide-y divide-tw-border">
              {roster.map((entry) => (
                <li key={entry.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-tw-text">{entry.displayName}</p>
                    <p className="text-xs text-tw-muted">
                      @{entry.handle} · {entry.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${staffBadgeClass(entry.role)}`}>
                      {entry.title ?? STAFF_ROLE_LABEL[entry.role]}
                    </span>
                    {canAssign && entry.userId !== user?.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRevoke(entry)}
                        className="text-xs font-semibold text-[#d6bcbc] hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {canAssign && (
        <section className="rounded-xl border border-tw-border bg-tw-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-tw-muted">
            <UserPlus className="h-4 w-4" /> Add or update staff
          </h2>
          <p className="mt-2 text-xs text-tw-muted">Enter an existing FREQ handle. You can only assign roles below your own rank.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="@handle"
              className="h-11 flex-1 rounded-lg border border-tw-border bg-tw-bg px-3 text-sm text-tw-text"
            />
            <select
              value={pickRole}
              onChange={(e) => setPickRole(e.target.value as StaffRole)}
              className="h-11 rounded-lg border border-tw-border bg-tw-bg px-3 text-sm text-tw-text"
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {STAFF_ROLE_LABEL[r]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !handleInput.trim()}
              onClick={() => void onAssign()}
              className="h-11 rounded-lg bg-tw-purple px-5 text-sm font-bold text-white hover:bg-tw-purple-hover disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

export default StaffConsoleView;
