import React, { useEffect, useMemo, useState } from 'react';
import { StudioEngine } from './studioEngine';
import { useDesk } from './ui/Desk';
import { DjWorkspace } from './ui/DjScreen';
import { Meter } from './ui/Meter';

export default function DjApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  const desk = useDesk(engine);
  const [controllers, setControllers] = useState<string[]>([]);

  useEffect(() => {
    void window.freqStream?.getDevices().then((snap) => {
      const plugged = snap.detected.filter((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices].some((name) => !/\(dev\)/i.test(name)));
      setControllers(plugged.map((item) => item.profile.name));
      desk.noteHardware('devices', plugged.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices]));
    });
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark brand-dj">DJ</span>
          <div>
            <b>FREQ DJ STUDIO</b>
            <small>Laptop mixer</small>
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
        <DjWorkspace engine={engine} desk={desk} showMaster />
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${controllers.length ? 'sb-live' : ''}`} />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks. A controller is optional.`}</span>
        <div className="spacer" />
        <span>Master output goes to your speakers or capture card</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
