/**
 * Browser desk co-host bridge: state snapshot builder and command executor.
 * Pure logic, shared by the /desk runtime publisher and Node tests.
 */
import {
  canModerateChat,
  canPostChat,
  canRunCommand,
  normalizeCohostSnapshot,
  roleLabel,
  validateCommand,
  type CohostRole,
  type CohostStateSnapshot,
  type LibraryItem,
  type StationActorRole,
} from './cohost.ts';

export type DeskSnapshotDeck = {
  id: 'A' | 'B';
  trackId: string | null;
  title: string;
  artist: string;
  positionSec: number;
  durationSec: number;
  playing: boolean;
  bpm: number;
  key: string;
  fxOn: boolean;
  hasTrack: boolean;
};

export type DeskSnapshotInput = {
  live: boolean;
  streamState: string;
  showTitle: string;
  currentTrack: string;
  decks: { A: DeskSnapshotDeck; B: DeskSnapshotDeck };
  fader: { A: number; B: number };
  crossfader: number;
  assign: { A: string; B: string };
  fx: { type: string; beats: number; wet: number };
  controller: { name: string; connected: boolean };
  library: LibraryItem[];
  ownerActiveAt?: number;
};

/** Build the sanitized snapshot the browser co-host console reads. */
export function buildDeskCohostSnapshot(input: DeskSnapshotInput): CohostStateSnapshot {
  return normalizeCohostSnapshot({
    version: 1,
    at: Date.now(),
    live: input.live,
    streamState: input.streamState,
    showTitle: input.showTitle,
    currentTrack: input.currentTrack,
    activeDecks: ['A', 'B'],
    decks: { A: input.decks.A, B: input.decks.B },
    fader: { A: input.fader.A, B: input.fader.B, C: 0, D: 0 },
    crossfader: input.crossfader,
    assign: input.assign,
    fx: input.fx,
    controller: input.controller,
    library: input.library,
    ownerActiveAt: input.ownerActiveAt ?? Date.now(),
  });
}

export type CommandResult = { ok: boolean; error?: string };

export type DeskCohostActions = {
  loadTrack: (deck: 'A' | 'B', trackId: string) => CommandResult | Promise<CommandResult>;
  play: (deck: 'A' | 'B') => CommandResult | Promise<CommandResult>;
  pause: (deck: 'A' | 'B') => CommandResult | Promise<CommandResult>;
  cue: (deck: 'A' | 'B') => CommandResult | Promise<CommandResult>;
  setTempo: (deck: 'A' | 'B', percent: number) => CommandResult | Promise<CommandResult>;
  setFxOn: (deck: 'A' | 'B', on: boolean) => CommandResult | Promise<CommandResult>;
  setFx: (type: string | null, beats: number | null, wet: number | null) => CommandResult | Promise<CommandResult>;
  setFader: (deck: 'A' | 'B', value: number) => CommandResult | Promise<CommandResult>;
  setCrossfader: (value: number) => CommandResult | Promise<CommandResult>;
  setAssign: (deck: 'A' | 'B', value: string) => CommandResult | Promise<CommandResult>;
  relayStart: () => CommandResult | Promise<CommandResult>;
  relayStop: () => CommandResult | Promise<CommandResult>;
};

/** What a co-host role may do in the browser desk console. */
export function cohostRights(role: StationActorRole | string | null | undefined): {
  label: string;
  canControl: boolean;
  canGoLive: boolean;
  canChat: boolean;
  canModerate: boolean;
} {
  return {
    label: roleLabel(role),
    canControl: canRunCommand(role, 'deck.play'),
    canGoLive: canRunCommand(role, 'relay.start'),
    canChat: canPostChat(role),
    canModerate: canModerateChat(role),
  };
}

/**
 * Validate and apply one command from the owner runtime queue.
 * Producer tokens and unknown kinds are refused with a plain error.
 */
export async function applyDeskCohostCommand(
  role: StationActorRole | string | null | undefined,
  command: { kind: string; payload?: Record<string, unknown> },
  actions: DeskCohostActions,
): Promise<CommandResult> {
  const validation = validateCommand(command.kind, command.payload ?? {});
  if (!validation.ok) return { ok: false, error: (validation as { error?: string }).error || 'Invalid control command.' };
  if (!canRunCommand(role, validation.kind)) {
    return { ok: false, error: `${roleLabel(role)} cannot control the desk.` };
  }
  const { kind, payload } = validation;
  try {
    switch (kind) {
      case 'deck.load':
        return await actions.loadTrack(payload.deck as 'A' | 'B', String(payload.trackId));
      case 'deck.play':
        return await actions.play(payload.deck as 'A' | 'B');
      case 'deck.pause':
        return await actions.pause(payload.deck as 'A' | 'B');
      case 'deck.cue':
        return await actions.cue(payload.deck as 'A' | 'B');
      case 'deck.tempo':
        return await actions.setTempo(payload.deck as 'A' | 'B', Number(payload.percent));
      case 'deck.fx':
        return await actions.setFxOn(payload.deck as 'A' | 'B', Boolean(payload.on));
      case 'fx.set':
        return await actions.setFx(
          typeof payload.type === 'string' ? payload.type : null,
          payload.beats === undefined ? null : Number(payload.beats),
          payload.wet === undefined ? null : Number(payload.wet),
        );
      case 'mix.fader':
        return await actions.setFader(payload.deck as 'A' | 'B', Number(payload.value));
      case 'mix.crossfader':
        return await actions.setCrossfader(Number(payload.value));
      case 'mix.assign':
        return await actions.setAssign(payload.deck as 'A' | 'B', String(payload.value));
      case 'relay.start':
        return await actions.relayStart();
      case 'relay.stop':
        return await actions.relayStop();
      default:
        return { ok: false, error: 'Unknown control command.' };
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Library entries shown in the co-host console from the browser library tracks. */
export function deskLibraryItems(
  tracks: Array<{ id: string; title: string; artist: string; bpm: number | null; key?: string; keyName?: string; duration: number }>,
): LibraryItem[] {
  return tracks.slice(0, 250).map((track) => ({
    id: track.id,
    title: track.title || 'Untitled track',
    artist: track.artist || '',
    bpm: track.bpm && track.bpm > 0 ? track.bpm : null,
    key: track.key ? `${track.key}${track.keyName ? ` ${track.keyName}` : ''}` : track.keyName || '',
    durationSec: track.duration > 0 ? track.duration : null,
  }));
}
