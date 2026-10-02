import React, { useEffect, useMemo, useRef, useState } from 'react';
import { attachMixToHost, readHostBase } from './deskLink';
import { requestConnectPanel } from './gear/access';
import { scanGear } from './gear/scan';
import { useEngineMics } from './mics';
import { StudioEngine } from './studioEngine';
import { useDesk } from './ui/Desk';
import { DjWorkspace } from './ui/DjScreen';
import { Meter } from './ui/Meter';
import { JoinDesk } from './ui/JoinDesk';
import { SettingsScreen } from './ui/SettingsScreen';

export default function DjApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  useEngineMics(engine, 'dj');
  const desk = useDesk(engine);
  const [screen, setScreen] = useState<'station' | 'dj' | 'settings'>('station');
  const linkStop = useRef<(() => void) | null>(null);

  useEffect(() => {
    void window.freqStream?.getDevices().then((snap) => {
      const plugged = snap.detected.filter((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices].some((name) => !/\(dev\)/i.test(name)));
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
          <button type="button" className={`screen-tab ${screen === 'station' ? 'screen-on' : ''}`} onClick={() => setScreen('station')}>Station</button>
          <button type="button" className={`screen-tab ${screen === 'dj' ? 'screen-on' : ''}`} onClick={() => setScreen('dj')}>DJ</button>
          <button type="button" className={`screen-tab ${screen === 'settings' ? 'screen-on' : ''}`} onClick={() => setScreen('settings')}>Settings</button>
        </div>
        <div className="spacer" />
        <div className="hint">Join the station on the Station tab. No capture card on this PC.</div>
        <div className="master-h">
          <span>MASTER</span>
          <Meter horizontal read={() => engine.level('MASTER')} />
        </div>
      </header>

      <main className="workspace">
        {screen === 'station' && (
          <div className="prod host-layout">
            <div className="prod-main">
              <JoinDesk
                role="dj"
                onLink={(id) => {
                  linkStop.current?.();
                  linkStop.current = null;
                  if (id) linkStop.current = attachMixToHost(engine, id, readHostBase());
                }}
              />
            </div>
          </div>
        )}
        {screen === 'dj' && <DjWorkspace engine={engine} desk={desk} showMaster />}
        {screen === 'settings' && (
          <SettingsScreen
            role="dj"
            extended={false}
            setExtended={() => undefined}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id) linkStop.current = attachMixToHost(engine, id, readHostBase());
            }}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${desk.hardwareLabel ? 'sb-live' : ''}`} />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `No controller connected · ${desk.deckCount} decks`}</span>
        <button type="button" className="btn btn-sm" onClick={() => { void scanGear(); setScreen('dj'); requestConnectPanel(); }}>Connect</button>
        <div className="spacer" />
        <span>Master mix is sent to the station after you connect on the Station tab</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
