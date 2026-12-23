import { useEffect, useRef, useState } from 'react';
import { connectMidi, listenMidi, subscribeMidi } from '../gear/access';
import {
  customBindingsFor,
  customProfileKey,
  detectControllerProfile,
  learnLightBinding,
  readCustomProfiles,
  writeCustomProfiles,
} from '../../../shared/controllerProfiles.ts';
import {
  actionName,
  decodeMidi,
  defaultBindingFor,
  defaultBindingForAction,
  midiMessageText,
  rawHex,
  type MidiEdge,
  type RawMidiInput,
} from './controllerMap';

export type { MidiEdge } from './controllerMap';

type Binding = { type: 'note' | 'cc'; channel: number; number: number; action: string };

export type MidiMonitorRow = {
  id: number;
  at: number;
  port: string;
  raw: string;
  text: string;
  mapped: string;
  action: string;
};

const STORAGE = 'freq.midiMap';
const LIGHT_ARM_KEY = 'freq.midi.lightArm';
const MAX_ROWS = 16;

let incomingHook: ((status: number, data1: number, data2: number) => void) | null = null;

/** Lets the MIDI output layer suppress echoes of messages that just arrived. */
export function onMidiIncoming(hook: (status: number, data1: number, data2: number) => void) {
  incomingHook = hook;
  return () => {
    if (incomingHook === hook) incomingHook = null;
  };
}

function loadBindings(): Binding[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE) || '[]') as Binding[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function bindingText(binding: { type: 'note' | 'cc'; channel: number; number: number }): string {
  return binding.type === 'cc' ? `CC ${binding.number}` : `Note ${binding.number}`;
}

/**
 * Web MIDI listener with built-in DDJ-family defaults, custom MIDI Learn bindings,
 * a live raw message monitor, and a test lamp that lights when any control moves.
 */
export function useMidi(onAction: (action: string, value: number, edge: MidiEdge, raw?: number) => void, monitorEnabled = false) {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const monitorRef = useRef(monitorEnabled);
  monitorRef.current = monitorEnabled;
  const bindingsRef = useRef<Binding[]>(loadBindings());
  const armedRef = useRef<string | null>(null);
  const lightArmedRef = useRef<string | null>(null);
  const [lightArmed, setLightArmedState] = useState<string | null>(null);
  const [lightVersion, setLightVersion] = useState(0);
  const portRef = useRef('');
  const [bindings, setBindings] = useState<Binding[]>(bindingsRef.current);
  const [armed, setArmedState] = useState<string | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [monitor, setMonitor] = useState<MidiMonitorRow[]>([]);
  const [messageCount, setMessageCount] = useState(0);
  const [testOn, setTestOn] = useState(false);

  const persist = (next: Binding[]) => {
    bindingsRef.current = next;
    setBindings(next);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  const setArmed = (action: string | null) => {
    armedRef.current = action;
    setArmedState(action);
  };

  const setLightArmed = (target: string | null) => {
    lightArmedRef.current = target;
    setLightArmedState(target);
  };

  const notifyLights = () => {
    setLightVersion((value) => value + 1);
    try {
      window.dispatchEvent(new CustomEvent('freq-midi-lights'));
    } catch {
      /* no window in tests */
    }
  };

  /** Save a custom Light Learn profile for the current port/model. */
  const saveLightProfile = (port: string, updater: (profile: { name: string; bindings: Record<string, { status: number; data1: number; data2?: number; label?: string }> }) => void) => {
    const profile = detectControllerProfile(port);
    const key = customProfileKey(profile, port);
    const all = readCustomProfiles();
    const current = all[key] ?? { name: `${profile.name} custom lights`, bindings: {} };
    updater(current);
    all[key] = current;
    writeCustomProfiles(all);
    notifyLights();
  };

  useEffect(() => {
    let dead = false;
    let flushTimer = 0;
    let idleTimer = 0;
    let pulseTimer = 0;
    let sequence = 0;
    let count = 0;
    let lamp = false;
    const pending: MidiMonitorRow[] = [];
    // Continuous controls are coalesced into one update per ~30 ms. Jog encoders
    // accumulate their movement so a fast spin cannot flood React or the engine.
    const queued = new Map<string, { value: number; raw: number; edge: MidiEdge }>();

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
      if (dead || !pending.length) return;
      if (!monitorRef.current) {
        pending.length = 0;
        return;
      }
      const batch = pending.splice(0, pending.length);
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

    const stopListen = listenMidi((event, port) => {
      if (dead) return;
      const data = event.data;
      if (!data || !data.length) return;
      if (data.length >= 2) incomingHook?.(Number(data[0]) & 0xff, Number(data[1]) & 0x7f, Number(data[2] ?? 0) & 0x7f);
      const parsed = decodeMidi(data);
      const cleanPort = port || portRef.current || 'MIDI input';
      if (port) portRef.current = port;
      let action = '';
      let mapped = '';

      if (parsed && lightArmedRef.current && (parsed.edge === 'note-on' || (parsed.type === 'cc' && parsed.value > 0))) {
        const target = lightArmedRef.current;
        const binding = learnLightBinding(
          { type: parsed.type, channel: parsed.channel, number: parsed.number, value: parsed.value },
          target.endsWith(':meter'),
        );
        saveLightProfile(cleanPort, (profile) => {
          profile.bindings[target] = binding;
        });
        setLightArmed(null);
        mapped = `Light saved: ${target} · ${binding.label}`;
      } else if (parsed) {
        mapped = 'Not mapped';
        const armedAction = armedRef.current;
        if (armedAction && (parsed.type === 'cc' || parsed.edge === 'note-on')) {
          const next = bindingsRef.current.filter((item) => item.action !== armedAction);
          next.push({ type: parsed.type, channel: parsed.channel, number: parsed.number, action: armedAction });
          persist(next);
          setArmed(null);
          action = armedAction;
          mapped = `Bound: ${actionName(armedAction)}`;
        } else {
          const learned = bindingsRef.current.find(
            (item) => item.channel === parsed.channel && item.number === parsed.number && item.type === parsed.type,
          );
          let resolved: string | undefined = learned?.action;
          if (resolved) mapped = `${actionName(resolved)} · custom`;
          else {
            const def = defaultBindingFor(parsed, cleanPort);
            if (def) {
              resolved = def.action;
              mapped = actionName(resolved);
            }
          }
          if (resolved) {
            action = resolved;
            if (parsed.edge === 'note-off') {
              // Button release: send at once so cue and hot-cue release never lag.
              onActionRef.current(resolved, 0, 'note-off', parsed.value);
            } else if (parsed.type === 'cc') {
              const isJog = resolved.startsWith('jog:') || resolved === 'browse';
              if (isJog) {
                const prev = queued.get(resolved);
                const accumulated = (prev ? prev.raw - 64 : 0) + (parsed.value - 64);
                const clamped = Math.max(0, Math.min(127, 64 + accumulated));
                queued.set(resolved, { value: (prev?.value ?? 0) + parsed.value / 127, raw: clamped, edge: 'cc' });
              } else {
                queued.set(resolved, { value: parsed.value / 127, raw: parsed.value, edge: 'cc' });
              }
              if (!flushTimer) flushTimer = window.setTimeout(flush, 30);
            } else {
              // Button press: immediate.
              onActionRef.current(resolved, parsed.value / 127, 'note-on', parsed.value);
            }
          }
        }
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
        pending.push(row);
      }
      count += 1;
      if (!idleTimer) idleTimer = window.setTimeout(flushMonitor, 80);
      pulse();
    });

    const stopState = subscribeMidi((names, err) => {
      if (dead) return;
      if (names.length && !portRef.current) portRef.current = names[0];
      setInputs(names);
      setError(err);
    });
    void connectMidi();
    return () => {
      dead = true;
      if (flushTimer) window.clearTimeout(flushTimer);
      if (idleTimer) window.clearTimeout(idleTimer);
      if (pulseTimer) window.clearTimeout(pulseTimer);
      stopListen();
      stopState();
    };
    // persist/setArmed are stable enough for the session; the listener reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    inputs,
    bindings,
    armed,
    error,
    monitor,
    messageCount,
    testOn,
    setArmed,
    lightArmed,
    lightVersion,
    setLightArmed,
    lightBindings(port: string) {
      return customBindingsFor(detectControllerProfile(port), port);
    },
    lightProfileName(port: string) {
      const profile = detectControllerProfile(port);
      const saved = readCustomProfiles()[customProfileKey(profile, port)];
      return saved?.name ?? '';
    },
    renameLightProfile(port: string, name: string) {
      saveLightProfile(port, (profile) => {
        profile.name = name.trim() || profile.name;
      });
    },
    clearLight(port: string, target: string) {
      saveLightProfile(port, (profile) => {
        delete profile.bindings[target];
      });
    },
    clearLightProfile(port: string) {
      const profile = detectControllerProfile(port);
      const all = readCustomProfiles();
      delete all[customProfileKey(profile, port)];
      writeCustomProfiles(all);
      notifyLights();
    },
    clear(action: string) {
      persist(bindingsRef.current.filter((item) => item.action !== action));
    },
    clearAll() {
      persist([]);
    },
    /** Label shown on a learn row: the custom binding if present, else the built-in DDJ default. */
    label(action: string) {
      const found = bindings.find((item) => item.action === action);
      if (found) return bindingText(found);
      const def = defaultBindingForAction(action, portRef.current);
      return def ? `Default · ${bindingText(def)}` : '';
    },
    connect: connectMidi,
  };
}

export type { RawMidiInput };

export type UseMidi = ReturnType<typeof useMidi>;
