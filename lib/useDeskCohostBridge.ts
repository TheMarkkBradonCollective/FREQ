import { useEffect, useRef } from 'react';
import { apiBase } from '../services/apiClient.ts';
import type { CohostStateSnapshot, DriverInfo } from '../shared/cohost.ts';
import type { CommandResult } from '../shared/deskCohost.ts';

export type CohostBridgeInfo = {
  studioOnline: boolean;
  activeCohosts: number;
  driver: DriverInfo | null;
  lastError: string;
};

type Options = {
  token: string | null;
  stationId: string;
  getSnapshot: () => CohostStateSnapshot;
  execute: (command: { kind: string; payload: Record<string, unknown> }) => Promise<CommandResult>;
  onInfo: (info: CohostBridgeInfo) => void;
};

type RuntimeResponse = {
  ok?: boolean;
  pending?: Array<{ seq: number; kind: string; payload: Record<string, unknown> }>;
  activeCohosts?: number;
  driver?: DriverInfo | null;
  error?: string;
};

/**
 * Browser desk acts as the runtime bridge for the co-host console:
 * publishes the desk snapshot, polls and applies co-host commands, and acks them.
 */
export function useDeskCohostBridge(options: Options) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const token = options.token;
    const stationId = options.stationId;
    if (!token || !stationId) return;
    let disposed = false;
    let busy = false;
    let acks: Array<{ seq: number; ok: boolean; error?: string }> = [];

    const postRuntime = async (body: Record<string, unknown>): Promise<RuntimeResponse | null> => {
      const res = await fetch(`${apiBase()}/api/station-cohosts/runtime`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ stationId, ...body }),
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as RuntimeResponse;
      if (!res.ok) throw new Error(data.error || `Runtime request failed (${res.status}).`);
      return data;
    };

    const tick = async () => {
      if (busy || disposed) return;
      busy = true;
      try {
        const snapshot = optionsRef.current.getSnapshot();
        const data = await postRuntime({ snapshot, windowClosed: false, ownerActiveAt: Date.now(), acks });
        acks = [];
        if (disposed) return;
        optionsRef.current.onInfo({
          studioOnline: true,
          activeCohosts: Number(data?.activeCohosts) || 0,
          driver: data?.driver ?? null,
          lastError: '',
        });
        const pending = Array.isArray(data?.pending) ? data.pending : [];
        for (const command of pending) {
          if (disposed) break;
          const result = await optionsRef.current.execute({ kind: command.kind, payload: command.payload || {} });
          acks.push({ seq: command.seq, ok: result.ok, error: result.error });
        }
        if (acks.length && !disposed) {
          const outgoing = acks;
          acks = [];
          await postRuntime({ acks: outgoing }).catch(() => undefined);
        }
      } catch (error) {
        if (!disposed) {
          optionsRef.current.onInfo({
            studioOnline: false,
            activeCohosts: 0,
            driver: null,
            lastError: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        busy = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 1200);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [options.token, options.stationId]);
}
