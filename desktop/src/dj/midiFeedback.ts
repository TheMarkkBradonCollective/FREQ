import { useEffect, useRef, useState } from 'react';
import type { Desk } from '../ui/Desk';
import type { StudioEngine } from '../studioEngine';
import { midiOutputNames, sendMidi, subscribeMidiOut } from '../gear/access';
import { onMidiIncoming } from './midi';
import { buildFeedbackState } from './feedbackState';
import { FeedbackEngine, feedbackModelFor, messageBytes, profileForModel } from './midiOut';
import { MAPPING_EVENT, readMappingProfile } from '../../../shared/midiMappings.ts';
import { logMidiOut } from './midiOutLog';
import { isTransportPlaying } from '../ui/transportBus';

export type MidiFeedback = ReturnType<typeof useMidiFeedback>;

const ENABLED_KEY = 'freq.midi.feedback';
const TICK_MS = 50;

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

/**
 * Drives the DJ controller lamps and jog displays from the app state.
 * Sends only state changes, paced at 20 Hz, with no echo of inbound controls.
 */
export function useMidiFeedback(desk: Desk, engine: StudioEngine, inputPort: string, active = true) {
  const [enabled, setEnabledState] = useState(readEnabled);
  const [outputs, setOutputs] = useState<string[]>(() => midiOutputNames());
  const [sentPort, setSentPortState] = useState('');
  const sentPortRef = useRef('');
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const portRef = useRef(inputPort);
  portRef.current = inputPort;
  const mirror = useRef(new FeedbackEngine(feedbackModelFor(inputPort), 8, 64));

  useEffect(() => subscribeMidiOut((names) => setOutputs(names)), []);

  useEffect(() => {
    const off = onMidiIncoming((status, data1, data2) => {
      mirror.current.noteIncoming(status, data1, data2, performance.now());
    });
    return off;
  }, []);

  const syncCustom = () => {
    mirror.current.setCustom(readMappingProfile(inputPort).lights);
  };

  useEffect(() => {
    mirror.current.setModel(feedbackModelFor(inputPort));
    syncCustom();
    mirror.current.reset();
  }, [inputPort]);

  useEffect(() => {
    const onChange = () => {
      syncCustom();
      mirror.current.reset();
    };
    window.addEventListener('freq-midi-lights', onChange);
    window.addEventListener(MAPPING_EVENT, onChange);
    return () => {
      window.removeEventListener('freq-midi-lights', onChange);
      window.removeEventListener(MAPPING_EVENT, onChange);
    };
  }, [inputPort]);

  useEffect(() => {
    if (!active) return;
    if (!enabled) {
      mirror.current.reset();
      sentPortRef.current = '';
      setSentPortState('');
      return;
    }
    if (!outputs.length) return;
    let lastPort = '';
    let idleSkip = 0;
    const tick = () => {
      // Keep sending lamps while the window is in the background. The main window
      // turns off Electron background throttling so this timer runs at full rate.
      // Full state walk at 20 Hz while decks play; 5 Hz when everything is at rest
      // (static lamps still update, and FeedbackEngine sends only changed values).
      if (!isTransportPlaying()) {
        idleSkip = (idleSkip + 1) % 4;
        if (idleSkip !== 0) return;
      } else {
        idleSkip = 0;
      }
      const now = performance.now();
      const blinkOn = Math.floor(now / 500) % 2 === 0;
      const state = buildFeedbackState(deskRef.current, engineRef.current);
      const result = mirror.current.update(state, blinkOn, now);
      for (const message of result.messages) {
        const bytes = messageBytes(message);
        const port = sendMidi(bytes, portRef.current);
        if (port) {
          logMidiOut(bytes, port, message.label);
          lastPort = port;
        }
      }
      if (lastPort !== sentPortRef.current) {
        sentPortRef.current = lastPort;
        setSentPortState(lastPort);
      }
    };
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [active, enabled, outputs.length, inputPort]);

  const setEnabled = (next: boolean) => {
    setEnabledState(next);
    try {
      localStorage.setItem(ENABLED_KEY, next ? '1' : '0');
    } catch {
      /* private mode */
    }
  };

  const model = feedbackModelFor(inputPort);
  return {
    enabled,
    setEnabled,
    outputs,
    sentPort,
    model,
    profile: profileForModel(model),
  };
}
