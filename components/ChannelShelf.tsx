import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Headphones, List, Radio } from 'lucide-react';
import type { Station } from '../types';
import { readFollows } from '../lib/follows';
import { stationThumb } from '../lib/stationArt';
import { useFlip } from '../lib/useFlip';
import { prefetchStationPage } from '../lib/prefetch';
import {
  SHELF_LIST_CAP,
  clampShelfIndex,
  clampShelfPosition,
  filterShelfStations,
  isStationOnAir,
  settleShelfIndex,
  shelfCardState,
  shelfCardTransform,
  shelfGenres,
  shelfHostLabel,
  shelfListenerLabel,
  shelfPerformance,
  shelfRenderWindow,
  snapShelfIndex,
  stepShelfIndex,
  visibleShelfIndices,
  type ShelfFilterId,
  type ShelfStation,
} from '../shared/channelShelf';

interface ChannelShelfProps {
  stations: Station[];
  onTuneIn: (station: Station) => void;
  signedIn: boolean;
  onSignIn?: () => void;
}

const FILTER_BUTTONS: Array<{ id: ShelfFilterId; label: string }> = [
  { id: 'live', label: 'Live now' },
  { id: 'genres', label: 'Genres' },
  { id: 'trending', label: 'Trending' },
  { id: 'recommended', label: 'Recommended' },
  { id: 'following', label: 'Following' },
];

function artFor(station: ShelfStation): string {
  return station.artworkUrl || station.avatarUrl || stationThumb(station.name);
}

function initialCardWidth(): number {
  if (typeof window === 'undefined') return 250;
  if (window.innerWidth < 768) return 212;
  if (window.innerWidth < 1024) return 232;
  return 250;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function detectSlowDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const cores = Number(nav.hardwareConcurrency) || 8;
  const memory = Number(nav.deviceMemory) || 8;
  const saveData = Boolean(nav.connection?.saveData);
  const smallScreen = typeof window !== 'undefined' && window.innerWidth < 768;
  return saveData || memory <= 2 || cores <= 2 || (smallScreen && (cores <= 4 || memory <= 4));
}

const ShelfFlatList: React.FC<{
  stations: ShelfStation[];
  onTuneIn: (station: Station) => void;
  label: string;
}> = ({ stations, onTuneIn, label }) => {
  const listRef = useRef<HTMLUListElement>(null);
  useFlip<HTMLUListElement>(listRef, stations.map((station) => station.id).join('|'));
  return (
    <ul ref={listRef} className="freq-shelf-flat" aria-label={label}>
      {stations.map((station, index) => {
        const state = shelfCardState(station);
        const live = state.live;
        return (
          <li
            key={station.id}
            data-flip-id={station.id}
            data-reveal
            style={{ '--reveal-i': Math.min(index, 8) } as React.CSSProperties}
          >
            <button
              type="button"
              className={`freq-shelf-flat-row ${live ? 'is-live' : 'is-offline'}`}
              aria-label={station.name}
              onClick={() => onTuneIn(station as Station)}
              onPointerEnter={() => prefetchStationPage(station.id)}
              onFocus={() => prefetchStationPage(station.id)}
            >
              <img
                src={artFor(station)}
                alt=""
                loading="lazy"
                decoding="async"
                className="freq-shelf-flat-art"
                draggable={false}
              />
              <span className="min-w-0 flex-1">
                <span className="freq-shelf-flat-name">{station.name}</span>
                <span className="freq-shelf-flat-sub">
                  {shelfHostLabel(station)}
                  {station.genre ? ` · ${station.genre}` : ''}
                </span>
              </span>
              <span className={`freq-shelf-state ${live ? 'is-live' : 'is-offline'}`}>
                {live ? <i className="freq-live-dot freq-shelf-live-dot" /> : null}
                {state.label}
              </span>
              <span className="freq-shelf-flat-listeners">
                {live ? (
                  <>
                    <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                    {shelfListenerLabel(station)}
                  </>
                ) : (
                  'Quiet'
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * FREQ 3D channel shelf. A Cover-Flow style row of real channels: the centre
 * card is big and straight, neighbours angle back, and drag, wheel, swipe or
 * arrow keys settle with a soft spring. It never starts or touches audio.
 */
const ChannelShelf: React.FC<ChannelShelfProps> = ({ stations, onTuneIn, signedIn, onSignIn }) => {
  const [filter, setFilter] = useState<ShelfFilterId>('live');
  const [genre, setGenre] = useState<string | null>(null);
  const [listView, setListView] = useState(false);
  const [position, setPosition] = useState(0);
  const [cardWidth, setCardWidth] = useState(initialCardWidth);
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const [slowDevice, setSlowDevice] = useState(detectSlowDevice);
  const [followTick, setFollowTick] = useState(0);
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const positionRef = useRef(0);
  const targetRef = useRef(0);
  const velocityRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef(0);
  const countRef = useRef(0);
  const cardWidthRef = useRef(cardWidth);

  const performance = useMemo(() => shelfPerformance({ reducedMotion, slowDevice }), [reducedMotion, slowDevice]);
  const effectiveFlat = listView || performance.mode === 'flat';

  useEffect(() => {
    const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const update = () => setReducedMotion(Boolean(mq?.matches));
    update();
    mq?.addEventListener?.('change', update);
    return () => mq?.removeEventListener?.('change', update);
  }, []);

  // If the first frames are slow on a weak phone, quietly switch to lite mode.
  useEffect(() => {
    if (reducedMotion || slowDevice) return;
    let alive = true;
    let raf = 0;
    let frames = 0;
    let started = 0;
    const sample = (time: number) => {
      if (!alive) return;
      if (!started) started = time;
      frames += 1;
      if (frames >= 24) {
        const average = (time - started) / frames;
        if (average > 28) setSlowDevice(true);
        return;
      }
      raf = window.requestAnimationFrame(sample);
    };
    raf = window.requestAnimationFrame(sample);
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
    };
  }, [reducedMotion, slowDevice]);

  useEffect(() => {
    const updateWidth = () => setCardWidth(initialCardWidth());
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    const bumpFollows = () => setFollowTick((value) => value + 1);
    window.addEventListener('focus', bumpFollows);
    window.addEventListener('storage', bumpFollows);
    return () => {
      window.removeEventListener('focus', bumpFollows);
      window.removeEventListener('storage', bumpFollows);
    };
  }, []);

  const followedIds = useMemo(() => readFollows(), [stations, signedIn, followTick]);
  const genres = useMemo(() => shelfGenres(stations), [stations]);
  const filtered = useMemo(
    () => filterShelfStations(stations, filter, {
      genre: filter === 'genres' ? genre : null,
      followedIds,
      signedIn,
    }),
    [stations, filter, genre, followedIds, signedIn],
  );
  const listStations = useMemo(() => filtered.slice(0, SHELF_LIST_CAP), [filtered]);
  const quietStations = useMemo(() => {
    if (filter !== 'live' || filtered.length > 0) return [];
    return filterShelfStations(stations, 'recommended', {}).slice(0, SHELF_LIST_CAP);
  }, [filter, filtered.length, stations]);

  countRef.current = filtered.length;
  cardWidthRef.current = cardWidth;

  const cancelAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const resetParallax = useCallback(() => {
    const node = stageRef.current;
    if (!node) return;
    node.style.setProperty('--shelf-px', '0');
    node.style.setProperty('--shelf-py', '0');
  }, []);

  const resetDragFx = useCallback(() => {
    const node = stageRef.current;
    if (node) {
      node.style.setProperty('--shelf-vel', '0');
      node.style.setProperty('--shelf-rubber', '0px');
    }
    setDragging(false);
  }, []);

  const animateTo = useCallback(
    (target: number, count: number, initialVelocity = 0, onDone?: () => void) => {
      cancelAnimation();
      if (!Number.isFinite(count) || count <= 0) {
        positionRef.current = 0;
        targetRef.current = 0;
        velocityRef.current = 0;
        setPosition(0);
        onDone?.();
        return;
      }
      const clampedTarget = clampShelfIndex(target, count);
      targetRef.current = clampedTarget;
      if (reducedMotion || performance.mode === 'flat' || Math.abs(positionRef.current - clampedTarget) < 0.002) {
        positionRef.current = clampedTarget;
        velocityRef.current = 0;
        setPosition(clampedTarget);
        onDone?.();
        return;
      }
      let vel = initialVelocity;
      let last = performanceNow();
      const step = (now: number) => {
        const dt = Math.max(8, Math.min(34, now - last));
        last = now;
        const frame = dt / 16.667;
        const diff = clampedTarget - positionRef.current;
        vel += diff * 0.17 * frame;
        vel *= Math.pow(0.76, frame);
        const next = positionRef.current + vel * frame;
        if (Math.abs(diff) < 0.002 && Math.abs(vel) < 0.002) {
          positionRef.current = clampedTarget;
          velocityRef.current = 0;
          setPosition(clampedTarget);
          rafRef.current = null;
          onDone?.();
          return;
        }
        positionRef.current = next;
        velocityRef.current = vel;
        setPosition(next);
        rafRef.current = window.requestAnimationFrame(step);
      };
      rafRef.current = window.requestAnimationFrame(step);
    },
    [cancelAnimation, performance.mode, reducedMotion],
  );

  const focusStationCard = useCallback((stationId: string) => {
    const node = cardRefs.current.get(stationId);
    if (node) node.focus({ preventScroll: true });
  }, []);

  const goToIndex = useCallback(
    (index: number, focus = true) => {
      const count = filtered.length;
      if (count <= 0) return;
      const target = clampShelfIndex(index, count);
      const station = filtered[target];
      animateTo(target, count, 0, () => {
        if (focus && station) focusStationCard(station.id);
      });
    },
    [animateTo, filtered, focusStationCard],
  );

  // A new filter starts at the first real card.
  useEffect(() => {
    cancelAnimation();
    positionRef.current = 0;
    targetRef.current = 0;
    velocityRef.current = 0;
    setPosition(0);
    resetParallax();
  }, [filter, genre, cancelAnimation, resetParallax]);

  // Station list changes clamp the current card inside the new list.
  useEffect(() => {
    const count = filtered.length;
    const next = clampShelfPosition(positionRef.current, count);
    if (next !== positionRef.current) {
      cancelAnimation();
      positionRef.current = next;
      targetRef.current = clampShelfIndex(targetRef.current, count);
      setPosition(next);
    }
  }, [filtered.length, cancelAnimation]);

  useEffect(() => () => cancelAnimation(), [cancelAnimation]);

  // Trackpad sideways scroll, wheel and shift+wheel all move the shelf over the stage.
  useEffect(() => {
    const node = stageRef.current;
    if (!node || effectiveFlat || filtered.length <= 1) return;
    let timer: number | null = null;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (delta === 0) return;
      event.preventDefault();
      const count = countRef.current;
      if (count <= 1) return;
      const stepPx = Math.max(120, cardWidthRef.current * 0.58);
      const next = clampShelfPosition(positionRef.current + delta / stepPx, count);
      positionRef.current = next;
      setPosition(next);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const target = snapShelfIndex(positionRef.current, countRef.current);
        animateTo(target, countRef.current, 0);
      }, 130);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [animateTo, effectiveFlat, filtered.length]);

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (effectiveFlat || filtered.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const count = filtered.length;
    const startX = event.clientX;
    const startY = event.clientY;
    const startPosition = positionRef.current;
    let lastTime = performanceNow();
    let velocity = 0;
    let moved = false;
    cancelAnimation();

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
          cleanup();
          resetDragFx();
          return;
        }
        moved = true;
        setDragging(true);
      }
      const now = performanceNow();
      const dt = Math.max(1, now - lastTime);
      const stepPx = Math.max(120, cardWidthRef.current * 0.58);
      const raw = startPosition - dx / stepPx;
      const next = clampShelfPosition(raw, count);
      const previous = positionRef.current;
      positionRef.current = next;
      setPosition(next);
      velocity = ((next - previous) / dt) * 1000;
      lastTime = now;
      if (stageRef.current) {
        const vel = Math.max(-1, Math.min(1, velocity / 600));
        const rubber = Math.max(-36, Math.min(36, (raw - next) * stepPx * 0.22));
        stageRef.current.style.setProperty('--shelf-vel', vel.toFixed(3));
        stageRef.current.style.setProperty('--shelf-rubber', `${rubber.toFixed(1)}px`);
      }
      if (performance.parallax && stageRef.current) {
        const rect = stageRef.current.getBoundingClientRect();
        const px = Math.max(-1, Math.min(1, ((moveEvent.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
        const py = Math.max(-1, Math.min(1, ((moveEvent.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
        stageRef.current.style.setProperty('--shelf-px', px.toFixed(2));
        stageRef.current.style.setProperty('--shelf-py', py.toFixed(2));
      }
    };

    const onUp = () => {
      cleanup();
      resetDragFx();
      if (!moved) return;
      suppressClickUntilRef.current = Date.now() + 360;
      const target = settleShelfIndex(positionRef.current, count, velocity);
      animateTo(target, count, velocity / 60);
      resetParallax();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!performance.parallax || effectiveFlat || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const px = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
    const py = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
    stageRef.current.style.setProperty('--shelf-px', px.toFixed(2));
    stageRef.current.style.setProperty('--shelf-py', py.toFixed(2));
  };

  const onStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = filtered.length;
    if (count <= 0) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToIndex(stepShelfIndex(targetRef.current, -1, count));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToIndex(stepShelfIndex(targetRef.current, 1, count));
    } else if (event.key === 'Home') {
      event.preventDefault();
      goToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goToIndex(count - 1);
    } else if (event.key === 'Enter') {
      const target = event.target as HTMLElement | null;
      if (target && target.tagName === 'BUTTON') return;
      const station = filtered[clampShelfIndex(Math.round(targetRef.current), count)];
      if (station) {
        event.preventDefault();
        onTuneIn(station);
      }
    }
  };

  const centerIndex = clampShelfIndex(Math.round(position), filtered.length);
  const centerStation = filtered[centerIndex] ?? null;
  const windowRange = shelfRenderWindow(centerIndex, filtered.length, performance.maxCards);
  const visible = visibleShelfIndices(centerIndex, filtered.length, performance.maxNeighbours)
    .filter((index) => index >= windowRange.start && index < windowRange.end);
  const activeCount = filtered.length;
  const liveCount = stations.filter(isStationOnAir).length;
  const statusText = centerStation
    ? `${centerIndex + 1} of ${activeCount}: ${centerStation.name}, ${shelfCardState(centerStation).label.toLowerCase()}`
    : '';

  const showAll = () => {
    setGenre(null);
    setFilter('genres');
  };

  const filterLabel = FILTER_BUTTONS.find((item) => item.id === filter)?.label ?? 'Live now';

  return (
    <section
      className={`freq-shelf ${performance.mode === 'full' ? 'is-full' : performance.mode === 'lite' ? 'is-lite' : 'is-flat'}`}
      aria-labelledby="freq-shelf-title"
      data-shelf-mode={effectiveFlat ? 'flat' : performance.mode}
      data-filter={filter}
    >
      <div className="freq-shelf-head">
        <div className="min-w-0">
          <p className="freq-shelf-eyebrow">Channel discovery</p>
          <h2 id="freq-shelf-title" className="freq-shelf-title">The channel shelf</h2>
          <p className="freq-shelf-lede">
            Drag, swipe, scroll sideways or use the arrow keys. The centre card opens the station.
          </p>
        </div>
        <div className="freq-shelf-view" role="group" aria-label="Shelf view">
          <button
            type="button"
            className={`freq-shelf-view-btn ${!effectiveFlat ? 'is-active' : ''}`}
            aria-pressed={!effectiveFlat}
            disabled={reducedMotion}
            title={reducedMotion ? 'Reduced motion is on. List view is used.' : 'Show the 3D cover shelf'}
            onClick={() => setListView(false)}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" /> 3D shelf
          </button>
          <button
            type="button"
            className={`freq-shelf-view-btn ${effectiveFlat ? 'is-active' : ''}`}
            aria-pressed={effectiveFlat}
            onClick={() => setListView(true)}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" /> List view
          </button>
        </div>
      </div>

      <div className="freq-shelf-filters" role="group" aria-label="Channel filters">
        {FILTER_BUTTONS.map((item) => {
          const active = filter === item.id;
          const count = item.id === 'live' ? liveCount : undefined;
          return (
            <button
              key={item.id}
              type="button"
              className={`freq-shelf-filter ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => {
                setFilter(item.id);
                if (item.id !== 'genres') setGenre(null);
              }}
            >
              {item.label}
              {count !== undefined && <span className="freq-shelf-filter-count">{count}</span>}
            </button>
          );
        })}
      </div>

      {filter === 'genres' && genres.length > 0 && (
        <div className="freq-shelf-genres" role="group" aria-label="Pick a genre">
          <button
            type="button"
            className={`freq-shelf-genre ${genre === null ? 'is-active' : ''}`}
            aria-pressed={genre === null}
            onClick={() => setGenre(null)}
          >
            All genres
          </button>
          {genres.map((item) => (
            <button
              key={item}
              type="button"
              className={`freq-shelf-genre ${genre === item ? 'is-active' : ''}`}
              aria-pressed={genre === item}
              onClick={() => setGenre(genre === item ? null : item)}
            >
              {item}
            </button>
          ))}
        </div>
      )}

      {reducedMotion && (
        <p className="freq-shelf-note">Reduced motion is on, so the station list is shown flat.</p>
      )}
      {!reducedMotion && performance.mode === 'lite' && (
        <p className="freq-shelf-note">Lite shelf: fewer neighbours and no reflections to stay smooth.</p>
      )}

      {stations.length === 0 ? (
        <div className="freq-shelf-empty" role="status">
          <p className="freq-shelf-empty-title">No stations yet</p>
          <p>Stations show up here when a host goes live. Check back soon.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="freq-shelf-empty" role="status">
          {filter === 'following' ? (
            !signedIn ? (
              <>
                <p className="freq-shelf-empty-title">Follow stations to see them here</p>
                <p>Log in, follow a station, and it will show up on this shelf.</p>
                {onSignIn && (
                  <button type="button" className="freq-shelf-action" onClick={onSignIn}>Log in</button>
                )}
              </>
            ) : (
              <>
                <p className="freq-shelf-empty-title">No followed stations yet</p>
                <p>Open a station and press Follow. It will show up here.</p>
                <button type="button" className="freq-shelf-action" onClick={showAll}>Show all stations</button>
              </>
            )
          ) : filter === 'live' ? (
            <>
              <p className="freq-shelf-empty-title">No stations are live right now</p>
              <p>Quiet stations are still here. Listen when a host starts a show, or browse them below.</p>
              <button type="button" className="freq-shelf-action" onClick={showAll}>Show all stations</button>
            </>
          ) : filter === 'trending' ? (
            <>
              <p className="freq-shelf-empty-title">Nothing is trending yet</p>
              <p>When stations are live, the busiest ones rise to the top here.</p>
              <button type="button" className="freq-shelf-action" onClick={showAll}>Show all stations</button>
            </>
          ) : filter === 'genres' && genre ? (
            <>
              <p className="freq-shelf-empty-title">No stations in {genre} yet</p>
              <p>Pick another genre or show every station.</p>
              <button type="button" className="freq-shelf-action" onClick={() => setGenre(null)}>Show all genres</button>
            </>
          ) : (
            <>
              <p className="freq-shelf-empty-title">No stations to show</p>
              <p>Try another filter or check back soon.</p>
              <button type="button" className="freq-shelf-action" onClick={() => { setFilter('live'); setGenre(null); }}>Back to Live now</button>
            </>
          )}
        </div>
      ) : effectiveFlat ? (
        <ShelfFlatList stations={listStations} onTuneIn={onTuneIn} label={`${filterLabel} stations`} />
      ) : (
        <>
          <div
            ref={stageRef}
            className={`freq-shelf-stage ${performance.mode === 'full' && performance.reflection ? 'has-reflection' : ''} ${performance.parallax ? 'is-parallax' : ''} ${dragging ? 'is-dragging' : ''}`}
            style={{ '--shelf-card-w': `${cardWidth}px` } as React.CSSProperties}
            role="group"
            aria-label="Channel shelf. Use the left and right arrow keys to browse, and Enter to open the centre station."
            tabIndex={0}
            onKeyDown={onStageKeyDown}
            onPointerDown={onStagePointerDown}
            onPointerMove={onStagePointerMove}
            onPointerLeave={resetParallax}
            onClickCapture={(event) => {
              if (Date.now() < suppressClickUntilRef.current) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            <div className="freq-shelf-glow" aria-hidden="true" />
            {performance.reflection && performance.mode === 'full' && (
              <div className="freq-shelf-floor" aria-hidden="true" />
            )}
            <div className="freq-shelf-track">
              {visible.map((index) => {
                const station = filtered[index];
                const state = shelfCardState(station);
                const live = state.live;
                const offset = index - position;
                const transform = shelfCardTransform(offset, { mode: performance.mode, cardWidth });
                const isCenter = index === centerIndex;
                return (
                  <button
                    key={station.id}
                    ref={(node) => {
                      if (node) cardRefs.current.set(station.id, node);
                      else cardRefs.current.delete(station.id);
                    }}
                    type="button"
                    className={`freq-shelf-card ${isCenter ? 'is-center' : ''} ${live ? 'is-live' : 'is-offline'} ${state.dot ? 'has-dot' : ''}`}
                    aria-label={station.name}
                    aria-current={isCenter ? 'true' : undefined}
                    tabIndex={0}
                    onPointerEnter={() => prefetchStationPage(station.id)}
                    onFocus={() => prefetchStationPage(station.id)}
                    style={{
                      transform: `translate(-50%, -50%) translate3d(${transform.x.toFixed(2)}px, ${transform.y.toFixed(2)}px, ${transform.z.toFixed(2)}px) rotateY(${transform.rotateY.toFixed(2)}deg) scale(${transform.scale.toFixed(3)})`,
                      opacity: transform.opacity,
                      zIndex: transform.zIndex,
                    }}
                    onClick={() => onTuneIn(station)}
                  >
                    <div className="freq-shelf-art">
                      <img
                        src={artFor(station)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                      <span className={`freq-shelf-state ${live ? 'is-live' : 'is-offline'}`}>
                        {live ? <i className="freq-live-dot freq-shelf-live-dot" /> : null}
                        {state.label}
                      </span>
                    </div>
                    <div className="freq-shelf-info">
                      <h3 className="freq-shelf-name">{station.name}</h3>
                      <p className="freq-shelf-host">{shelfHostLabel(station)}</p>
                      <div className="freq-shelf-meta">
                        <span className="freq-shelf-genre">{station.genre || 'Station'}</span>
                        {live ? (
                          <span className="freq-shelf-listeners">
                            <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                            {shelfListenerLabel(station)}
                          </span>
                        ) : (
                          <span className="freq-shelf-quiet">Offline</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {performance.reflection && performance.mode === 'full' && centerStation && (
              <div
                className="freq-shelf-reflection"
                style={{ backgroundImage: `url(${artFor(centerStation)})` }}
                aria-hidden="true"
              />
            )}
          </div>
          <div className="freq-shelf-footer">
            <p className="freq-shelf-status" aria-live="polite">{statusText}</p>
            <div className="freq-shelf-arrows">
              <button
                type="button"
                className="freq-shelf-arrow"
                aria-label="Previous station"
                onClick={() => goToIndex(stepShelfIndex(targetRef.current, -1, filtered.length))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="freq-shelf-arrow"
                aria-label="Next station"
                onClick={() => goToIndex(stepShelfIndex(targetRef.current, 1, filtered.length))}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}

      {filter === 'live' && filtered.length === 0 && quietStations.length > 0 && (
        <div className="freq-shelf-quiet-wrap">
          <p className="freq-shelf-quiet-title">Quiet stations right now</p>
          <ShelfFlatList stations={quietStations} onTuneIn={onTuneIn} label="Quiet stations" />
        </div>
      )}
    </section>
  );
};

function performanceNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export default ChannelShelf;
