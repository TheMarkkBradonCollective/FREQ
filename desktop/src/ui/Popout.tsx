import React, { useEffect, useState } from 'react';
import { publishCommand, subscribeStudio, type StudioSnapshot } from '../studioBus';
import { writeExtended } from '../license/extended';
import { BroadcastScreen } from './BroadcastScreen';
import { Dock } from './Dock';
import { DigitalScreen } from './DigitalScreen';
import { HostScreen } from './HostScreen';
import { ModerationScreen } from './ModerationScreen';
import { MirrorProduction } from './ProductionScreen';
import { ProducerScreen } from './ProducerScreen';
import { SettingsScreen } from './SettingsScreen';
import { readAppRole } from '../appRole';
import { StationScreen } from './StationScreen';
import { MirrorVideo } from './VideoScreen';

const TITLE: Record<StudioSnapshot['screen'], string> = {
  station: 'Station',
  host: 'Host',
  dj: 'DJ',
  production: 'Sound',
  video: 'Video',
  moderation: 'Moderation',
  broadcast: 'Broadcast',
  digital: 'Digital',
  producer: 'Producer',
  settings: 'Settings',
};

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ</b>
            <small>{title}</small>
          </div>
        </div>
        <div className="spacer" />
        <span className="dim">Popped out. This window follows the tab on the main window.</span>
      </header>
      <main className="workspace">{children}</main>
    </div>
  );
}

function DjPopout({ snap }: { snap: StudioSnapshot }) {
  return (
    <Frame title="DJ">
      <div className="prod host-layout">
        <div className="prod-main">
          <Dock title="Decks">
            <p className="hint">The DJ tab is on this screen. The decks keep playing on the main window.</p>
            <div className="now-grid">
              {snap.channels.map((channel) => (
                <div key={channel.id} className={`now-card ${channel.playing ? 'now-on' : ''}`}>
                  <div className="now-top"><b>DECK {channel.id}</b><span>{channel.playing ? 'PLAYING' : 'STOPPED'}</span></div>
                  <strong>{channel.title}</strong>
                  <div className="now-meta">
                    <span className="mono">{channel.bpm}</span>
                    <span>{channel.key}</span>
                    <span className="mono">{channel.elapsed}</span>
                  </div>
                </div>
              ))}
            </div>
          </Dock>
        </div>
      </div>
    </Frame>
  );
}

function CurrentTab({ snap }: { snap: StudioSnapshot }) {
  if (snap.screen === 'video') return <MirrorVideo />;
  if (snap.screen === 'production') return <MirrorProduction />;
  if (snap.screen === 'dj') return <DjPopout snap={snap} />;
  if (snap.screen === 'host') {
    return (
      <Frame title="Host">
        <HostScreen
          channels={snap.channels}
          playlist={snap.playlist}
          addTitle={(title) => publishCommand({ type: 'addTitle', title })}
          moveTrack={(index, direction) => publishCommand({ type: 'moveTrack', index, direction })}
          removeTrack={(id) => publishCommand({ type: 'removeTrack', id })}
          separateDj={snap.separateDj}
          extended={snap.extended}
        />
      </Frame>
    );
  }
  if (snap.screen === 'producer') {
    return (
      <Frame title="Producer">
        <ProducerScreen extended={snap.extended} />
      </Frame>
    );
  }
  if (snap.screen === 'moderation') {
    return (
      <Frame title="Moderation">
        <ModerationScreen />
      </Frame>
    );
  }
  if (snap.screen === 'digital') {
    return (
      <Frame title="Digital">
        <DigitalScreen />
      </Frame>
    );
  }
  if (snap.screen === 'broadcast') {
    return (
      <Frame title="Broadcast">
        <BroadcastScreen
          onHost
          live={snap.live}
          status={snap.status}
          error={snap.error}
          wifiUrls={snap.wifiUrls}
          devices={snap.devices}
          controllers={snap.controllers}
          audioDevice={snap.audioDevice}
          setAudioDevice={(value) => publishCommand({ type: 'setAudioDevice', value })}
          source={snap.source}
          setSource={(value) => publishCommand({ type: 'setSource', value })}
        />
      </Frame>
    );
  }
  if (snap.screen === 'station') {
    return (
      <Frame title="Station">
        <StationScreen
          role={readAppRole()}
          extended={snap.extended}
          setExtended={(on) => writeExtended(on)}
          playlistTitles={snap.playlist.map((item) => item.title)}
          sceneNames={snap.videoScenes.map((scene) => scene.name)}
          live={snap.live}
          stopping={false}
          onGoOnAir={() => publishCommand({ type: 'goLive' })}
          onGoOffAir={() => publishCommand({ type: 'goLive' })}
        />
      </Frame>
    );
  }
  return (
    <Frame title="Settings">
      <SettingsScreen role="host" extended={snap.extended} setExtended={(on) => writeExtended(on)} />
    </Frame>
  );
}

/** Second window. It shows whichever tab is open on the main window. */
export function Popout() {
  const [snap, setSnap] = useState<StudioSnapshot | null>(null);
  const [seen, setSeen] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => subscribeStudio((message) => {
    if (message.kind !== 'snapshot') return;
    setSnap(message.snapshot);
    setSeen(Date.now());
  }), []);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!snap) return;
    document.title = `FREQ — ${TITLE[snap.screen]}`;
  }, [snap]);

  if (!snap || now - seen > 2500) {
    return (
      <div className="shell">
        <header className="topbar"><b>FREQ</b></header>
        <main className="workspace"><div className="notice">Waiting for the main window.</div></main>
      </div>
    );
  }

  return <CurrentTab snap={snap} />;
}
