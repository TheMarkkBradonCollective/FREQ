import React, { lazy, Suspense, useMemo, useRef } from 'react';
import { Compass, Heart, Play, Radio, SearchX } from './FreqIcons';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import StationCard from './StationCard';
import FreqHero from './FreqHero';
import FeedPanels from './FeedPanels';
const DesktopHome = lazy(() => import('./DesktopHome'));
const TabletHome = lazy(() => import('./TabletHome'));
import { useLayout } from '../lib/useLayout';
import { followedStations } from '../lib/follows';
import { categoryArt, stationThumb } from '../lib/stationArt';
import { compact, viewers } from '../lib/format';
import { isBundledListener } from '../lib/clientMode';
import { isLocalNetworkStation } from '../lib/listenerCatalog';
import { dedupeStations } from '../shared/stationList';
import ListenerSkeleton from './ListenerSkeleton';
import ChannelShelf from './ChannelShelf';
import { useFlip } from '../lib/useFlip';
import { matchesSearch } from '../shared/search';
import { prefersReducedMotion } from '../lib/craft';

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
  loading?: boolean;
  onCategory: (name: string | null) => void;
  onTuneIn: (station: Station) => void;
  onBrowse: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
  onOpenProfile?: () => void;
  onOpenCharts?: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <section className="mb-8">
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-xl font-extrabold tracking-tight text-white">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

const Grid: React.FC<{ stations: Station[]; onTuneIn: (station: Station) => void }> = ({ stations, onTuneIn }) => {
  const gridRef = useRef<HTMLDivElement>(null);
  useFlip<HTMLDivElement>(gridRef, stations.map((station) => station.id).join('|'));
  return (
    <div ref={gridRef} className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {stations.map((station, index) => (
        <div
          key={station.id}
          data-flip-id={station.id}
          data-reveal
          style={{ '--reveal-i': Math.min(index, 8) } as React.CSSProperties}
        >
          <StationCard station={station} onClick={() => onTuneIn(station)} />
        </div>
      ))}
    </div>
  );
};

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
  loading = false,
  onCategory,
  onTuneIn,
  onBrowse,
  onSignIn,
  onSignUp,
  onOpenProfile,
  onOpenCharts,
}) => {
  const layout = useLayout();
  const uniqueStations = useMemo(() => dedupeStations<Station>(stations), [stations]);
  const live = useMemo(() => uniqueStations.filter((s) => s.isLive).sort((a, b) => b.listeners - a.listeners), [uniqueStations]);
  const offline = useMemo(() => uniqueStations.filter((s) => !s.isLive), [uniqueStations]);
  const liveLocal = useMemo(() => live.filter(isLocalNetworkStation), [live]);
  const liveOnline = useMemo(() => live.filter((s) => !isLocalNetworkStation(s)), [live]);
  const featured = liveLocal[0] ?? liveOnline[0];
  const followed = useMemo(() => followedStations(stations), [stations, tab, signedIn]);

  const filtered = useMemo(() => {
    if (!category) return live;
    const match = CATEGORIES.find((c) => c.name === category)?.match;
    return match ? live.filter((s) => match.test(`${s.genre} ${s.name}`)) : live;
  }, [live, category]);

  // Listener app: calm skeleton on the first load, never a blank flash.
  if (loading && bundledShell) return <ListenerSkeleton />;

  // Wide screens and tablets use their own layouts. Phones keep the layout below.
  if (layout === 'desktop' || layout === 'tablet') {
    const Shared = layout === 'desktop' ? DesktopHome : TabletHome;
    return (
      <>
        {tab === 'HOME' && (
          <div className={layout === 'desktop' ? 'mx-auto w-full max-w-[1500px] px-5 pt-5 xl:px-7' : 'mx-auto w-full max-w-[980px] px-5 pt-5'}>
            <ChannelShelf stations={stations} onTuneIn={onTuneIn} signedIn={signedIn} onSignIn={onSignIn} />
          </div>
        )}
        {tab === 'HOME' && <FeedPanels stations={stations} onTuneIn={onTuneIn} />}
        <Suspense fallback={<div className="p-6 text-sm text-tw-muted">Loading stations…</div>}>
          <Shared
            stations={stations}
            tab={tab}
            query={query}
            category={category}
            signedIn={signedIn}
            onCategory={onCategory}
            onTuneIn={onTuneIn}
            onBrowse={onBrowse}
            onSignIn={onSignIn}
            onSignUp={onSignUp}
          />
        </Suspense>
      </>
    );
  }

  if (tab === 'SEARCH') {
    const q = query.trim();
    const results = q ? uniqueStations.filter((s) => matchesSearch([s.name, s.host, s.genre, s.description, s.currentTrack], q)) : [];
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="mb-4 text-2xl font-bold text-tw-text">
          {q ? <>Results for <span className="text-tw-purple-l">“{query.trim()}”</span></> : 'Search stations'}
        </h1>
        {!q ? (
          <Empty icon={SearchX} title="Find your next station" body="Type a station name, host, or genre in the search box at the top.">
            <PrimaryButton onClick={onBrowse}>Browse all stations</PrimaryButton>
          </Empty>
        ) : results.length === 0 ? (
          <Empty icon={SearchX} title="No stations found" body="Check the spelling or try another word, like house, lofi, or talk. Small typos are fine.">
            <SecondaryButton onClick={onBrowse}>Browse all stations</SecondaryButton>
          </Empty>
        ) : (
          <Grid stations={results} onTuneIn={onTuneIn} />
        )}
      </div>
    );
  }

  if (tab === 'FOLLOWING') {
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="mb-1 text-2xl font-bold text-tw-text">Following</h1>
        <p className="mb-4 text-sm text-tw-muted">Stations you follow show up here, live first.</p>
        {!signedIn ? (
          <Empty icon={Heart} title="Follow your favorite stations" body={CATALOG.followAlertOnAir} >
            <PrimaryButton onClick={onSignIn}>Log in</PrimaryButton>
            <SecondaryButton onClick={onSignUp}>Sign up</SecondaryButton>
          </Empty>
        ) : followed.length === 0 ? (
          <Empty icon={Heart} title="You are not following any stations yet" body="Open a station and press Follow. It will show up here.">
            <PrimaryButton onClick={onBrowse}>Browse all stations</PrimaryButton>
          </Empty>
        ) : (
          <>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-tw-card px-3 py-1.5 text-xs font-bold text-tw-muted">
              <i className="freq-live-dot" /> {followed.filter((s) => s.isLive).length} of {followed.length} live now
            </p>
            <Grid stations={dedupeStations<Station>(followed)} onTuneIn={onTuneIn} />
            {followed.every((s) => !s.isLive) && (
              <p className="mt-4 rounded-xl border border-tw-border bg-tw-card px-4 py-3 text-sm text-tw-muted">
                None of your stations are on air right now. Follow more stations or check back soon.
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  if (tab === 'BROWSE') {
    const pickCategory = (name: string | null) => {
      onCategory(name);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        window.setTimeout(() => document.getElementById('browse-results')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }), 50);
      }
    };
    return (
      <div className="h-full min-h-0 overflow-y-auto p-4 sm:p-6">
        <h1 className="text-3xl font-bold text-tw-text">Browse stations</h1>
        <p className="mb-4 mt-1 text-sm text-tw-muted">Pick a genre, then open a station and listen.</p>
        <CategoryGrid active={category} stations={stations} onPick={pickCategory} />
        <div id="browse-results" className="mt-8 scroll-mt-4">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-extrabold tracking-tight text-white">
              {category ? CATALOG.onAirIn(category) : CATALOG.allStationsOnAir}
            </h2>
            {category && (
              <button type="button" onClick={() => onCategory(null)} className="text-sm font-semibold text-tw-purple-l hover:underline">
                Clear filter
              </button>
            )}
          </div>
          {filtered.length === 0 ? (
            <Empty icon={Compass} title={category ? CATALOG.nobodyOnAirIn(category) : 'Nobody is on air'} body="Try another genre or check back later." >
              <SecondaryButton onClick={() => onCategory(null)}>{category ? 'Show all stations' : 'Browse all stations'}</SecondaryButton>
            </Empty>
          ) : (
            <Grid stations={filtered} onTuneIn={onTuneIn} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto pb-4 sm:pb-6">
      <div className="p-4 pb-0 sm:px-6 sm:pb-0">
        <ChannelShelf stations={stations} onTuneIn={onTuneIn} signedIn={signedIn} onSignIn={onSignIn} />
      </div>
      <FeedPanels stations={stations} onTuneIn={onTuneIn} />
      <div className="p-4 sm:p-6">
      <FreqHero
        stations={stations}
        signedIn={signedIn}
        onBrowse={onBrowse}
        onTuneIn={onTuneIn}
        onSignIn={onSignIn}
        onSignUp={onSignUp}
      />
      {featured && (
        <section className="freq-glass mb-9 grid gap-0 overflow-hidden rounded-3xl lg:grid-cols-[minmax(0,1fr)_340px]">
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
              <img src={featured.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover ring-2 ring-freq-neon" />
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
            <PrimaryButton className="mt-1 h-11 w-full !rounded-full" onClick={() => onTuneIn(featured)}>
              Listen now
            </PrimaryButton>
          </div>
        </section>
      )}

      {bundledShell && liveLocal.length > 0 && (
        <Section title="Stations on your network">
          <Grid stations={liveLocal} onTuneIn={onTuneIn} />
        </Section>
      )}

      <Section title={bundledShell ? CATALOG.onAirOnline : CATALOG.stationsOnAirForYou}>
        {(bundledShell ? liveOnline : live).length === 0 ? (
          <Empty icon={Radio} title="Nobody is on air right now" body="Stations show up here when a host goes live. Check back soon." />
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
    </div>
  );
};

export default HomeFeed;
