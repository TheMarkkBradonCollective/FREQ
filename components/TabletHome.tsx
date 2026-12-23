import React, { useMemo } from 'react';
import { ArrowRight, Compass, Heart, Mic, Play, Radio, SearchX } from 'lucide-react';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import StationCard from './StationCard';
import { categoryArt } from '../lib/stationArt';
import { compact, viewers } from '../lib/format';
import { isBundledListener } from '../lib/clientMode';
import { followedStations } from '../lib/follows';
import type { HomeTab } from './HomeFeed';

interface TabletHomeProps {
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
  onHostWifi?: () => void;
  hostPanel?: React.ReactNode;
  liveRow?: React.ReactNode;
}

const CATEGORIES = [
  { name: 'Hip-Hop', match: /hip|rap|beats/i },
  { name: 'R&B', match: /r&b|soul/i },
  { name: 'EDM', match: /house|edm|synth|techno/i },
  { name: 'Talk', match: /talk/i },
  { name: 'Lofi', match: /lofi|chill/i },
  { name: 'Jazz', match: /jazz/i },
  { name: 'Rock', match: /rock/i },
  { name: 'Local Radio', match: /local/i },
];

const bundledShell = isBundledListener();

const TabletGrid: React.FC<{ stations: Station[]; onTuneIn: (station: Station) => void }> = ({ stations, onTuneIn }) => (
  <div className="grid grid-cols-2 gap-4">
    {stations.map((station) => (
      <StationCard key={station.id} station={station} onClick={() => onTuneIn(station)} />
    ))}
  </div>
);

const Empty: React.FC<{ icon: React.ElementType; title: string; body: string; children?: React.ReactNode }> = ({ icon: Icon, title, body, children }) => (
  <div className="freq-glass flex flex-col items-center rounded-3xl px-6 py-12 text-center">
    <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-tw-side ring-1 ring-white/10">
      <Icon className="h-7 w-7 text-freq-neon" />
    </span>
    <h2 className="text-lg font-extrabold text-white">{title}</h2>
    <p className="mt-2 max-w-md text-sm leading-relaxed text-tw-muted">{body}</p>
    <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>
  </div>
);

const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...props }) => (
  <button type="button" className={`inline-flex h-10 items-center justify-center gap-2 rounded-full bg-tw-purple px-5 text-sm font-black text-black transition hover:-translate-y-0.5 hover:bg-tw-purple-hover ${className}`} {...props} />
);
const SecondaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className = '', ...props }) => (
  <button type="button" className={`inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10 ${className}`} {...props} />
);

/** Dedicated tablet layout (768px to 1023px): top tabs, two columns, medium player. */
const TabletHome: React.FC<TabletHomeProps> = ({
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
  onHostWifi,
  hostPanel,
  liveRow,
}) => {
  const live = useMemo(() => stations.filter((s) => s.isLive).sort((a, b) => b.listeners - a.listeners), [stations]);
  const offline = useMemo(() => stations.filter((s) => !s.isLive), [stations]);
  const featured = live[0];
  const listeners = live.reduce((sum, station) => sum + station.listeners, 0);
  const followed = useMemo(() => followedStations(stations), [stations, tab, signedIn]);

  const filtered = useMemo(() => {
    if (!category) return live;
    const match = CATEGORIES.find((c) => c.name === category)?.match;
    return match ? live.filter((s) => match.test(`${s.genre} ${s.name}`)) : live;
  }, [live, category]);

  const pageHeader = (kicker: string, title: string, lede: string, action?: React.ReactNode) => (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.22em] text-freq-neon">{kicker}</p>
        <h1 className="text-[28px] font-black leading-tight tracking-tight text-white">{title}</h1>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-tw-muted">{lede}</p>
      </div>
      {action}
    </div>
  );

  if (tab === 'SEARCH') {
    const q = query.trim().toLowerCase();
    const results = q ? stations.filter((s) => [s.name, s.host, s.genre, s.description].some((field) => field.toLowerCase().includes(q))) : [];
    return (
      <div className="h-full min-h-0 overflow-y-auto tw-scroll">
        <div className="tablet-home mx-auto w-full max-w-[980px] px-5 py-5">
          {q
            ? pageHeader('Search', `Results for “${query.trim()}”`, 'Stations that match your search across FREQ.')
            : pageHeader('Search', 'Search stations', 'Type a station name, host, or genre in the search box at the top.')}
          {!q ? (
            <Empty icon={SearchX} title="Find your next station" body="Try “house”, “lofi”, “talk”, or a host name.">
              <PrimaryButton onClick={onBrowse}>Browse all stations</PrimaryButton>
            </Empty>
          ) : results.length === 0 ? (
            <Empty icon={SearchX} title="No stations found" body="Check the spelling or try a genre like house, lofi, or talk.">
              <SecondaryButton onClick={onBrowse}>Browse all stations</SecondaryButton>
            </Empty>
          ) : (
            <TabletGrid stations={results} onTuneIn={onTuneIn} />
          )}
        </div>
      </div>
    );
  }

  if (tab === 'FOLLOWING') {
    return (
      <div className="h-full min-h-0 overflow-y-auto tw-scroll">
        <div className="tablet-home mx-auto w-full max-w-[980px] px-5 py-5">
          {pageHeader('Your stations', 'Following', 'Stations you follow show up here, live first.')}
          {!signedIn ? (
            <Empty icon={Heart} title="Follow your favorite stations" body="Log in to follow stations and see them here when they go on air. You can keep listening without an account.">
              <PrimaryButton onClick={onSignIn}>Log in</PrimaryButton>
              <SecondaryButton onClick={onSignUp}>Sign up</SecondaryButton>
            </Empty>
          ) : followed.length === 0 ? (
            <Empty icon={Heart} title="You are not following any stations yet" body="Open a station and press Follow. It will show up here.">
              <PrimaryButton onClick={onBrowse}>Browse all stations</PrimaryButton>
            </Empty>
          ) : (
            <>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-tw-muted">
                <i className="freq-live-dot" /> {followed.filter((s) => s.isLive).length} of {followed.length} live now
              </p>
              <TabletGrid stations={followed} onTuneIn={onTuneIn} />
              {followed.every((s) => !s.isLive) && (
                <p className="mt-4 rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-tw-muted">
                  None of your stations are on air right now. Follow more stations or check back soon.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  if (tab === 'BROWSE') {
    return (
      <div className="h-full min-h-0 overflow-y-auto tw-scroll">
        <div className="tablet-home mx-auto w-full max-w-[980px] px-5 py-5">
          {pageHeader('Browse', 'Browse stations', 'Pick a genre, then open a station and listen.')}
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCategory(null)}
              className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold transition ${category === null ? 'bg-freq-neon text-black' : 'border border-white/10 bg-white/5 text-tw-text hover:border-freq-neon'}`}
            >
              All stations <span className="font-mono text-[11px] opacity-70">{live.length}</span>
            </button>
            {CATEGORIES.map((item) => {
              const count = live.filter((station) => item.match.test(`${station.genre} ${station.name}`)).length;
              const active = category === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onCategory(active ? null : item.name)}
                  className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold transition ${active ? 'bg-freq-neon text-black' : 'border border-white/10 bg-white/5 text-tw-text hover:border-freq-neon'}`}
                >
                  {item.name} <span className={`font-mono text-[11px] ${active ? 'text-black/70' : 'text-tw-muted'}`}>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold tracking-tight text-white">
              {category ? CATALOG.onAirIn(category) : CATALOG.allStationsOnAir}
            </h2>
            {category && (
              <button type="button" onClick={() => onCategory(null)} className="text-sm font-bold text-freq-neon hover:underline">
                Clear filter
              </button>
            )}
          </div>
          {filtered.length === 0 ? (
            <Empty icon={Compass} title={category ? CATALOG.nobodyOnAirIn(category) : 'Nobody is on air'} body="Try another genre or check back later.">
              <SecondaryButton onClick={() => onCategory(null)}>Show all stations</SecondaryButton>
            </Empty>
          ) : (
            <TabletGrid stations={filtered} onTuneIn={onTuneIn} />
          )}
          <div className="mt-8">
            <h2 className="mb-4 text-xl font-extrabold tracking-tight text-white">Browse by genre</h2>
            <div className="grid grid-cols-4 gap-3">
              {CATEGORIES.map((item) => {
                const count = live.filter((station) => item.match.test(`${station.genre} ${station.name}`)).length;
                const active = category === item.name;
                return (
                  <button key={item.name} type="button" onClick={() => onCategory(active ? null : item.name)} className="group text-left">
                    <div className={`aspect-[4/3] overflow-hidden rounded-xl ring-2 transition ${active ? 'ring-freq-neon' : 'ring-transparent group-hover:ring-freq-neon/70'}`}>
                      <img src={categoryArt(item.name)} alt="" className="h-full w-full object-cover" draggable={false} />
                    </div>
                    <p className="mt-1.5 truncate text-sm font-bold text-white group-hover:text-freq-neon">{item.name}</p>
                    <p className="text-[11px] text-tw-muted">{count ? `${count} on air` : 'No one on air'}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto tw-scroll">
      <div className="tablet-home mx-auto w-full max-w-[980px] px-5 py-5">
        {(liveRow || hostPanel) && (
          <div className="mb-4 space-y-3">
            {liveRow}
            {hostPanel}
          </div>
        )}
        <section className="freq-glass tablet-hero relative mb-5 grid grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] items-center gap-5 overflow-hidden rounded-3xl p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-freq-electric/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-freq-neon/15 blur-3xl" />
          <div className="relative z-10">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.18em] text-freq-neon">
              <Radio className="h-3.5 w-3.5" /> Radio, live · no video
            </p>
            <h1 className="text-[34px] font-black leading-[0.98] tracking-tighter text-white">
              Own the air.
              <span className="block bg-gradient-to-r from-freq-neon via-freq-electric to-freq-hot bg-clip-text text-transparent">
                One link. Every listener.
              </span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-tw-muted">
              Live radio made simple. Tune in, react, follow your hosts, or go on air from FREQ Studio on Windows.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (featured ? onTuneIn(featured) : onBrowse())}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-tw-purple px-5 text-sm font-black text-black transition hover:-translate-y-0.5 hover:bg-tw-purple-hover"
              >
                <Play className="h-4 w-4 fill-current" /> Listen live
              </button>
              {onHostWifi && (
                <button type="button" onClick={onHostWifi} className="freq-orb inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-black">
                  <Mic className="h-4 w-4" /> Go on air
                </button>
              )}
              {!signedIn && (
                <button type="button" onClick={onSignIn} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10">
                  Log in <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-4 flex items-center gap-5">
              <div>
                <p className="font-mono text-xl font-black text-white">{live.length}</p>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-tw-muted">Stations on air</p>
              </div>
              <div>
                <p className="font-mono text-xl font-black text-white">{compact(listeners)}</p>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-tw-muted">Listening now</p>
              </div>
              <div className="freq-eq !h-6" aria-hidden="true">
                {Array.from({ length: 10 }).map((_, index) => (
                  <span key={index} style={{ animationDelay: `${(index % 6) * 0.1}s` }} />
                ))}
              </div>
            </div>
          </div>

          <div className="relative z-10 rounded-2xl border border-white/10 bg-black/35 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-white">On air now</p>
              <button type="button" onClick={onBrowse} className="text-[11px] font-bold text-freq-neon hover:underline">See all</button>
            </div>
            {live.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 px-3 py-5 text-center text-xs leading-relaxed text-tw-muted">
                No stations on air right now. Be the first to go live.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {live.slice(0, 3).map((station) => (
                  <li key={station.id}>
                    <button type="button" onClick={() => onTuneIn(station)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/5">
                      <img src={station.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-freq-neon/50" draggable={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold text-white">{station.name}</span>
                        <span className="block truncate text-[11px] text-tw-muted">{station.currentTrack || station.genre}</span>
                      </span>
                      <span className="flex flex-col items-end text-[10px] font-bold text-tw-muted">
                        <span className="flex items-center gap-1 text-white"><i className="freq-live-dot" />{viewers(station.listeners)}</span>
                        <span>live</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {featured && (
          <section className="freq-glass mb-5 grid grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] overflow-hidden rounded-3xl">
            <button type="button" onClick={() => onTuneIn(featured)} className="group relative block min-h-[220px] w-full overflow-hidden bg-black text-left">
              <img src={categoryArt(featured.genre || featured.name)} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
              <span className="freq-live-badge absolute left-3 top-3">{BROADCAST.onAir}</span>
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                <i className="freq-live-dot" /> {viewers(featured.listeners)} listening
              </span>
              <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
                <span className="freq-orb grid h-14 w-14 place-items-center rounded-full">
                  <Play className="ml-1 h-7 w-7 fill-current" />
                </span>
              </span>
            </button>
            <div className="flex flex-col justify-center gap-2.5 p-5">
              <div className="flex items-center gap-3">
                <img src={featured.avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover ring-2 ring-freq-neon" />
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold text-white">{featured.name}</p>
                  <p className="truncate text-xs text-tw-muted">@{featured.host}{featured.genre ? ` · ${featured.genre}` : ''}</p>
                </div>
              </div>
              {featured.currentTrack && <p className="text-sm font-semibold text-freq-neon">Now playing: {featured.currentTrack}</p>}
              {featured.description && <p className="line-clamp-2 text-sm leading-relaxed text-tw-text">{featured.description}</p>}
              <PrimaryButton className="mt-1 w-full" onClick={() => onTuneIn(featured)}>Listen now</PrimaryButton>
            </div>
          </section>
        )}

        <section className="mb-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="mb-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">On air now</p>
              <h2 className="text-[21px] font-extrabold tracking-tight text-white">{bundledShell ? CATALOG.onAirOnline : 'Stations on air for you'}</h2>
            </div>
            <button type="button" onClick={onBrowse} className="text-sm font-bold text-freq-neon hover:underline">Browse all stations</button>
          </div>
          {live.length === 0 ? (
            <Empty icon={Radio} title="Nobody is on air yet" body="Stations show up here when a host goes on air. You can go on air from FREQ Studio.">
              {onHostWifi && <PrimaryButton onClick={onHostWifi}><Mic className="h-4 w-4" /> Go on air</PrimaryButton>}
            </Empty>
          ) : (
            <TabletGrid stations={live} onTuneIn={onTuneIn} />
          )}
        </section>

        <section className="mb-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="mb-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Jump in</p>
              <h2 className="text-[21px] font-extrabold tracking-tight text-white">Browse by genre</h2>
            </div>
            <button type="button" onClick={onBrowse} className="text-sm font-bold text-freq-neon hover:underline">Show all</button>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {CATEGORIES.map((item) => {
              const count = live.filter((station) => item.match.test(`${station.genre} ${station.name}`)).length;
              return (
                <button key={item.name} type="button" onClick={() => { onCategory(item.name); onBrowse(); }} className="group rounded-2xl border border-white/10 bg-black/25 p-2 text-left transition hover:border-freq-neon/50">
                  <div className="aspect-[4/3] overflow-hidden rounded-xl">
                    <img src={categoryArt(item.name)} alt="" className="h-full w-full object-cover" draggable={false} />
                  </div>
                  <p className="mt-1.5 truncate text-sm font-bold text-white group-hover:text-freq-neon">{item.name}</p>
                  <p className="text-[11px] text-tw-muted">{count ? `${count} on air` : 'No one on air'}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="freq-glass mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-5 rounded-3xl p-5">
          <div>
            <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Go live in 3 clicks</p>
            <h2 className="text-xl font-extrabold tracking-tight text-white">Your station. On air in seconds.</h2>
            <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-tw-text">
              {['Open FREQ Studio on Windows', 'Sign in once', 'Press Go on air'].map((step, index) => (
                <li key={step} className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-freq-neon/15 font-mono text-[11px] font-bold text-freq-neon">{index + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
          {onHostWifi && (
            <button type="button" onClick={onHostWifi} className="freq-orb inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-black">
              <Mic className="h-4 w-4" /> Go on air
            </button>
          )}
        </section>

        {offline.length > 0 && (
          <section className="mb-6">
            <div className="mb-3">
              <p className="mb-0.5 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-tw-muted">Off air</p>
              <h2 className="text-[21px] font-extrabold tracking-tight text-white">{CATALOG.recentlyOnAir}</h2>
            </div>
            <TabletGrid stations={offline.filter((s) => !bundledShell)} onTuneIn={onTuneIn} />
          </section>
        )}
      </div>
    </div>
  );
};

export default TabletHome;
