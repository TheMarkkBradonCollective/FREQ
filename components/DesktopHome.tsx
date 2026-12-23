import React, { useMemo } from 'react';
import { ArrowRight, Compass, Heart, Mic, Play, Radio, SearchX } from 'lucide-react';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import StationCard from './StationCard';
import { categoryArt, stationThumb } from '../lib/stationArt';
import { compact, viewers } from '../lib/format';
import { isBundledListener } from '../lib/clientMode';
import { isLocalNetworkStation } from '../lib/listenerCatalog';
import { followedStations } from '../lib/follows';
import type { HomeTab } from './HomeFeed';

interface DesktopHomeProps {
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

interface DesktopCategory {
  name: string;
  match: RegExp;
}

const CATEGORIES: DesktopCategory[] = [
  { name: 'Hip-Hop', match: /hip|rap|beats/i },
  { name: 'R&B', match: /r&b|soul/i },
  { name: 'EDM', match: /house|edm|synth|techno/i },
  { name: 'Talk', match: /talk/i },
  { name: 'Lofi', match: /lofi|chill/i },
  { name: 'Jazz', match: /jazz/i },
  { name: 'Rock', match: /rock/i },
  { name: 'Local Radio', match: /local/i },
];

const WALL_COLORS = [
  'linear-gradient(135deg,#8fae7b,#adc899)',
  'linear-gradient(135deg,#6e8a5e,#adc899)',
  'linear-gradient(135deg,#adc899,#adc899)',
  'linear-gradient(135deg,#adc899,#adc899)',
  'linear-gradient(135deg,#dbe6d3,#6e8a5e)',
  'linear-gradient(135deg,#adc899,#6e8a5e)',
];

const PLACEHOLDER_NAMES = ['Night Drive', 'Lofi Hour', 'Talk Radio', 'Soul FM', 'Bassline', 'Old School'];
const bundledShell = isBundledListener();

const DesktopGrid: React.FC<{ stations: Station[]; onTuneIn: (station: Station) => void }> = ({ stations, onTuneIn }) => (
  <div className="grid grid-cols-2 gap-5 xl:grid-cols-3 2xl:grid-cols-4">
    {stations.map((station) => (
      <StationCard key={station.id} station={station} onClick={() => onTuneIn(station)} />
    ))}
  </div>
);

const Section: React.FC<{ title: string; eyebrow?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, eyebrow, action, children }) => (
  <section className="mb-8">
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">{eyebrow}</p>}
        <h2 className="text-[22px] font-extrabold tracking-tight text-white">{title}</h2>
      </div>
      {action}
    </div>
    {children}
  </section>
);

const Empty: React.FC<{ icon: React.ElementType; title: string; body: string; children?: React.ReactNode }> = ({ icon: Icon, title, body, children }) => (
  <div className="freq-glass flex flex-col items-center rounded-3xl px-6 py-14 text-center">
    <span className="mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-tw-side ring-1 ring-white/10">
      <Icon className="h-8 w-8 text-freq-neon" />
    </span>
    <h2 className="text-xl font-extrabold text-white">{title}</h2>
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

/** Wide desktop web console. Only mounted at 1024px and up; phones keep the mobile feed. */
const DesktopHome: React.FC<DesktopHomeProps> = ({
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
  const liveLocal = useMemo(() => live.filter(isLocalNetworkStation), [live]);
  const liveOnline = useMemo(() => live.filter((s) => !isLocalNetworkStation(s)), [live]);
  const featured = liveLocal[0] ?? liveOnline[0];
  const listeners = live.reduce((sum, station) => sum + station.listeners, 0);
  const wall = live.length >= 3 ? live.slice(0, 6) : stations.slice(0, 6);
  const followed = useMemo(() => followedStations(stations), [stations, tab, signedIn]);

  const filtered = useMemo(() => {
    if (!category) return live;
    const match = CATEGORIES.find((c) => c.name === category)?.match;
    return match ? live.filter((s) => match.test(`${s.genre} ${s.name}`)) : live;
  }, [live, category]);

  const consoleHeader = (title: string, lede: string, kicker: string) => (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.24em] text-freq-neon">{kicker}</p>
        <h1 className="text-3xl font-black tracking-tighter text-white">{title}</h1>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tw-muted">{lede}</p>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-tw-muted">
          <i className="freq-live-dot" /> {live.length} on air · {compact(listeners)} listening
        </span>
        {!bundledShell && onHostWifi && (
          <PrimaryButton onClick={onHostWifi}>
            <Mic className="h-4 w-4" /> Go on air
          </PrimaryButton>
        )}
      </div>
    </div>
  );

  if (tab === 'SEARCH') {
    const q = query.trim().toLowerCase();
    const results = q ? stations.filter((s) => [s.name, s.host, s.genre, s.description].some((field) => field.toLowerCase().includes(q))) : [];
    return (
      <div className="h-full min-h-0 overflow-y-auto tw-scroll">
        <div className="desktop-home mx-auto w-full max-w-[1500px] px-5 py-5 xl:px-7">
          {q
            ? consoleHeader(`Results for “${query.trim()}”`, 'Stations that match your search across FREQ.', 'Search')
            : consoleHeader('Search stations', 'Type a station name, host, or genre in the search box at the top.', 'Search')}
          {!q ? (
            <Empty icon={SearchX} title="Find your next station" body="Try “house”, “lofi”, “talk”, or a host name.">
              <SecondaryButton onClick={onBrowse}>Browse all stations</SecondaryButton>
            </Empty>
          ) : results.length === 0 ? (
            <Empty icon={SearchX} title="No stations found" body="Check the spelling or try a genre like house, lofi, or talk.">
              <SecondaryButton onClick={onBrowse}>Browse all stations</SecondaryButton>
            </Empty>
          ) : (
            <DesktopGrid stations={results} onTuneIn={onTuneIn} />
          )}
        </div>
      </div>
    );
  }

  if (tab === 'FOLLOWING') {
    return (
      <div className="h-full min-h-0 overflow-y-auto tw-scroll">
        <div className="desktop-home mx-auto w-full max-w-[1500px] px-5 py-5 xl:px-7">
          {consoleHeader('Following', 'Stations you follow show up here, live first.', 'Your stations')}
          {!signedIn ? (
            <Empty icon={Heart} title="Follow your favorite stations" body={CATALOG.followAlertOnAir}>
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
              <DesktopGrid stations={followed} onTuneIn={onTuneIn} />
              {followed.every((s) => !s.isLive) && (
                <p className="mt-4 max-w-xl rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-tw-muted">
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
        <div className="desktop-home mx-auto w-full max-w-[1500px] px-5 py-5 xl:px-7">
          {consoleHeader('Browse stations', 'Pick a genre, then open a station and listen. Every station is live radio.', 'Browse')}
          <div className="grid gap-6 xl:grid-cols-[232px_minmax(0,1fr)]">
            <aside className="h-fit rounded-2xl border border-white/10 bg-black/25 p-3 xl:sticky xl:top-4">
              <p className="px-2 pb-2 pt-1 text-[10.5px] font-extrabold uppercase tracking-[0.18em] text-tw-muted">Genres</p>
              <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-1">
                <button
                  type="button"
                  onClick={() => onCategory(null)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-bold transition ${category === null ? 'bg-freq-neon text-black' : 'text-tw-text hover:bg-white/5'}`}
                >
                  All stations
                  <span className={`font-mono text-[11px] ${category === null ? 'text-black/70' : 'text-tw-muted'}`}>{live.length}</span>
                </button>
                {CATEGORIES.map((item) => {
                  const count = live.filter((station) => item.match.test(`${station.genre} ${station.name}`)).length;
                  const active = category === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => onCategory(active ? null : item.name)}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-bold transition ${active ? 'bg-freq-neon text-black' : 'text-tw-text hover:bg-white/5'}`}
                    >
                      {item.name}
                      <span className={`font-mono text-[11px] ${active ? 'text-black/70' : 'text-tw-muted'}`}>{count}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
            <div className="min-w-0">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-white">
                  {category ? CATALOG.onAirIn(category) : CATALOG.allStationsOnAir}
                </h2>
                {category && (
                  <button type="button" onClick={() => onCategory(null)} className="text-xs font-bold text-freq-neon hover:underline">
                    Clear filter
                  </button>
                )}
              </div>
              {filtered.length === 0 ? (
                <Empty icon={Compass} title={category ? CATALOG.nobodyOnAirIn(category) : 'Nobody is on air'} body="Try another category or check back later.">
                  <SecondaryButton onClick={() => onCategory(null)}>Clear filter</SecondaryButton>
                </Empty>
              ) : (
                <DesktopGrid stations={filtered} onTuneIn={onTuneIn} />
              )}
              <div className="mt-8">
                <Section title="Genres" eyebrow="Jump in">
                  <div className="grid grid-cols-4 gap-3 2xl:grid-cols-8">
                    {CATEGORIES.map((item) => {
                      const count = live.filter((station) => item.match.test(`${station.genre} ${station.name}`)).length;
                      return (
                        <button key={item.name} type="button" onClick={() => onCategory(category === item.name ? null : item.name)} className="group text-left">
                          <div className={`aspect-[4/3] overflow-hidden rounded-xl ring-2 transition ${category === item.name ? 'ring-freq-neon' : 'ring-transparent group-hover:ring-freq-neon/70'}`}>
                            <img src={categoryArt(item.name)} alt="" className="h-full w-full object-cover" draggable={false} />
                          </div>
                          <p className="mt-1.5 truncate text-sm font-bold text-white group-hover:text-freq-neon">{item.name}</p>
                          <p className="text-[11px] text-tw-muted">{count ? `${count} on air` : 'No one on air'}</p>
                        </button>
                      );
                    })}
                  </div>
                </Section>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto tw-scroll">
      <div className="desktop-home mx-auto w-full max-w-[1500px] px-5 py-5 xl:px-7">
        {(liveRow || hostPanel) && (
          <div className="mb-5 space-y-4">
            {liveRow}
            {hostPanel}
          </div>
        )}
        <section className="freq-glass desktop-hero relative mb-7 overflow-hidden rounded-3xl p-6 xl:p-7">
          <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-freq-electric/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 -left-16 h-72 w-72 rounded-full bg-freq-neon/15 blur-3xl" />
          <div className="relative z-10 grid items-center gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(250px,0.85fr)] xl:grid-cols-[minmax(0,1.15fr)_minmax(230px,0.9fr)_minmax(230px,0.78fr)]">
            <div>
              <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
                <Radio className="h-3.5 w-3.5" /> Radio, live · no video
              </p>
              <h1 className="text-4xl font-black leading-[0.95] tracking-tighter text-white lg:text-[42px] xl:text-[52px]">
                Own the air.
                <span className="block bg-gradient-to-r from-freq-neon via-freq-electric to-freq-hot bg-clip-text text-transparent">
                  One link. Every listener.
                </span>
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-tw-muted">
                Live radio made simple. Tune in, react, follow your hosts, or go on air from FREQ Studio on Windows.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => (featured ? onTuneIn(featured) : onBrowse())}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-tw-purple px-6 text-sm font-black text-black shadow-none transition hover:-translate-y-0.5 hover:bg-tw-purple-hover"
                >
                  <Play className="h-4 w-4 fill-current" /> Listen live
                </button>
                {onHostWifi && (
                  <button
                    type="button"
                    onClick={onHostWifi}
                    className="freq-orb inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-black"
                  >
                    <Mic className="h-4 w-4" /> Go on air
                  </button>
                )}
                {!signedIn && (
                  <button type="button" onClick={onSignIn} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10">
                    Log in <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div>
                  <p className="font-mono text-2xl font-black text-white">{live.length}</p>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Stations on air</p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-black text-white">{compact(listeners)}</p>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Listening now</p>
                </div>
                <div className="freq-eq" aria-hidden="true">
                  {Array.from({ length: 16 }).map((_, index) => (
                    <span key={index} style={{ animationDelay: `${(index % 7) * 0.1}s` }} />
                  ))}
                </div>
              </div>
            </div>

            <div className="desk-wall-stage" aria-hidden="true">
              <div className="desk-wall">
                {Array.from({ length: 6 }).map((_, index) => {
                  const station = wall[index];
                  const name = station?.name || PLACEHOLDER_NAMES[index];
                  return (
                    <div key={`${name}-${index}`} className="desk-cover">
                      <div className="desk-cover-art" style={{ background: WALL_COLORS[index % WALL_COLORS.length] }}>
                        {station ? (
                          <img src={stationThumb(station.name)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-85" draggable={false} />
                        ) : (
                          <span>{name.slice(0, 1)}</span>
                        )}
                      </div>
                      <div className="px-1.5 pb-0.5 pt-2">
                        <p className="truncate text-[12.5px] font-bold text-white">{name}</p>
                        <p className="truncate text-[10.5px] text-tw-muted">{station?.isLive ? `${compact(station.listeners)} listening` : station?.genre || 'FREQ station'}</p>
                      </div>
                      <span className="freq-live-badge absolute right-3 top-3 !text-[8px]">LIVE</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 lg:col-span-2 xl:col-span-1">
              <div className="mb-2.5 flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white">On air now</p>
                <button type="button" onClick={onBrowse} className="text-[11px] font-bold text-freq-neon hover:underline">Browse all</button>
              </div>
              {live.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs leading-relaxed text-tw-muted">
                  No stations on air right now. Be the first — press Go on air.
                </div>
              ) : (
                <ul className="grid gap-1.5 lg:grid-cols-2 xl:grid-cols-1">
                  {live.slice(0, 4).map((station) => (
                    <li key={station.id}>
                      <button type="button" onClick={() => onTuneIn(station)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/5">
                        <img src={station.avatarUrl} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-freq-neon/50" draggable={false} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-bold text-white">{station.name}</span>
                          <span className="block truncate text-[11px] text-tw-muted">{station.currentTrack || station.genre}</span>
                        </span>
                        <span className="flex flex-col items-end text-[10.5px] font-bold text-tw-muted">
                          <span className="flex items-center gap-1 text-white"><i className="freq-live-dot" />{viewers(station.listeners)}</span>
                          <span>live</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={onBrowse}
                className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-tw-text transition hover:border-freq-neon hover:bg-freq-neon/10"
              >
                <span className="flex items-center gap-2"><Compass className="h-3.5 w-3.5 text-freq-neon" /> Find a station</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {featured && (
          <section className="freq-glass mb-8 grid gap-0 overflow-hidden rounded-3xl xl:grid-cols-[minmax(0,1fr)_360px]">
            <button type="button" onClick={() => onTuneIn(featured)} className="group relative block h-[230px] w-full overflow-hidden bg-black text-left xl:h-[250px]">
              <img src={stationThumb(featured.name)} alt="" className="h-full w-full object-cover" draggable={false} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <span className="freq-live-badge absolute left-4 top-4">{BROADCAST.onAir}</span>
              <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-sm font-bold text-white backdrop-blur">
                <i className="freq-live-dot" /> {viewers(featured.listeners)} listening
              </span>
              <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
                <span className="freq-orb grid h-16 w-16 place-items-center rounded-full">
                  <Play className="ml-1 h-8 w-8 fill-current" />
                </span>
              </span>
            </button>
            <div className="flex flex-col justify-center gap-3 p-6">
              <div className="flex items-center gap-3">
                <img src={featured.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover ring-2 ring-freq-neon" />
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold text-white">{featured.name}</p>
                  <p className="truncate text-sm text-tw-muted">@{featured.host}</p>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-tw-text">{featured.description}</p>
              {featured.currentTrack && <p className="text-sm font-semibold text-freq-neon">Now playing: {featured.currentTrack}</p>}
              <div className="flex flex-wrap gap-1.5">
                {featured.genre.split('/').map((tag) => (
                  <span key={tag} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{tag.trim()}</span>
                ))}
              </div>
              <PrimaryButton className="mt-1 w-full" onClick={() => onTuneIn(featured)}>Listen now</PrimaryButton>
            </div>
          </section>
        )}

        {bundledShell && liveLocal.length > 0 && (
          <Section title="Host on your network" eyebrow="Local">
            <DesktopGrid stations={liveLocal} onTuneIn={onTuneIn} />
          </Section>
        )}

        <Section
          title={bundledShell ? CATALOG.onAirOnline : 'Stations on air for you'}
          eyebrow="On air now"
          action={
            <button type="button" onClick={onBrowse} className="text-sm font-bold text-freq-neon hover:underline">
              Browse all stations
            </button>
          }
        >
          {(bundledShell ? liveOnline : live).length === 0 ? (
            <Empty icon={Radio} title="Nobody is on air right now" body="Stations show up here when a host goes live. Check back soon, or go on air from FREQ Studio.">
              {onHostWifi && <PrimaryButton onClick={onHostWifi}>Go on air</PrimaryButton>}
            </Empty>
          ) : (
            <DesktopGrid stations={bundledShell ? liveOnline : live} onTuneIn={onTuneIn} />
          )}
        </Section>

        <div className="mb-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <section className="freq-glass rounded-3xl p-5">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Browse by mood</p>
                <h2 className="text-[22px] font-extrabold tracking-tight text-white">Categories we think you'll like</h2>
              </div>
              <button type="button" onClick={onBrowse} className="text-sm font-bold text-freq-neon hover:underline">Show all</button>
            </div>
            <div className="grid grid-cols-4 gap-3 2xl:grid-cols-8">
              {CATEGORIES.map((item) => {
                const count = stations
                  .filter((station) => station.isLive && item.match.test(`${station.genre} ${station.name}`))
                  .reduce((sum, station) => sum + station.listeners, 0);
                return (
                  <button key={item.name} type="button" onClick={() => { onCategory(item.name); onBrowse(); }} className="group text-left">
                    <div className="aspect-[4/3] overflow-hidden rounded-xl ring-2 ring-transparent transition group-hover:ring-freq-neon/70">
                      <img src={categoryArt(item.name)} alt="" className="h-full w-full object-cover" draggable={false} />
                    </div>
                    <p className="mt-1.5 truncate text-[13px] font-bold text-white group-hover:text-freq-neon">{item.name}</p>
                    <p className="text-[11px] text-tw-muted">{count ? `${compact(count)} listening` : 'No one on air'}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="freq-glass flex flex-col justify-between gap-4 rounded-3xl p-5">
            <div>
              <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Go live in 3 clicks</p>
              <h2 className="text-xl font-extrabold tracking-tight text-white">Your station. On air in seconds.</h2>
              <ol className="mt-4 space-y-2.5">
                {[
                  ['1', 'Open FREQ Studio on Windows'],
                  ['2', 'Sign in once'],
                  ['3', 'Press Go on air'],
                ].map(([num, text]) => (
                  <li key={num} className="flex items-center gap-3 text-sm text-tw-text">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-freq-neon/15 font-mono text-xs font-bold text-freq-neon">{num}</span>
                    {text}
                  </li>
                ))}
              </ol>
            </div>
            {onHostWifi && (
              <button
                type="button"
                onClick={onHostWifi}
                className="freq-orb inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-black"
              >
                <Mic className="h-4 w-4" /> Go on air
              </button>
            )}
          </section>
        </div>

        {offline.length > 0 && (
          <Section title={CATALOG.recentlyOnAir} eyebrow="Off air">
            <DesktopGrid stations={offline.filter((s) => !bundledShell || !isLocalNetworkStation(s))} onTuneIn={onTuneIn} />
          </Section>
        )}
      </div>
    </div>
  );
};

export default DesktopHome;
