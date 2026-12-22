import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createUpdateState,
  installDecision,
  updateNotice,
  type UpdateState,
} from '../../shared/updateState';

export type InstallResult = { installed: boolean; blocked?: boolean; message?: string };

export function useUpdater() {
  const api = typeof window !== 'undefined' ? window.freqUpdater : undefined;
  const [state, setState] = useState<UpdateState>(() => createUpdateState(__APP_VERSION__));

  useEffect(() => {
    if (!api) return;
    let alive = true;
    void api.getState().then((next) => {
      if (alive) setState(next);
    }).catch(() => undefined);
    const stop = api.subscribe((next) => setState(next));
    return () => {
      alive = false;
      stop();
    };
  }, [api]);

  const check = useCallback(() => {
    if (!api) return;
    void api.check().then(setState).catch(() => undefined);
  }, [api]);

  const install = useCallback(async (): Promise<InstallResult> => {
    if (!api) return { installed: false, blocked: false, message: 'Auto-update works in the FREQ Studio desktop app.' };
    try {
      return await api.install();
    } catch (err) {
      return { installed: false, blocked: false, message: err instanceof Error ? err.message : String(err) };
    }
  }, [api]);

  const dismiss = useCallback(() => {
    if (!api) return;
    void api.dismiss().then(setState).catch(() => undefined);
  }, [api]);

  const dismissFailure = useCallback(() => {
    if (!api) return;
    void api.dismissFailure().then(setState).catch(() => undefined);
  }, [api]);

  const openRelease = useCallback(() => {
    if (!api) return;
    void api.openRelease().catch(() => undefined);
  }, [api]);

  const notice = useMemo(() => updateNotice(state), [state]);
  const decision = useMemo(() => installDecision(state), [state]);

  return {
    state,
    available: Boolean(api),
    notice,
    failureNotice: state.failureNotice,
    decision,
    check,
    install,
    dismiss,
    dismissFailure,
    openRelease,
  };
}
