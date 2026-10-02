import React, { useEffect, useMemo } from 'react';
import { useEngineMics } from '../mics';
import { publishPopout } from '../studioBus';
import { StudioEngine } from '../studioEngine';
import { useDesk } from './Desk';
import { DjWorkspace } from './DjScreen';

/** Full DJ desk in a second window. Audio and decks run here while this window is open. */
export function PopoutDjTab() {
  const engine = useMemo(() => new StudioEngine(), []);
  useEngineMics(engine, 'dj');
  const desk = useDesk(engine);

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
        <DjWorkspace engine={engine} desk={desk} showMaster />
      </main>
    </div>
  );
}
