import { useEffect, useRef, useState } from 'react';
import type { BoardBinding } from './board';

/** Learn a digital sound board the same way the DJ desk learns a DDJ or CDJ. Bindings stay on the show. */
export function useBoardMidi(
  bindings: BoardBinding[],
  onBindings: (next: BoardBinding[]) => void,
  onControl: (target: string, value: number, edge: 'cc' | 'note-on' | 'note-off') => void,
) {
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const onBindingsRef = useRef(onBindings);
  onBindingsRef.current = onBindings;
  const onControlRef = useRef(onControl);
  onControlRef.current = onControl;
  const armedRef = useRef<string | null>(null);
  const [armed, setArmedState] = useState<string | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [error, setError] = useState('');

  const setArmed = (target: string | null) => {
    armedRef.current = target;
    setArmedState(target);
  };

  useEffect(() => {
    if (!navigator.requestMIDIAccess) {
      setError('This build has no MIDI access.');
      return;
    }
    let dead = false;
    let access: MIDIAccess | null = null;
    const handle = (port: string) => (event: MIDIMessageEvent) => {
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
      const armedTarget = armedRef.current;
      if (armedTarget && (isCc || isNoteOn)) {
        const next = bindingsRef.current.filter((item) => item.target !== armedTarget);
        next.push({ port, type: isCc ? 'cc' : 'note', channel, number, target: armedTarget });
        onBindingsRef.current(next);
        setArmed(null);
        return;
      }
      const found = bindingsRef.current.find((item) => item.port === port && item.channel === channel && item.number === number && item.type === (isCc ? 'cc' : 'note'));
      if (!found) return;
      if (isCc) onControlRef.current(found.target, value / 127, 'cc');
      else if (isNoteOn) onControlRef.current(found.target, 1, 'note-on');
      else onControlRef.current(found.target, 0, 'note-off');
    };
    const attach = () => {
      if (!access) return;
      const names: string[] = [];
      access.inputs.forEach((input) => {
        const name = input.name || 'MIDI input';
        input.onmidimessage = handle(name);
        names.push(name);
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
  }, []);

  return { inputs, armed, error, setArmed };
}
