import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DeskMidiSession,
  lightSupportNote,
  profileForDevice,
  type ImportResult,
  type MappingProfile,
} from '../shared/deskMidi';
import {
  MAPPING_EVENT,
  pickActivePort,
  readMappingProfile,
  rememberController,
} from '../shared/midiMappings';
import type { MidiActionEvent, MidiEdge } from '../desktop/src/dj/controllerMap';

export type DeskMidiStatus = 'idle' | 'connecting' | 'ready' | 'unsupported' | 'denied';

export type DeskMidiAction = (
  action: string,
  value: number,
  edge: MidiEdge,
  raw: number,
  relative: boolean,
) => void;

const REMEMBER_KEY = 'freq.desk.midiEnabled';
const CC_FLUSH_MS = 24;

function readRemembered(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) === '1';
  } catch {
    return false;
  }
}

function writeRemembered() {
  try {
    localStorage.setItem(REMEMBER_KEY, '1');
  } catch {
    /* private mode */
  }
}

function normalizePort(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(midi|usb|port|out|in|output|input)\b/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function midiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

/**
 * Web MIDI for the browser desk. Wraps the shared DeskMidiSession (profiles,
 * MIDI Learn, relative jogs), remembers the connect choice, detects plug and
 * unplug and reconnects on its own when the controller comes back.
 */
export function useDeskMidi(onAction: DeskMidiAction) {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;

  const supported = midiSupported();
  const [status, setStatusState] = useState<DeskMidiStatus>(supported ? 'idle' : 'unsupported');
  const statusRef = useRef<DeskMidiStatus>(status);
  statusRef.current = status;
  const [error, setError] = useState(() =>
    supported
      ? ''
      : 'This browser has no MIDI access. Use Chrome or Edge on this computer to connect a controller. The mouse and keyboard still work.',
  );
  const [inputs, setInputs] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<string[]>([]);
  const [activePort, setActivePortState] = useState('');
  const activePortRef = useRef('');
  activePortRef.current = activePort;
  const [mapping, setMapping] = useState<MappingProfile>(() => readMappingProfile(''));
  const [mappingVersion, setMappingVersion] = useState(0);
  const [armed, setArmedState] = useState<string | null>(null);
  const armedRef = useRef<string | null>(null);
  const [armedShift, setArmedShiftState] = useState(false);
  const armedShiftRef = useRef(false);
  const [pulse, setPulse] = useState(false);
  const pulseOnRef = useRef(false);
  const pulseTimerRef = useRef(0);
  const [messageCount, setMessageCount] = useState(0);
  const [lastAction, setLastAction] = useState('');

  const accessRef = useRef<MIDIAccess | null>(null);
  const sessionRef = useRef<DeskMidiSession | null>(null);
  const connectingRef = useRef<Promise<void> | null>(null);
  type QueuedAction = { action: string; value: number; edge: MidiEdge; raw: number; relative: boolean };
  const queuedRef = useRef<Map<string, QueuedAction>>(new Map<string, QueuedAction>());
  const flushTimerRef = useRef(0);
  const deadRef = useRef(false);

  const ensureSession = useCallback((port: string): DeskMidiSession => {
    if (!sessionRef.current) {
      sessionRef.current = new DeskMidiSession(port);
    } else if (port && sessionRef.current.port !== port) {
      sessionRef.current.setPort(port);
    }
    return sessionRef.current;
  }, []);

  const bumpMapping = useCallback(() => {
    sessionRef.current?.reload();
    setMappingVersion((value) => value + 1);
  }, []);

  const flashPulse = useCallback(() => {
    if (!pulseOnRef.current) {
      pulseOnRef.current = true;
      setPulse(true);
    }
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      pulseOnRef.current = false;
      setPulse(false);
    }, 240);
  }, []);

  const flushQueue = useCallback(() => {
    flushTimerRef.current = 0;
    const batch: QueuedAction[] = Array.from(queuedRef.current.values());
    queuedRef.current.clear();
    for (const item of batch) {
      if (deadRef.current) return;
      onActionRef.current(item.action, item.value, item.edge, item.raw, item.relative);
    }
  }, []);

  const dispatch = useCallback(
    (event: MidiActionEvent) => {
      if (event.edge !== 'cc') {
        onActionRef.current(event.action, event.value, event.edge, event.raw, Boolean(event.relative));
        return;
      }
      const queue = queuedRef.current;
      if (event.relative) {
        const prev = queue.get(event.action);
        const prevDelta = prev && prev.relative ? prev.raw - 64 : 0;
        const nextDelta = Math.max(-64, Math.min(63, prevDelta + (event.raw - 64)));
        queue.set(event.action, {
          action: event.action,
          value: Math.min(1, Math.abs(nextDelta) / 64),
          edge: 'cc',
          raw: 64 + nextDelta,
          relative: true,
        });
      } else {
        queue.set(event.action, {
          action: event.action,
          value: event.value,
          edge: 'cc',
          raw: event.raw,
          relative: false,
        });
      }
      if (!flushTimerRef.current) flushTimerRef.current = window.setTimeout(flushQueue, CC_FLUSH_MS);
    },
    [flushQueue],
  );

  const setArmed = useCallback((action: string | null, shift = false) => {
    armedRef.current = action;
    armedShiftRef.current = shift;
    setArmedState(action);
    setArmedShiftState(shift);
    if (sessionRef.current) sessionRef.current.arm(action, shift);
  }, []);

  const handleData = useCallback(
    (data: ArrayLike<number> | null | undefined, port: string) => {
      if (deadRef.current) return;
      const session = ensureSession(port);
      session.arm(armedRef.current, armedShiftRef.current);
      const result = session.handle(data, Date.now());
      flashPulse();
      setMessageCount((count) => count + 1);
      if (result.learn) {
        setArmed(null, false);
        setLastAction(result.mapped);
        bumpMapping();
        return;
      }
      if (result.event) {
        setLastAction(result.mapped || result.action);
        dispatch(result.event);
      }
    },
    [bumpMapping, dispatch, ensureSession, flashPulse, setArmed],
  );

  const handleDataRef = useRef(handleData);
  handleDataRef.current = handleData;

  const publish = useCallback(() => {
    const access = accessRef.current;
    if (!access) return;
    const names: string[] = [];
    access.inputs.forEach((input) => {
      if (input.state === 'disconnected') return;
      names.push(input.name || 'MIDI input');
    });
    const outNames: string[] = [];
    access.outputs.forEach((output) => {
      if (output.state === 'disconnected') return;
      outNames.push(output.name || 'MIDI output');
    });
    setInputs(names);
    setOutputs(outNames);
    let next = activePortRef.current;
    if (!next || !names.includes(next)) next = pickActivePort(names);
    if (next) {
      rememberController(next);
      ensureSession(next).setPort(next);
    } else {
      // Controller unplugged: release held notes and shift state.
      sessionRef.current?.engine.reset();
    }
    if (next !== activePortRef.current) {
      activePortRef.current = next;
      setActivePortState(next);
      setMapping(readMappingProfile(next));
      setMappingVersion((value) => value + 1);
    }
  }, [ensureSession]);

  const wire = useCallback(() => {
    const access = accessRef.current;
    if (!access) return;
    access.inputs.forEach((input) => {
      if (input.state === 'disconnected') return;
      const port = input.name || 'MIDI input';
      input.onmidimessage = (event: MIDIMessageEvent) => {
        const data = event.data;
        if (!data || !data.length) return;
        handleDataRef.current(data, port);
      };
      try {
        void input.open?.().catch(() => undefined);
      } catch {
        /* no open method */
      }
    });
    access.outputs.forEach((output) => {
      if (output.state === 'disconnected') return;
      try {
        void output.open?.().catch(() => undefined);
      } catch {
        /* no open method */
      }
    });
  }, []);

  const connect = useCallback(async () => {
    if (!midiSupported()) {
      setStatusState('unsupported');
      setError('This browser has no MIDI access. Use Chrome or Edge on this computer to connect a controller. The mouse and keyboard still work.');
      return;
    }
    if (accessRef.current) {
      wire();
      publish();
      return;
    }
    if (connectingRef.current) return connectingRef.current;
    setStatusState('connecting');
    setError('');
    connectingRef.current = (async () => {
      try {
        const access = await navigator.requestMIDIAccess({ sysex: false });
        accessRef.current = access;
        access.onstatechange = () => {
          wire();
          publish();
        };
        wire();
        publish();
        writeRemembered();
        setStatusState('ready');
        setError('');
      } catch {
        setStatusState('denied');
        setError('Chrome blocked MIDI access. Allow MIDI in the site permissions, then click Connect controller again. The mouse and keyboard still work.');
      } finally {
        connectingRef.current = null;
      }
    })();
    return connectingRef.current;
  }, [publish, wire]);

  useEffect(() => {
    deadRef.current = false;
    const onChange = () => bumpMapping();
    window.addEventListener(MAPPING_EVENT, onChange);
    // Stuck-note failsafe: a missed note-off must never leave cue or a pad held.
    const sweep = window.setInterval(() => {
      const session = sessionRef.current;
      if (!session) return;
      const released = session.engine.releaseStuck(Date.now(), 6000);
      for (const event of released) dispatch(event);
    }, 700);
    if (readRemembered()) void connect();
    return () => {
      deadRef.current = true;
      window.removeEventListener(MAPPING_EVENT, onChange);
      window.clearInterval(sweep);
      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const profile = useMemo(() => profileForDevice(activePort), [activePort]);

  const currentMapping = useMemo<MappingProfile>(() => {
    void mappingVersion;
    return readMappingProfile(activePort);
  }, [activePort, mappingVersion]);
  // Keep the state copy in sync for consumers that read `mapping`.
  useEffect(() => {
    setMapping(currentMapping);
  }, [currentMapping]);

  const sendMidi = useCallback((bytes: ArrayLike<number>, preferPort = ''): string | null => {
    const access = accessRef.current;
    if (!access) return null;
    const live: MIDIOutput[] = [];
    access.outputs.forEach((output) => {
      if (output.state !== 'disconnected') live.push(output);
    });
    if (!live.length) return null;
    const want = normalizePort(preferPort);
    let target = preferPort ? live.find((output) => (output.name || '') === preferPort) : undefined;
    if (!target && want) {
      target = live.find((output) => {
        const name = normalizePort(output.name || '');
        return name && (name === want || name.includes(want) || want.includes(name));
      });
    }
    if (!target) target = live.find((output) => /ddj|xdj|cdj|pioneer|alphatheta/i.test(output.name || '')) ?? live[0];
    try {
      target.send(Array.from(bytes, (byte) => Number(byte) & 0xff));
      return target.name || 'MIDI output';
    } catch {
      return null;
    }
  }, []);

  const exportMap = useCallback(() => {
    const session = ensureSession(activePortRef.current);
    return session.exportMap();
  }, [ensureSession]);

  const importMap = useCallback(
    (json: string): ImportResult => {
      const session = ensureSession(activePortRef.current);
      const result = session.importMap(json);
      if (result.ok) bumpMapping();
      return result;
    },
    [bumpMapping, ensureSession],
  );

  const clearBinding = useCallback(
    (action: string, shift = false) => {
      ensureSession(activePortRef.current).clear(action, shift);
      bumpMapping();
    },
    [bumpMapping, ensureSession],
  );

  const clearAllBindings = useCallback(() => {
    ensureSession(activePortRef.current).clearAll();
    bumpMapping();
  }, [bumpMapping, ensureSession]);

  const bindingText = useCallback(
    (action: string, shift = false) => {
      void mappingVersion;
      const port = activePortRef.current;
      const session = ensureSession(port);
      return session.bindingText(action, shift);
    },
    [ensureSession, mappingVersion],
  );

  return {
    supported,
    status,
    error,
    inputs,
    outputs,
    activePort,
    profile,
    mapping: currentMapping,
    mappingVersion,
    hasMapping: currentMapping.bindings.length > 0 || Object.keys(currentMapping.lights).length > 0,
    armed,
    armedShift,
    pulse,
    messageCount,
    lastAction,
    connect,
    setArmed,
    clearBinding,
    clearAllBindings,
    exportMap,
    importMap,
    bindingText,
    sendMidi,
    lightNote: lightSupportNote(profile, outputs.length),
  };
}

export type UseDeskMidi = ReturnType<typeof useDeskMidi>;
