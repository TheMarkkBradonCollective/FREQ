import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectMidi, listenMidi, subscribeMidi } from '../gear/access';
import {
  detectControllerProfile,
  LIGHT_TARGETS,
  type LightBinding,
  type LightLearnMessage,
} from '../../../shared/controllerProfiles.ts';
import {
  MAPPING_EVENT,
  addBinding,
  bindingLabel,
  clearAllBindings,
  clearAllLights,
  clearBinding,
  clearLightBinding,
  exportMappingProfile,
  importMappingProfile,
  pickActivePort,
  readCalibration,
  readMappingProfile,
  rememberController,
  renameMappingProfile,
  saveCalibration as persistCalibration,
  setLightBinding,
  type MappingProfile,
  type MidiBinding,
} from '../../../shared/midiMappings.ts';
import type { CalibrationKind, ControllerCalibration } from '../../../shared/controllerCalibration.ts';
import {
  actionName,
  defaultBindingForAction,
  midiMessageText,
  MidiControllerEngine,
  rawHex,
  type MidiEdge,
  type RawMidiInput,
} from './controllerMap';

export type { MidiEdge } from './controllerMap';

export type CalibrationLive = {
  kind: CalibrationKind;
  type: 'cc' | 'note';
  channel: number;
  number: number;
  value: number;
  edge: MidiEdge;
  at: number;
};

export type MidiMonitorRow = {
  id: number;
  at: number;
  port: string;
  raw: string;
  text: string;
  mapped: string;
  action: string;
};

const MAX_ROWS = 80;
const CC_FLUSH_MS = 24;

let incomingHook: ((status: number, data1: number, data2: number) => void) | null = null;

/** Lets the output feedback layer suppress echoes of messages that just arrived. */
export function onMidiIncoming(hook: (status: number, data1: number, data2: number) => void) {
  incomingHook = hook;
  return () => {
    if (incomingHook === hook) incomingHook = null;
  };
}

function lightTargetLabel(target: string): string {
  const [first, ...rest] = target.split(':');
  const key = rest.length ? rest.join(':') : first;
  const found = LIGHT_TARGETS.find((item) => item.key === key);
  if (found?.global || !rest.length) return found?.label ?? key;
  return `Deck ${first} · ${found?.label ?? key}`;
}

/**
 * Web MIDI input hook driven by the pure MidiControllerEngine.
 * Supports any controller profile, saved MIDI Learn mappings per controller,
 * shift layers, 14-bit CC pairs, relative encoders, stuck-note cleanup,
 * unplug/reconnect and MIDI Learn for inputs and lights.
 */
export function useMidi(onAction: (action: string, value: number, edge: MidiEdge, raw?: number) => void, monitorEnabled = false) {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const monitorRef = useRef(monitorEnabled);
  monitorRef.current = monitorEnabled;
  const [inputs, setInputs] = useState<string[]>([]);
  const [activePort, setActivePort] = useState('');
  const activePortRef = useRef('');
  activePortRef.current = activePort;
  const [error, setError] = useState('');
  const [monitor, setMonitor] = useState<MidiMonitorRow[]>([]);
  const [messageCount, setMessageCount] = useState(0);
  const [testOn, setTestOn] = useState(false);
  const [mappingVersion, setMappingVersion] = useState(0);
  const [armed, setArmedState] = useState<string | null>(null);
  const armedRef = useRef<string | null>(null);
  const [armedShift, setArmedShiftState] = useState(false);
  const armedShiftRef = useRef(false);
  const [lightArmed, setLightArmedState] = useState<string | null>(null);
  const lightArmedRef = useRef<string | null>(null);
  const [lightVersion, setLightVersion] = useState(0);
  const [calLive, setCalLive] = useState<CalibrationLive | null>(null);
  const [calListening, setCalListening] = useState<CalibrationKind | null>(null);
  const calListenRef = useRef<CalibrationKind | null>(null);
  const enginesRef = useRef(new Map<string, MidiControllerEngine>());
  const lastPortRef = useRef('');
  const eventCountRef = useRef(0);

  const getEngine = useCallback((port: string): MidiControllerEngine => {
    const key = port || 'MIDI input';
    let engine = enginesRef.current.get(key);
    if (!engine) {
      engine = new MidiControllerEngine(key, readMappingProfile(key).bindings, readCalibration(key));
      enginesRef.current.set(key, engine);
    }
    return engine;
  }, []);

  const setArmed = useCallback((action: string | null, shift = false) => {
    armedRef.current = action;
    armedShiftRef.current = shift;
    setArmedState(action);
    setArmedShiftState(shift);
  }, []);

  const setLightArmed = useCallback((target: string | null) => {
    lightArmedRef.current = target;
    setLightArmedState(target);
  }, []);

  const startCalibrationListen = useCallback((kind: CalibrationKind | null) => {
    calListenRef.current = kind;
    setCalLive(null);
    setCalListening(kind);
  }, []);

  const notifyMappingChanged = useCallback(() => {
    enginesRef.current.clear();
    setMappingVersion((value) => value + 1);
    setLightVersion((value) => value + 1);
  }, []);

  const selectPort = useCallback((name: string) => {
    if (!name) return;
    setActivePort(name);
    rememberController(name);
    enginesRef.current.clear();
    setMappingVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    const onChange = () => {
      enginesRef.current.clear();
      setMappingVersion((value) => value + 1);
    };
    window.addEventListener(MAPPING_EVENT, onChange);
    return () => window.removeEventListener(MAPPING_EVENT, onChange);
  }, []);

  useEffect(() => {
    let dead = false;
    let flushTimer = 0;
    let idleTimer = 0;
    let pulseTimer = 0;
    let sequence = 0;
    let count = 0;
    let lamp = false;
    const pendingRows: MidiMonitorRow[] = [];
    // Continuous controls are coalesced into one update per ~24 ms. Relative
    // encoders accumulate their movement so fast spins do not flood React.
    const queued = new Map<string, { value: number; raw: number; edge: MidiEdge; bits: 7 | 14; relative?: boolean }>();

    const flush = () => {
      flushTimer = 0;
      if (dead || !queued.size) return;
      const batch = Array.from(queued.entries());
      queued.clear();
      for (const [action, item] of batch) {
        if (dead) return;
        onActionRef.current(action, item.value, item.edge, item.raw);
      }
    };

    const flushMonitor = () => {
      idleTimer = 0;
      if (dead || !pendingRows.length) return;
      if (!monitorRef.current) {
        pendingRows.length = 0;
        return;
      }
      const batch = pendingRows.splice(0, pendingRows.length);
      setMonitor((previous) => [...batch.slice().reverse(), ...previous].slice(0, MAX_ROWS));
      setMessageCount(count);
    };

    const pulse = () => {
      if (!monitorRef.current) return;
      if (!lamp) {
        lamp = true;
        setTestOn(true);
      }
      if (pulseTimer) window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => {
        lamp = false;
        pulseTimer = 0;
        setTestOn(false);
      }, 240);
    };

    const dispatchEvent = (action: string, value: number, edge: MidiEdge, raw: number) => {
      if (edge === 'cc') {
        const key = action;
        const prev = queued.get(key);
        if (key.startsWith('jog:') || key === 'browse' || key === 'fxbeat' || key === 'fxselect') {
          const delta = (raw || 64) - 64;
          const prevDelta = prev && prev.relative ? prev.raw - 64 : 0;
          const nextDelta = Math.max(-64, Math.min(63, prevDelta + delta));
          queued.set(key, {
            value: Math.min(1, Math.abs(nextDelta) / 64),
            raw: 64 + nextDelta,
            edge: 'cc',
            bits: 7,
            relative: true,
          });
        } else {
          queued.set(key, { value, raw, edge: 'cc', bits: 7 });
        }
        if (!flushTimer) flushTimer = window.setTimeout(flush, CC_FLUSH_MS);
      } else {
        onActionRef.current(action, value, edge, raw);
      }
    };

    const stopListen = listenMidi((event, port) => {
      if (dead) return;
      const data = event.data;
      if (!data || !data.length) return;
      if (data.length >= 2) incomingHook?.(Number(data[0]) & 0xff, Number(data[1]) & 0x7f, Number(data[2] ?? 0) & 0x7f);
      const cleanPort = port || lastPortRef.current || 'MIDI input';
      lastPortRef.current = cleanPort;
      const engine = getEngine(cleanPort);
      engine.arm(armedRef.current, armedShiftRef.current);
      const result = engine.handle(data, cleanPort, Date.now());
      const parsed: RawMidiInput | undefined = result.raw;
      let action = result.action;
      let mapped = result.mapped;
      if (parsed && calListenRef.current) {
        setCalLive({
          kind: calListenRef.current,
          type: parsed.type,
          channel: parsed.channel,
          number: parsed.number,
          value: parsed.value,
          edge: parsed.edge,
          at: Date.now(),
        });
      }

      if (parsed && lightArmedRef.current && (parsed.edge === 'note-on' || (parsed.type === 'cc' && parsed.value > 0))) {
        const target = lightArmedRef.current;
        const key = target.split(':').slice(1).join(':') || target;
        const continuous = LIGHT_TARGETS.find((item) => item.key === key)?.continuous === true;
        const message: LightLearnMessage = {
          type: parsed.type, channel: parsed.channel, number: parsed.number, value: parsed.value,
        };
        setLightBinding(cleanPort, target, message, continuous);
        setLightArmed(null);
        mapped = `Light saved: ${lightTargetLabel(target)} · ${parsed.type === 'cc' ? 'CC' : 'Note'} ${parsed.number}`;
        action = '';
        notifyMappingChanged();
      } else if (result.learn) {
        addBinding(cleanPort, result.learn.binding);
        setArmed(null);
        mapped = `Bound: ${actionName(result.learn.action)}${result.learn.shift ? ' · shift' : ''}`;
        notifyMappingChanged();
      }

      if (result.event && !result.learn) {
        const ev = result.event;
        dispatchEvent(ev.action, ev.value, ev.edge, ev.raw);
      }

      if (monitorRef.current) {
        const row: MidiMonitorRow = {
          id: ++sequence,
          at: Date.now(),
          port: cleanPort,
          raw: rawHex(data),
          text: parsed ? midiMessageText(parsed) : 'Other MIDI message',
          mapped,
          action,
        };
        pendingRows.push(row);
      }
      eventCountRef.current += 1;
      count = eventCountRef.current;
      if (!idleTimer) idleTimer = window.setTimeout(flushMonitor, 80);
      pulse();
    });

    const stopState = subscribeMidi((names, err) => {
      if (dead) return;
      setInputs(names);
      setError(err);
      const nextActive = pickActivePort(names);
      if (nextActive) {
        setActivePort(nextActive);
        rememberController(nextActive);
      } else {
        setActivePort('');
        // Controller unplugged: release held notes and shift state.
        enginesRef.current.forEach((engine) => engine.reset());
      }
      // Remove engines for ports that disappeared (fresh mapping on replug).
      const live = new Set(names);
      for (const key of [...enginesRef.current.keys()]) {
        if (!live.has(key)) enginesRef.current.delete(key);
      }
    });

    // Stuck-note failsafe: a missed note-off must never leave cue or a pad held.
    const sweep = window.setInterval(() => {
      if (dead) return;
      const now = Date.now();
      enginesRef.current.forEach((engine) => {
        const released = engine.releaseStuck(now, 6000);
        for (const ev of released) dispatchEvent(ev.action, ev.value, ev.edge, ev.raw);
      });
    }, 700);

    void connectMidi();
    return () => {
      dead = true;
      window.clearInterval(sweep);
      if (flushTimer) window.clearTimeout(flushTimer);
      if (idleTimer) window.clearTimeout(idleTimer);
      if (pulseTimer) window.clearTimeout(pulseTimer);
      stopListen();
      stopState();
    };
    // Stable refs keep this listener alive for the app session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const port = activePort || inputs[0] || '';
  const profile = useMemo(() => detectControllerProfile(port), [port]);
  const mapping = useMemo<MappingProfile>(() => {
    void mappingVersion;
    return readMappingProfile(port);
  }, [port, mappingVersion, lightVersion]);
  const bindings = mapping.bindings;

  const saveBindings = (next: MidiBinding[]) => {
    // Kept for callers that inspect bindings; mutations go through mapping store helpers.
    void next;
    notifyMappingChanged();
  };
  void saveBindings;

  return {
    inputs,
    activePort: port,
    selectPort,
    profile,
    mappingProfile: mapping,
    mapName: mapping.name,
    bindings,
    armed,
    armedShift,
    error,
    monitor,
    messageCount,
    testOn,
    setArmed,
    lightArmed,
    lightVersion,
    setLightArmed,
    label(action: string, shift = false) {
      const found = bindings.find((item) => item.action === action && Boolean(item.shift) === shift);
      if (found) return bindingLabel(found);
      const def = defaultBindingForAction(action, port, shift);
      return def ? `Default · ${bindingLabel({ ...def, shift })}` : '';
    },
    lightBindings(forPort: string) {
      void lightVersion;
      return readMappingProfile(forPort || port).lights;
    },
    lightProfileName(forPort: string) {
      return readMappingProfile(forPort || port).name;
    },
    renameLightProfile(forPort: string, name: string) {
      renameMappingProfile(forPort || port, name);
      notifyMappingChanged();
    },
    renameMapping(name: string) {
      renameMappingProfile(port, name);
      notifyMappingChanged();
    },
    clearLight(forPort: string, target: string) {
      clearLightBinding(forPort || port, target);
      notifyMappingChanged();
    },
    clearLightProfile(forPort: string) {
      clearAllLights(forPort || port);
      notifyMappingChanged();
    },
    clearLights() {
      clearAllLights(port);
      notifyMappingChanged();
    },
    clear(action: string, shift = false) {
      clearBinding(port, action, shift);
      notifyMappingChanged();
    },
    clearAll() {
      clearAllBindings(port);
      notifyMappingChanged();
    },
    calibration(forPort: string) {
      void mappingVersion;
      return readCalibration(forPort || port);
    },
    saveCalibration(forPort: string, next: ControllerCalibration) {
      const saved = persistCalibration(forPort || port, next);
      notifyMappingChanged();
      return saved;
    },
    calLive,
    calListening,
    startCalibrationListen,
    exportMap() {
      return exportMappingProfile(port);
    },
    importMap(json: string) {
      const result = importMappingProfile(port, json);
      if (result.ok) notifyMappingChanged();
      return result;
    },
    /** Force a refresh after light/mapping changes from another window. */
    refreshMappings: notifyMappingChanged,
    connect: connectMidi,
    lightTargets: LIGHT_TARGETS,
    lightTargetLabel,
    previewMidi(data: ArrayLike<number>, forPort = port) {
      // Test helper used by the virtual MIDI port test page.
      return getEngine(forPort).handle(data, forPort, Date.now());
    },
    /** Direct access for unit tests (virtual MIDI port). */
    __engineForTest(forPort: string) {
      return getEngine(forPort);
    },
    /** Exposed so UI can show a binding entry label. */
    bindingText(binding: Pick<LightBinding, 'status' | 'data1'> & { label?: string }) {
      return binding.label ?? `0x${binding.status.toString(16).toUpperCase()} · ${binding.data1}`;
    },
  };
}

export type { RawMidiInput };

export type UseMidi = ReturnType<typeof useMidi>;
