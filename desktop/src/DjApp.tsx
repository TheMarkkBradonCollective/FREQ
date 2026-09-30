import React, { useEffect, useMemo, useRef, useState } from 'react';
import { attachMixToHost, readHostBase } from './deskLink';
import { useEngineMics } from './mics';
import { StudioEngine } from './studioEngine';
import { useDesk } from './ui/Desk';
import { DjWorkspace } from './ui/DjScreen';
import { Meter } from './ui/Meter';
import { SettingsScreen } from './ui/SettingsScreen';

export default function DjApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  useEngineMics(engine, 'dj');
  const desk = useDesk(engine);
  const [controllers, setControllers] = useState<string[]>([]);
  const [screen, setScreen] = useState<'dj' | 'settings'>('dj');
  const linkStop = useRef<(() => void) | null>(null);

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
        <div className="screens" role="tablist">
          <button type="button" className={`screen-tab ${screen === 'dj' ? 'screen-on' : ''}`} onClick={() => setScreen('dj')}>DJ</button>
          <button type="button" className={`screen-tab ${screen === 'settings' ? 'screen-on' : ''}`} onClick={() => setScreen('settings')}>Settings</button>
        </div>
        <div className="spacer" />
        <div className="hint">Link to FREQ Host in Settings. No capture card on this PC.</div>
        <div className="master-h">
          <span>MASTER</span>
          <Meter horizontal read={() => engine.level('MASTER')} />
        </div>
      </header>

      <main className="workspace">
        {screen === 'dj' && <DjWorkspace engine={engine} desk={desk} showMaster />}
        {screen === 'settings' && (
          <SettingsScreen
            role="dj"
            extended={false}
            setExtended={() => undefined}
            teamDj={false}
            teamVideo={false}
            teamProduction={false}
            setTeamDj={() => undefined}
            setTeamVideo={() => undefined}
            setTeamProduction={() => undefined}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id) linkStop.current = attachMixToHost(engine, id, readHostBase());
            }}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${controllers.length ? 'sb-live' : ''}`} />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks. A controller is optional.`}</span>
        <div className="spacer" />
        <span>Master mix is sent to the host when Settings is linked</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
