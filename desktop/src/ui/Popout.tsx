import React, { useEffect, useState } from 'react';
import { publishCommand, subscribeStudio, type StudioSnapshot } from '../studioBus';
import { writeExtended } from '../license/extended';
import { BroadcastScreen } from './BroadcastScreen';
import { DigitalScreen } from './DigitalScreen';
import { HostScreen } from './HostScreen';
import { ModerationScreen } from './ModerationScreen';
import { MirrorProduction } from './ProductionScreen';
import { ProducerScreen } from './ProducerScreen';
import { SettingsScreen } from './SettingsScreen';
import { readAppRole } from '../appRole';
import { StationScreen } from './StationScreen';
const PopoutDjTab = React.lazy(() => import('./PopoutDjTab').then((module) => ({ default: module.PopoutDjTab })));
const DjFallback = <div className="desk-popout-placeholder">Loading DJ desk…</div>;

const TITLE: Record<StudioSnapshot['screen'], string> = {
  station: 'Station',
  host: 'Host',
  dj: 'DJ',
  production: 'Sound',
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
            <b>FREQ STUDIO</b>
            <small>{title} · popped out</small>
          </div>
        </div>
        <div className="spacer" />
        <span className="dim">Follows the open tab on the main window.</span>
      </header>
      <main className="workspace">{children}</main>
    </div>
  );
}

function CurrentTab({ snap }: { snap: StudioSnapshot }) {
  if (snap.screen === 'production') return <MirrorProduction />;
  if (snap.screen === 'dj') return <React.Suspense fallback={DjFallback}><PopoutDjTab /></React.Suspense>;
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
      <SettingsScreen role={readAppRole()} extended={snap.extended} setExtended={(on) => writeExtended(on)} />
    </Frame>
  );
}

type Props = {
  initialScreen?: StudioSnapshot['screen'] | null;
};

/** Second window: the full tab that is open on the main window. */
export function Popout(props: Props) {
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

  const screen = snap?.screen ?? props.initialScreen ?? 'station';

  useEffect(() => {
    document.title = `FREQ — ${TITLE[screen]}`;
  }, [screen]);

  if (props.initialScreen === 'dj' && !snap) {
    return <React.Suspense fallback={DjFallback}><PopoutDjTab /></React.Suspense>;
  }

  if (!snap || now - seen > 2500) {
    return (
      <div className="shell">
        <header className="topbar"><b>FREQ STUDIO</b></header>
        <main className="workspace"><div className="desk-popout-placeholder">Waiting for the main window. Keep FREQ Studio open.</div></main>
      </div>
    );
  }

  return <CurrentTab snap={{ ...snap, screen: snap.screen ?? props.initialScreen ?? 'station' }} />;
}
