import React, { useMemo } from 'react';
import { Compass, Heart, Play, Radio, SearchX } from 'lucide-react';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import StationCard from './StationCard';
import { categoryArt, stationThumb } from '../lib/stationArt';
import { compact, viewers } from '../lib/format';
import { isBundledListener } from '../lib/clientMode';
import LocalWifiJoin from './LocalWifiJoin';
import ListenerLocalConnect from './ListenerLocalConnect';
import ChannelKindBadge from './ChannelKindBadge';
import { channelKindHint, isLocalChannel } from '../lib/channelKind';
import { isLocalNetworkStation } from '../lib/listenerCatalog';

const bundledShell = isBundledListener();

export type HomeTab = 'HOME' | 'BROWSE' | 'FOLLOWING' | 'SEARCH';

interface Category {
  name: string;
  match: RegExp;
}

const CATEGORIES: Category[] = [
  { name: 'Hip-Hop', match: /hip|rap|beats/i },
  { name: 'R&B', match: /r&b|soul/i },
  { name: 'EDM', match: /house|edm|synth|techno/i },
  { name: 'Talk', match: /talk/i },
  { name: 'Lofi', match: /lofi|chill/i },
  { name: 'Jazz', match: /jazz/i },
  { name: 'Rock', match: /rock/i },
  { name: 'Local Radio', match: /local/i },
];

interface HomeFeedProps {
  stations: Station[];
  tab: HomeTab;
  query: string;
  category: string | null;
  signedIn: boolean;
  onCategory: (name: string | null) => void;
  onTuneIn: (station: Station) => void;
  onBrowse: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
  onOpenProfile?: () => void;
  onHostWifi?: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <section className="mb-8">
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-xl font-bold text-tw-text">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

const Grid: React.FC<{ stations: Station[]; onTuneIn: (station: Station) => void }> = ({ stations, onTuneIn }) => (
  <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
    {stations.map((station) => (
      <StationCard key={station.id} station={station} onClick={() => onTuneIn(station)} />
    ))}
  </div>
);

const CategoryGrid: React.FC<{ active: string | null; stations: Station[]; onPick: (name: string | null) => void }> = ({ active, stations, onPick }) => (
  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
    {CATEGORIES.map((category) => {
      const listening = stations
        .filter((station) => station.isLive && category.match.test(`${station.genre} ${station.name}`))
        .reduce((sum, station) => sum + station.listeners, 0);
      return (
        <button key={category.name} type="button" onClick={() => onPick(active === category.name ? null : category.name)} className="group text-left">
          <div className={`aspect-[3/4] overflow-hidden rounded-md bg-tw-card ring-2 transition ${active === category.name ? 'ring-tw-purple' : 'ring-transparent group-hover:ring-tw-purple'}`}>
            <img src={categoryArt(category.name)} alt="" className="h-full w-full object-cover" draggable={false} />
          </div>
          <p className="mt-1.5 truncate text-sm font-semibold text-tw-text group-hover:text-tw-purple-l">{category.name}</p>
          <p className="text-xs text-tw-muted">{listening ? `${compact(listening)} listening` : 'No one on air'}</p>
        </button>
      );
    })}
  </div>
);

const Empty: React.FC<{ icon: React.ElementType; title: string; body: string; children?: React.ReactNode }> = ({ icon: Icon, title, body, children }) => (
  <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
    <span className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-tw-side">
      <Icon className={`h-8 w-8 ${bundledShell ? 'text-freq-neon' : 'text-tw-purple-l'}`} />
    </span>
    <h2 className="text-xl font-bold text-tw-text">{title}</h2>
    <p className="mt-2 text-sm leading-relaxed text-tw-muted">{body}</p>
    <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>
  </div>
);

const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...props }) => (
  <button type="button" className={`h-9 rounded-md bg-tw-purple px-4 text-sm font-semibold text-white hover:bg-tw-purple-hover ${className}`} {...props} />
);
const SecondaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...props }) => (
  <button type="button" className={`h-9 rounded-md bg-tw-border px-4 text-sm font-semibold text-tw-text hover:bg-tw-hover ${className}`} {...props} />
);

const HomeFeed: React.FC<HomeFeedProps> = ({
  stations,
  tab,
  query,
  category,
  signedIn,
  onCategory,
  onTuneIn,
  onBrowse,
  onSignIn,
  onSignUp,
  onOpenProfile,
  onHostWifi,
}) => {
  const live = useMemo(() => stations.filter((s) => s.isLive).sort((a, b) => b.listeners - a.listeners), [stations]);
  const offline = useMemo(() => stations.filter((s) => !s.isLive), [stations]);
  const liveLocal = useMemo(() => live.filter(isLocalNetworkStation), [live]);
  const liveOnline = useMemo(() => live.filter((s) => !isLocalNetworkStation(s)), [live]);
  const featured = liveLocal[0] ?? liveOnline[0];
  const quietCatalog = bundledShell && live.length === 0;

  const filtered = useMemo(() => {
    if (!category) return live;
    const match = CATEGORIES.find((c) => c.name === category)?.match;
    return match ? live.filter((s) => match.test(s.genre)) : live;
  }, [live, category]);

  if (quietCatalog && tab === 'HOME') {
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        {onOpenProfile ? <ListenerLocalConnect onOpenProfile={onOpenProfile} /> : null}
        <Empty
          icon={Radio}
          title="No station on your network yet"
          body="When FREQ Producer Studio is open and you use its station link, the station appears here. Pre-stream is static until the producer goes on air."
        />
      </div>
    );
  }

  if (tab === 'SEARCH') {
    const q = query.trim().toLowerCase();
    const results = stations.filter((s) => [s.name, s.host, s.genre, s.description].some((field) => field.toLowerCase().includes(q)));
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="mb-4 text-2xl font-bold text-tw-text">
          Results for <span className="text-tw-purple-l">“{query.trim()}”</span>
        </h1>
        {results.length === 0 ? (
          <Empty icon={SearchX} title="No stations found" body="Check the spelling or try a genre like house, lofi, or talk." />
        ) : (
          <Grid stations={results} onTuneIn={onTuneIn} />
        )}
      </div>
    );
  }

  if (tab === 'FOLLOWING') {
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="mb-2 text-2xl font-bold text-tw-text">Following</h1>
        {!signedIn ? (
          <Empty icon={Heart} title="Follow your favorite stations" body={CATALOG.followAlertOnAir} >
            <PrimaryButton onClick={onSignIn}>Log in</PrimaryButton>
            <SecondaryButton onClick={onSignUp}>Sign up</SecondaryButton>
          </Empty>
        ) : (
          <>
            <Empty icon={Heart} title="You are not following anyone yet" body={CATALOG.followingWhenOnAir}>
              <PrimaryButton onClick={onBrowse}>Browse channels</PrimaryButton>
            </Empty>
            {live.length > 0 && (
              <Section title={CATALOG.stationsOnAirForYou}>
                <Grid stations={live} onTuneIn={onTuneIn} />
              </Section>
            )}
          </>
        )}
      </div>
    );
  }

  if (tab === 'BROWSE') {
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="mb-4 text-3xl font-bold text-tw-text">Browse</h1>
        <CategoryGrid active={category} stations={stations} onPick={onCategory} />
        <div className="mt-8">
          <Section title={category ? CATALOG.onAirIn(category) : CATALOG.allStationsOnAir}>
            {filtered.length === 0 ? (
              <Empty icon={Compass} title={category ? CATALOG.nobodyOnAirIn(category) : 'Nobody is on air'} body="Try another category or check back later." >
                <SecondaryButton onClick={() => onCategory(null)}>Clear filter</SecondaryButton>
              </Empty>
            ) : (
              <Grid stations={filtered} onTuneIn={onTuneIn} />
            )}
          </Section>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
      {bundledShell && onOpenProfile ? <ListenerLocalConnect onOpenProfile={onOpenProfile} /> : null}
      {!bundledShell && onHostWifi ? (
        <section className="mb-6 rounded-lg border border-[#19d36b]/35 bg-[#19d36b]/10 p-4 sm:p-5">
          <h2 className="text-base font-bold text-tw-text">Host on your WiFi — no account</h2>
          <p className="mt-1 text-sm leading-relaxed text-tw-muted">
            {CATALOG.producerGoOnAirWifi}
          </p>
          <button
            type="button"
            onClick={onHostWifi}
            className="mt-3 h-9 rounded-md bg-freq-neon px-4 text-sm font-bold text-black hover:brightness-110"
          >
            Start local hosting
          </button>
        </section>
      ) : null}
      {!bundledShell && onOpenProfile ? <LocalWifiJoin onOpenProfile={onOpenProfile} /> : null}
      {bundledShell && (
        <p className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-tw-border bg-tw-card px-4 py-3 text-sm text-tw-muted">
          <ChannelKindBadge kind="satellite" />
          <span>{channelKindHint()}</span>
        </p>
      )}
      {bundledShell && isLocalChannel() && (
        <p className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-[#19d36b]/30 bg-[#19d36b]/10 px-4 py-3 text-sm text-tw-text">
          <ChannelKindBadge kind="local" />
          <span>Station link connected. Pre-stream is static until the producer goes on air.</span>
        </p>
      )}
      {!bundledShell && isLocalChannel() && (
        <p className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-[#19d36b]/30 bg-[#19d36b]/10 px-4 py-3 text-sm text-tw-text">
          <ChannelKindBadge kind="local" />
          <span>Press play to hear the host on this WiFi. Local channel — no sign-in; nothing saved to the cloud.</span>
        </p>
      )}
      {!bundledShell && !isLocalChannel() && (
        <p className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-tw-border bg-tw-card px-4 py-3 text-sm text-tw-muted">
          <ChannelKindBadge kind="satellite" />
          <span>{channelKindHint()}</span>
        </p>
      )}
      {featured && (
        <section className="mb-8 grid gap-0 overflow-hidden rounded-lg bg-tw-card lg:grid-cols-[minmax(0,1fr)_340px]">
          <button type="button" onClick={() => onTuneIn(featured)} className="group relative block aspect-video w-full overflow-hidden bg-black text-left">
            <img src={stationThumb(featured.name)} alt="" className="h-full w-full object-cover" draggable={false} />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <span className="absolute left-3 top-3 rounded bg-tw-live px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">{BROADCAST.onAir}</span>
            <span className="absolute bottom-3 left-3 rounded bg-black/75 px-2 py-0.5 text-sm font-medium text-white">{viewers(featured.listeners)}</span>
            <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-tw-purple/90 text-white">
                <Play className="ml-1 h-8 w-8 fill-current" />
              </span>
            </span>
          </button>
          <div className="flex flex-col justify-center gap-3 p-5">
            <div className="flex items-center gap-3">
              <img src={featured.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover ring-2 ring-tw-live" />
              <div className="min-w-0">
                <p className="truncate text-lg font-bold text-tw-text">{featured.name}</p>
                <p className="truncate text-sm text-tw-muted">@{featured.host}</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-tw-text">{featured.description}</p>
            {featured.currentTrack && <p className="text-sm text-tw-purple-l">Now playing: {featured.currentTrack}</p>}
            <div className="flex flex-wrap gap-1.5">
              {featured.genre.split('/').map((tag) => (
                <span key={tag} className="rounded-full bg-tw-border px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{tag.trim()}</span>
              ))}
            </div>
            <PrimaryButton className="mt-1 h-10 w-full" onClick={() => onTuneIn(featured)}>
              Watch now
            </PrimaryButton>
          </div>
        </section>
      )}

      {bundledShell && liveLocal.length > 0 && (
        <Section title="Host on your network">
          <Grid stations={liveLocal} onTuneIn={onTuneIn} />
        </Section>
      )}

      <Section title={bundledShell ? CATALOG.onAirOnline : CATALOG.stationsOnAirForYou}>
        {(bundledShell ? liveOnline : live).length === 0 ? (
          <Empty icon={Radio} title="Nobody is on air" body="Stations appear here when a producer goes on air." />
        ) : (
          <Grid stations={bundledShell ? liveOnline : live} onTuneIn={onTuneIn} />
        )}
      </Section>

      <Section
        title="Categories we think you'll like"
        action={
          <button type="button" onClick={onBrowse} className="text-sm font-semibold text-tw-purple-l hover:underline">
            Show all
          </button>
        }
      >
        <CategoryGrid active={null} stations={stations} onPick={(name) => { onCategory(name); onBrowse(); }} />
      </Section>

      {offline.length > 0 && (
        <Section title={CATALOG.recentlyOnAir}>
          <Grid stations={offline.filter((s) => !bundledShell || !isLocalNetworkStation(s))} onTuneIn={onTuneIn} />
        </Section>
      )}
    </div>
  );
};

export default HomeFeed;
