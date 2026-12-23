import React, { useEffect, useState } from 'react';
import { BroadcastScreen } from './BroadcastScreen';
import { DigitalScreen } from './DigitalScreen';
import { ModerationScreen } from './ModerationScreen';
import { ProducerScreen } from './ProducerScreen';
import { ProductionScreen } from './ProductionScreen';
import { SettingsScreen } from './SettingsScreen';
import { PageTabs } from './Dock';

export function SoundPage({
  showMix,
  showStream,
  mix,
  stream,
}: {
  showMix: boolean;
  showStream: boolean;
  mix: React.ComponentProps<typeof ProductionScreen>;
  stream: React.ComponentProps<typeof BroadcastScreen>;
}) {
  const tabs = [
    ...(showMix ? [{ id: 'mix', label: 'Mix' }] : []),
    ...(showStream ? [{ id: 'stream', label: 'Stream' }] : []),
  ];
  const [tab, setTab] = useState(showMix ? 'mix' : 'stream');
  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab(tabs[0]?.id ?? 'mix');
  }, [showMix, showStream, tab]);
  return (
    <div className="merged-page">
      {tabs.length > 1 && <PageTabs tabs={tabs} active={tab} onChange={setTab} />}
      <div className="merged-body">
        {tab === 'mix' && showMix ? <ProductionScreen {...mix} /> : null}
        {tab === 'stream' && showStream ? <BroadcastScreen {...stream} /> : null}
      </div>
    </div>
  );
}

export function AudiencePage({ showModeration, showDigital }: { showModeration: boolean; showDigital: boolean }) {
  const tabs = [
    ...(showModeration ? [{ id: 'moderation', label: 'Chat & viewers' }] : []),
    ...(showDigital ? [{ id: 'digital', label: 'Highlights & posts' }] : []),
  ];
  const [tab, setTab] = useState(showModeration ? 'moderation' : 'digital');
  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab(tabs[0]?.id ?? 'moderation');
  }, [showModeration, showDigital, tab]);
  return (
    <div className="merged-page">
      {tabs.length > 1 && <PageTabs tabs={tabs} active={tab} onChange={setTab} />}
      <div className="merged-body">
        {tab === 'moderation' && showModeration ? <ModerationScreen /> : null}
        {tab === 'digital' && showDigital ? <DigitalScreen /> : null}
      </div>
    </div>
  );
}

export function StationPage({
  showCrew,
  tab,
  setTab,
  crew,
  settings,
}: {
  showCrew: boolean;
  tab: 'crew' | 'settings';
  setTab: (tab: 'crew' | 'settings') => void;
  crew: React.ComponentProps<typeof ProducerScreen>;
  settings: React.ComponentProps<typeof SettingsScreen>;
}) {
  const tabs = showCrew
    ? [
        { id: 'crew', label: 'Crew & rundown' },
        { id: 'settings', label: 'Settings' },
      ]
    : [{ id: 'settings', label: 'Settings' }];
  const current = showCrew ? tab : 'settings';
  return (
    <div className="merged-page">
      {tabs.length > 1 && <PageTabs tabs={tabs} active={current} onChange={(id) => setTab(id as 'crew' | 'settings')} />}
      <div className="merged-body">
        {current === 'crew' && showCrew ? <div className="merged-scroll"><ProducerScreen {...crew} /></div> : null}
        {current === 'settings' ? <div className="merged-scroll"><SettingsScreen {...settings} /></div> : null}
      </div>
    </div>
  );
}
