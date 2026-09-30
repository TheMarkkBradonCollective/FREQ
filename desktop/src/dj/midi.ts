import { useEffect, useRef, useState } from 'react';

export type MidiEdge = 'note-on' | 'note-off' | 'cc';

type Binding = { type: 'note' | 'cc'; channel: number; number: number; action: string };

const STORAGE = 'freq.midiMap';

function loadBindings(): Binding[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE) || '[]') as Binding[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Web MIDI learn. Bindings stay on this computer. Note-off is delivered for the same action. */
export function useMidi(onAction: (action: string, value: number, edge: MidiEdge) => void) {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const bindingsRef = useRef<Binding[]>(loadBindings());
  const armedRef = useRef<string | null>(null);
  const [bindings, setBindings] = useState<Binding[]>(bindingsRef.current);
  const [armed, setArmedState] = useState<string | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [error, setError] = useState('');

  const persist = (next: Binding[]) => {
    bindingsRef.current = next;
    setBindings(next);
    localStorage.setItem(STORAGE, JSON.stringify(next));
  };

  const setArmed = (action: string | null) => {
    armedRef.current = action;
    setArmedState(action);
  };

  useEffect(() => {
    if (!navigator.requestMIDIAccess) {
      setError('This browser build has no MIDI access.');
      return;
    }
    let dead = false;
    let access: MIDIAccess | null = null;
    const handle = (event: MIDIMessageEvent) => {
      const data = event.data;
      if (!data || data.length < 2) return;
      const status = data[0];
      const number = data[1];
      const value = data.length > 2 ? data[2] : 0;
      const channel = status & 0x0f;
      const cmd = status & 0xf0;
      const isCc = cmd === 0xb0;
      const isNoteOn = cmd === 0x90 && value > 0;
      const isNoteOff = cmd === 0x80 || (cmd === 0x90 && value === 0);
      if (!isCc && !isNoteOn && !isNoteOff) return;
      const armedAction = armedRef.current;
      if (armedAction && (isCc || isNoteOn)) {
        const next = bindingsRef.current.filter((item) => item.action !== armedAction);
        next.push({ type: isCc ? 'cc' : 'note', channel, number, action: armedAction });
        persist(next);
        setArmed(null);
        return;
      }
      const found = bindingsRef.current.find((item) => item.channel === channel && item.number === number && item.type === (isCc ? 'cc' : 'note'));
      if (!found) return;
      if (isCc) onActionRef.current(found.action, value / 127, 'cc');
      else if (isNoteOn) onActionRef.current(found.action, value / 127, 'note-on');
      else onActionRef.current(found.action, 0, 'note-off');
    };
    const attach = () => {
      if (!access) return;
      const names: string[] = [];
      access.inputs.forEach((input) => {
        input.onmidimessage = handle;
        names.push(input.name || 'MIDI input');
      });
      if (!dead) setInputs(names);
    };
    navigator.requestMIDIAccess().then((midi) => {
      if (dead) return;
      access = midi;
      midi.onstatechange = attach;
      attach();
      setError('');
    }).catch(() => {
      if (!dead) setError('MIDI permission was blocked.');
    });
    return () => {
      dead = true;
      access?.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
    };
    // persist/setArmed are stable enough for the session; the listener reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    inputs,
    bindings,
    armed,
    error,
    setArmed,
    clear(action: string) {
      persist(bindingsRef.current.filter((item) => item.action !== action));
    },
    clearAll() {
      persist([]);
    },
    label(action: string) {
      const found = bindings.find((item) => item.action === action);
      if (!found) return '';
      return found.type === 'cc' ? `CC ${found.number}` : `Note ${found.number}`;
    },
  };
}
