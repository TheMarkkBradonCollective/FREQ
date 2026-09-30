import React, { useEffect, useMemo, useState } from 'react';
import { StudioEngine } from './studioEngine';
import { DeckBoard, LibraryView, useDesk } from './ui/Desk';
import { Dock } from './ui/Dock';
import { Meter } from './ui/Meter';

export default function DjApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  const desk = useDesk(engine);
  const [controllers, setControllers] = useState<string[]>([]);

  useEffect(() => {
    void window.freqStream?.getDevices().then((snap) => {
      setControllers(snap.detected.map((item) => item.profile.name));
    });
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark brand-dj">DJ</span>
          <div>
            <b>FREQ DJ STUDIO</b>
            <small>Four-deck mixer</small>
          </div>
        </div>
        <div className="spacer" />
        <div className="hint">The host captures this master in FREQ Studio</div>
        <div className="master-h">
          <span>MASTER</span>
          <Meter horizontal read={() => engine.level('MASTER')} />
        </div>
      </header>

      <main className="workspace">
        <DeckBoard engine={engine} desk={desk} showMaster />
        <div className="lower lower-single">
          <Dock title="Collection" className="lower-lib">
            <LibraryView desk={desk} />
          </Dock>
        </div>
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${controllers.length ? 'sb-live' : ''}`} />
        <span>Controller: {controllers.length ? controllers.join(', ') : 'none detected. Plug in a DDJ-RB or similar.'}</span>
        <div className="spacer" />
        <span>Master output goes to your speakers or capture card</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
