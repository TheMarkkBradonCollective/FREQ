import React, { useEffect, useMemo, useState } from 'react';
import { useEngineMics } from '../mics';
import { publishPopout } from '../studioBus';
import { StudioEngine } from '../studioEngine';
import { useMidi } from '../dj/midi';
import { useMidiFeedback } from '../dj/midiFeedback';
import { bindAudioRoutingEngine } from '../audioRoutingStore';
import { readRoutingSettings } from '../audioRouting';
import { useDesk } from './Desk';
import { DjWorkspace } from './DjScreen';

/** Full DJ desk in a second window. Audio and decks run here while this window is open. */
export function PopoutDjTab() {
  const engine = useMemo(() => new StudioEngine(readRoutingSettings()), []);
  useEffect(() => bindAudioRoutingEngine(engine), [engine]);
  useEngineMics(engine, 'dj');
  const desk = useDesk(engine);
  const [midiOpen, setMidiOpen] = useState(false);
  const midi = useMidi((action, value, edge, raw) => desk.midi(action, value, edge, raw), midiOpen);
  const feedback = useMidiFeedback(desk, engine, midi.activePort || midi.inputs[0] || '');

  useEffect(() => {
    publishPopout('dj', true);
    return () => publishPopout('dj', false);
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark brand-dj">DJ</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>DJ · popped out</small>
          </div>
        </div>
        <div className="spacer" />
        <span className="dim">Full DJ tab. The main window pauses its deck while this window is open.</span>
      </header>
      <main className="workspace">
        <DjWorkspace engine={engine} desk={desk} showMaster midi={midi} feedback={feedback} midiOpen={midiOpen} onToggleMidi={() => setMidiOpen((open) => !open)} />
      </main>
    </div>
  );
}
