import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { compatibleKeys, formatDuration } from '../dj/theory';
import { readCachedCatalog } from '../liveCatalog';
import { useOnline } from '../offline';
import { savedTimeLabel } from '../dj/musicFolder';
import type { Desk, Track } from './Desk';
import type { DeckId } from '../studioEngine';

type SortKey = 'title' | 'artist' | 'bpm' | 'key' | 'duration';

const DECK_TAG_COLOR: Record<DeckId, string> = { A: '#2fa8ff', B: '#ff7a1a', C: '#3ddc84', D: '#b26bff' };
const DOT_COLORS = ['#ff5a36', '#ffb020', '#45d67a', '#2fa9ff', '#a970ff', '#ff5cc0', '#20d5c8', '#f2e14b'];
const ROW_HEIGHT = 30;
const HEAD_HEIGHT = 28;
const OVERSCAN = 6;

function trackDot(track: Track) {
  const seed = track.artist || track.title || track.id;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}

function Stars({ rating, id, onRate }: { rating: number; id: string; onRate: (id: string, value: number) => void }) {
  return (
    <span className="lib2-rating" onClick={(event) => event.stopPropagation()}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={`lib2-star ${rating >= n ? 'on' : ''}`}
          title={rating === n ? 'Clear rating' : `Rate ${n} star${n > 1 ? 's' : ''}`}
          aria-label={`Rate ${n} star${n > 1 ? 's' : ''}`}
          onClick={(event) => {
            event.stopPropagation();
            onRate(id, rating === n ? 0 : n);
          }}
        >
          ★
        </button>
      ))}
    </span>
  );
}

const StarsMemo = React.memo(Stars);

type RowProps = {
  track: Track;
  index: number;
  selected: boolean;
  onDecks: string;
  activeDecks: DeckId[];
  selectedCrateId: string;
  inCrate: boolean;
  inPrepare: boolean;
  hasQueue: boolean;
  onOpen: (id: string) => void;
  onRate: (id: string, value: number) => void;
  onLoad: (deck: DeckId, track: Track) => void;
  onPrepare: (id: string) => void;
  onCrate: (crateId: string, id: string) => void;
  onRemove: (id: string) => void;
  onQueueTrack: (track: Track) => void;
};

/** One virtualised library row. Memoised so scrolling and desk state changes skip untouched rows. */
const TrackRow = React.memo(function TrackRow({
  track,
  index,
  selected,
  onDecks,
  activeDecks,
  selectedCrateId,
  inCrate,
  inPrepare,
  hasQueue,
  onOpen,
  onRate,
  onLoad,
  onPrepare,
  onCrate,
  onRemove,
  onQueueTrack,
}: RowProps) {
  const fullText = track.artist ? `${track.title} — ${track.artist}` : track.title;
  return (
    <div
      className={`lib2-row ${index % 2 === 1 ? 'lib2-row-alt' : ''} ${selected ? 'lib2-row-sel' : ''} ${track.error ? 'lib2-row-err' : ''}`}
      draggable
      onClick={() => onOpen(track.id)}
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-freq-track', track.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={(event) => onLoad(event.shiftKey ? 'B' : 'A', track)}
      title={track.error || 'Double-click loads deck A (Shift loads deck B). Drag to a deck.'}
    >
      <span className="lib2-num">{index + 1}</span>
      <span className="lib2-art-cell">
        {track.coverUrl ? (
          <img className="lib2-art-thumb" src={track.coverUrl} alt="" loading="lazy" decoding="async" draggable={false} />
        ) : (
          <i
            className="lib2-art-tile"
            style={{ background: track.artPalette ? `linear-gradient(140deg, ${track.artPalette.primary}, ${track.artPalette.secondary})` : trackDot(track) }}
            title={track.artist ? `Artwork tile: ${track.artist}` : 'Artwork tile'}
          >
            {track.artInitials || (track.title || '?').slice(0, 2).toUpperCase()}
          </i>
        )}
      </span>
      <span className="lib2-title-cell" title={track.error || fullText}>
        {onDecks.split(',').filter(Boolean).map((deck) => (
          <i key={deck} className={`lib2-on ${deck === 'B' ? 'lib2-on-b' : ''}`} style={{ background: DECK_TAG_COLOR[deck as DeckId] }} title={`Loaded on deck ${deck}`}>ON {deck}</i>
        ))}
        {track.error && <i className="lib2-err" title={track.error}>!</i>}
        <span className="lib2-song">
          <b>{track.title}</b>
          <small>{track.artist || '—'}</small>
        </span>
      </span>
      <span className="lib2-bpm">{track.analyzing ? '…' : track.bpm ? track.bpm.toFixed(1) : '—'}</span>
      <span className="lib2-key" title={track.keyName ? `${track.key} · ${track.keyName}` : track.key || ''}>
        {track.key || '—'}{track.keyName && <small>{track.keyName}</small>}
      </span>
      <StarsMemo rating={track.rating} id={track.id} onRate={onRate} />
      <span className="lib2-len">{track.duration ? formatDuration(track.duration) : '—'}</span>
      <span className="lib2-actions">
        {activeDecks.map((deck) => (
          <button key={deck} type="button" className={`lib2-abtn lib2-abtn-${deck.toLowerCase()}`} onClick={(event) => { event.stopPropagation(); onLoad(deck, track); }} title={`Load on deck ${deck}`}>{deck}</button>
        ))}
        <button
          type="button"
          className={`lib2-abtn pre ${inPrepare ? 'on' : ''}`}
          title="Prepare"
          onClick={(event) => { event.stopPropagation(); onPrepare(track.id); }}
        >
          PRE
        </button>
        {selectedCrateId && (
          <button
            type="button"
            className={`lib2-abtn ${inCrate ? 'on' : ''}`}
            title={inCrate ? 'Remove from crate' : 'Add to crate'}
            onClick={(event) => { event.stopPropagation(); onCrate(selectedCrateId, track.id); }}
          >
            {inCrate ? '−' : '+'}
          </button>
        )}
        {hasQueue && <button type="button" className="lib2-abtn" onClick={(event) => { event.stopPropagation(); onQueueTrack(track); }} title="Add to the show set list">+SET</button>}
        <button type="button" className="lib2-abtn danger" title="Remove from collection" onClick={(event) => { event.stopPropagation(); onRemove(track.id); }}>✕</button>
      </span>
    </div>
  );
});

type LibraryProps = {
  desk: Desk;
  onQueue?: (track: Track) => void;
  collapsed?: boolean;
  onCollapse?: () => void;
  onExpand?: () => void;
};

export function LibraryView({ desk, onQueue, collapsed = false, onCollapse, onExpand }: LibraryProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [over, setOver] = useState(false);
  const [related, setRelated] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'title', dir: 1 });
  const [crateName, setCrateName] = useState('');
  const [window, setWindow] = useState({ start: 0, end: 80 });
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const scrollRaf = useRef(0);
  const online = useOnline();
  // Keep the deck list reference stable while only mixer/deck state changes;
  // otherwise every memoised row re-renders on every MIDI fader tick.
  const activeDecksRef = useRef(desk.activeDecks);
  if (activeDecksRef.current.join('|') !== desk.activeDecks.join('|')) activeDecksRef.current = desk.activeDecks;
  const activeDecks = activeDecksRef.current;
  const stations = useMemo(() => readCachedCatalog()?.stations ?? [], [online]);
  const canPickFolder = Boolean((globalThis as unknown as { freqStream?: Window['freqStream'] }).freqStream?.freqLibrary?.pickFolder);
  const folder = desk.folder;
  const offer = desk.folderOffer;
  const chooseFolder = () => {
    if (canPickFolder) void desk.pickMusicFolder();
    else folderInput.current?.click();
  };

  // Stable callbacks so memoised rows keep their identity across desk updates.
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const onQueueRef = useRef(onQueue);
  onQueueRef.current = onQueue;
  const onOpen = useCallback((id: string) => deskRef.current.setBrowserTrackId(id), []);
  const onRate = useCallback((id: string, value: number) => deskRef.current.setRating(id, value), []);
  const onLoad = useCallback((deck: DeckId, track: Track) => deskRef.current.loadDeck(deck, track), []);
  const onPrepare = useCallback((id: string) => {
    const target = deskRef.current;
    target.setPrepare((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }, []);
  const onCrate = useCallback((crateId: string, id: string) => {
    deskRef.current.setCrates((current) => current.map((crate) => {
      if (crate.id !== crateId) return crate;
      const has = crate.trackIds.includes(id);
      return { ...crate, trackIds: has ? crate.trackIds.filter((item) => item !== id) : [...crate.trackIds, id] };
    }));
  }, []);
  const onRemove = useCallback((id: string) => deskRef.current.removeTrack(id), []);
  const onQueueTrack = useCallback((track: Track) => onQueueRef.current?.(track), []);

  const rows = useMemo(() => {
    let list = desk.library;
    if (desk.crateId === 'prepare') list = list.filter((track) => desk.prepare.includes(track.id));
    else if (desk.crateId !== 'all' && desk.crateId !== 'history') {
      const crate = desk.crates.find((item) => item.id === desk.crateId);
      list = list.filter((track) => crate?.trackIds.includes(track.id));
    }
    const needle = deferredQuery.trim().toLowerCase();
    if (needle) list = list.filter((track) => `${track.title} ${track.artist} ${track.key ?? ''} ${track.keyName ?? ''} ${track.bpm ?? ''}`.toLowerCase().includes(needle));
    if (related) {
      const source = desk.decks[desk.masterDeck ?? 'A'];
      const keys = source.key ? compatibleKeys(source.key) : [];
      list = list.filter((track) => {
        const keyOk = !keys.length || Boolean(track.key && keys.includes(track.key));
        const bpmOk = !source.bpm || !track.bpm || Math.abs(track.bpm - source.bpm) / source.bpm <= 0.06;
        return keyOk && bpmOk;
      });
    }
    const dir = sort.dir;
    return list.slice().sort((a, b) => {
      const pick = (track: Track) => {
        if (sort.key === 'bpm') return track.bpm ?? -1;
        if (sort.key === 'duration') return track.duration ?? -1;
        if (sort.key === 'key') return track.key ?? '';
        if (sort.key === 'artist') return track.artist.toLowerCase();
        return track.title.toLowerCase();
      };
      const av = pick(a);
      const bv = pick(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [deferredQuery, desk.crateId, desk.crates, desk.decks, desk.library, desk.masterDeck, desk.prepare, related, sort]);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const measure = useCallback(() => {
    const el = table.current;
    if (!el) return;
    const count = rowsRef.current.length;
    const start = Math.max(0, Math.floor(Math.max(0, el.scrollTop - HEAD_HEIGHT) / ROW_HEIGHT) - OVERSCAN);
    const visible = Math.ceil(el.clientHeight / ROW_HEIGHT) + OVERSCAN * 2;
    const next = { start, end: Math.min(count, start + visible) };
    setWindow((current) => (current.start === next.start && current.end === next.end ? current : next));
  }, []);

  const onScroll = () => {
    if (scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      measure();
    });
  };

  // Clamp the window when rows shrink (search, crate change).
  useEffect(() => {
    const count = rows.length;
    setWindow((current) => {
      const start = Math.min(current.start, Math.max(0, count - 1));
      const end = Math.min(count, Math.max(start + 80, current.end));
      return current.start === start && current.end === end ? current : { start, end };
    });
    if (table.current) table.current.scrollTop = 0;
    measure();
  }, [rows, measure]);

  // Keep the keyboard / MIDI-browse selection visible without rendering every row.
  useEffect(() => {
    const id = desk.browserTrackId;
    const el = table.current;
    if (!id || !el) return;
    const index = rowsRef.current.findIndex((track) => track.id === id);
    if (index < 0) return;
    const top = HEAD_HEIGHT + index * ROW_HEIGHT;
    const viewTop = el.scrollTop + HEAD_HEIGHT;
    const viewBottom = el.scrollTop + el.clientHeight;
    if (top < viewTop) el.scrollTop = Math.max(0, top - HEAD_HEIGHT);
    else if (top + ROW_HEIGHT > viewBottom) el.scrollTop = top + ROW_HEIGHT - el.clientHeight;
    measure();
  }, [desk.browserTrackId, measure]);

  useEffect(() => {
    const el = table.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => () => {
    if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
  }, []);

  const toggleSort = (key: SortKey) => setSort((current) => (current.key === key ? { key, dir: current.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const selectedCrate = desk.crates.find((crate) => crate.id === desk.crateId);
  const selectedCrateId = selectedCrate?.id ?? '';

  const addCrate = () => {
    const name = crateName.trim();
    if (!name) return;
    const id = `crate-${Date.now()}`;
    desk.setCrates((current) => [...current, { id, name, trackIds: [] }]);
    desk.setCrateId(id);
    setCrateName('');
  };

  const sortMark = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '');
  const start = Math.min(window.start, rows.length);
  const end = Math.min(rows.length, Math.max(window.end, start));
  const visibleRows = rows.slice(start, end);

  return (
    <div className={`lib2 ${collapsed ? 'lib2-collapsed' : ''}`}>
      <div className="lib2-collapsed-bar">
        <b>TRACK LIST</b>
        <span>{desk.crateId === 'history' ? `${desk.history.length} played` : `${rows.length} track${rows.length === 1 ? '' : 's'}`}</span>
        <button type="button" className="lib2-btn" onClick={onExpand} title="Show the track list">▴ SHOW</button>
      </div>
      <aside className="lib2-side" aria-label="Library sources">
        <div className="lib2-side-title"><span>SOURCES</span><span>LOCAL</span></div>
        <button type="button" className={`lib2-src ${desk.crateId === 'all' ? 'lib2-src-on' : ''}`} onClick={() => desk.setCrateId('all')}>
          <i />Collection<em>{desk.library.length}</em>
        </button>
        <button type="button" className={`lib2-src ${desk.crateId === 'prepare' ? 'lib2-src-on' : ''}`} onClick={() => desk.setCrateId('prepare')}>
          <i />Prepare<em>{desk.prepare.length}</em>
        </button>
        <button type="button" className={`lib2-src ${desk.crateId === 'history' ? 'lib2-src-on' : ''}`} onClick={() => desk.setCrateId('history')}>
          <i />History<em>{desk.history.length}</em>
        </button>

        <div className="lib2-side-title"><span>CRATES</span><span>{desk.crates.length}</span></div>
        {desk.crates.map((crate) => (
          <div key={crate.id} className="lib2-crate">
            <button type="button" className={`lib2-src ${desk.crateId === crate.id ? 'lib2-src-on' : ''}`} onClick={() => desk.setCrateId(crate.id)}>
              <i />{crate.name}<em>{crate.trackIds.length}</em>
            </button>
            <button
              type="button"
              className="lib2-crate-x"
              title="Delete crate"
              onClick={() => {
                desk.setCrates((current) => current.filter((item) => item.id !== crate.id));
                if (desk.crateId === crate.id) desk.setCrateId('all');
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <div className="lib2-crate-add">
          <input
            aria-label="New crate name"
            placeholder="New crate"
            value={crateName}
            onChange={(event) => setCrateName(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && addCrate()}
          />
          <button type="button" onClick={addCrate}>ADD</button>
        </div>

        {stations.length > 0 && (
          <div className="lib2-stations">
            <div className="lib2-side-title"><span>STATIONS</span><span>CACHED</span></div>
            {stations.slice(0, 8).map((station) => (
              <div key={`${station.host}|${station.name}`} className="lib2-station" title="Live station — open the Station tab to listen">
                {station.name} <small>{station.isLive ? 'LIVE' : 'RADIO'}</small>
              </div>
            ))}
          </div>
        )}

        <div className={`lib2-side-foot ${online ? 'on' : 'off'}`}>
          <i />{online ? 'Online · catalog sync' : 'Offline · local library OK'}
        </div>
      </aside>

      <div
        className={`lib2-main ${over ? 'lib2-over' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); desk.addFiles(event.dataTransfer.files); }}
      >
        <div className={`lib2-folder ${folder.error ? 'lib2-folder-err' : ''} ${offer ? 'lib2-folder-offer' : ''}`}>
          {offer ? (
            <>
              <span className="lib2-folder-badge">FOUND</span>
              <span className="lib2-folder-text">
                <b>“{offer.name}” already has a FREQ library</b>
                <small>{offer.trackCount} song{offer.trackCount === 1 ? '' : 's'}, saved {savedTimeLabel(offer.updatedAt)}. Load it, or merge it with what is on this computer.</small>
              </span>
              <span className="lib2-folder-actions">
                <button type="button" className="lib2-btn lib2-btn-go" onClick={() => desk.acceptFolderOffer('load')}>Load library</button>
                <button type="button" className="lib2-btn" onClick={() => desk.acceptFolderOffer('merge')}>Merge with this computer</button>
                <button type="button" className="lib2-btn" onClick={desk.cancelFolderOffer}>Cancel</button>
              </span>
            </>
          ) : (
            <>
              <span className={`lib2-folder-dot ${folder.active ? 'on' : ''}`} />
              <span className="lib2-folder-text" title={folder.folder || undefined}>
                {folder.active ? (
                  <>
                    <b>{folder.name}</b>
                    <small>
                      {folder.trackCount} song{folder.trackCount === 1 ? '' : 's'}
                      {' · '}
                      {folder.portable ? 'Saved with your music' : 'Saved on this computer'}
                      {folder.savedAt ? ` · saved ${savedTimeLabel(folder.savedAt)}` : ''}
                    </small>
                  </>
                ) : (
                  <>
                    <b>Music folder</b>
                    <small>{folder.notice || folder.error || (canPickFolder ? 'Choose the folder that holds your songs. FREQ keeps playlists, cues and ratings in it.' : 'Choose the folder that holds your songs. Songs are saved on this computer in the browser preview.')}</small>
                  </>
                )}
                {folder.active && folder.notice && <small className="lib2-folder-note">{folder.notice}</small>}
                {folder.active && folder.error && <small className="lib2-folder-note err">{folder.error}</small>}
              </span>
              <span className="lib2-folder-actions">
                <button type="button" className="lib2-btn" disabled={folder.busy} onClick={chooseFolder}>
                  {folder.busy ? 'Working…' : folder.active ? 'Change folder' : 'Choose folder'}
                </button>
                {folder.active && folder.portable && (
                  <button type="button" className="lib2-btn" disabled={folder.busy} onClick={() => void desk.rescanMusicFolder()} title="Look for new songs in this folder">Rescan</button>
                )}
              </span>
            </>
          )}
        </div>
        <input
          ref={(el) => {
            folderInput.current = el;
            if (el) el.setAttribute('webkitdirectory', '');
          }}
          className="lib2-file"
          type="file"
          multiple
          hidden
          onChange={(event) => {
            desk.importFolderFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <div className="lib2-toolbar lib-toolbar">
          <div className="lib2-search-wrap">
            <input className="lib2-search" placeholder="Search title, artist, BPM, key" aria-label="Search library" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <button type="button" className="lib2-btn" onClick={() => input.current?.click()}>+ Add tracks</button>
          <input ref={input} className="lib2-file" type="file" accept="audio/*,.mp3,.wav,.flac,.aac,.m4a,.ogg,.aiff" multiple hidden onChange={(event) => { desk.addFiles(event.target.files); event.target.value = ''; }} />
          <button type="button" className={`lib2-btn ${related ? 'on' : ''}`} onClick={() => setRelated((on) => !on)} title="Show tracks with a compatible key and BPM to the master deck">Related</button>
          <label className="lib2-sort">
            <span>Sort</span>
            <select aria-label="Sort library" value={sort.key} onChange={(event) => setSort((current) => ({ key: event.target.value as SortKey, dir: current.dir }))}>
              <option value="title">Song</option>
              <option value="artist">Artist</option>
              <option value="bpm">BPM</option>
              <option value="key">Key</option>
              <option value="duration">Length</option>
            </select>
            <button type="button" className="lib2-btn" onClick={() => setSort((current) => ({ ...current, dir: current.dir === 1 ? -1 : 1 }))} title="Toggle sort direction">
              {sort.dir === 1 ? '↑ ASC' : '↓ DESC'}
            </button>
          </label>
          <span className="lib2-count">{desk.crateId === 'history' ? `HISTORY · ${desk.history.length} played` : `TRACKS · ${rows.length}`}</span>
          {onCollapse && (
            <button type="button" className="lib2-btn lib2-collapse-btn" onClick={onCollapse} title="Collapse the track list (keeps the count bar)">▾ HIDE</button>
          )}
        </div>

        {desk.crateId === 'history' ? (
          <div className="lib2-table">
            <div className="lib2-head lib2-row-history">
              <span>Deck</span>
              <span>Song</span>
              <span>Played at</span>
              <span>Load</span>
            </div>
            {desk.history.length === 0 && <div className="lib2-empty">Played tracks show up here, newest first.</div>}
            {desk.history.map((entry) => (
              <div key={entry.id} className="lib2-row lib2-row-history">
                <span className="lib2-num">{entry.deck}</span>
                <span className="lib2-title-cell">{entry.title}</span>
                <span className="lib2-artist">{new Date(entry.at).toLocaleTimeString()}</span>
                <span className="lib2-actions">
                  {desk.activeDecks.map((deck) => (
                    <button key={deck} type="button" className={`lib2-abtn lib2-abtn-${deck.toLowerCase()}`} onClick={() => desk.loadTrackById(deck, entry.trackId)} title={`Load on deck ${deck}`}>{deck}</button>
                  ))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="lib2-table" ref={table} onScroll={onScroll}>
            <div className="lib2-head">
              <span>#</span>
              <span aria-hidden="true" />
              <button type="button" className={sort.key === 'title' ? 'sort-on' : ''} onClick={() => toggleSort('title')}>Song{sortMark('title')}</button>
              <button type="button" className={sort.key === 'bpm' ? 'sort-on' : ''} onClick={() => toggleSort('bpm')}>BPM{sortMark('bpm')}</button>
              <button type="button" className={sort.key === 'key' ? 'sort-on' : ''} onClick={() => toggleSort('key')}>Key{sortMark('key')}</button>
              <span>Rating</span>
              <button type="button" className={sort.key === 'duration' ? 'sort-on' : ''} onClick={() => toggleSort('duration')}>Length{sortMark('duration')}</button>
              <span>Load</span>
            </div>
            {rows.length === 0 && (
              <div className="lib2-empty">
                {desk.library.length === 0
                  ? 'No songs yet. Choose your music folder above, or drop audio files here.'
                  : deferredQuery.trim() ? `No tracks match “${deferredQuery.trim()}”.` : 'Nothing in this source yet.'}
              </div>
            )}
            {rows.length > 0 && (
              <div className="lib2-body" style={{ height: rows.length * ROW_HEIGHT }}>
                <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
                  {visibleRows.map((track, offset) => {
                    const index = start + offset;
                    const onDecks = activeDecks.filter((deck) => desk.decks[deck].trackId === track.id).join(',');
                    return (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={index}
                        selected={desk.browserTrackId === track.id}
                        onDecks={onDecks}
                        activeDecks={activeDecks}
                        selectedCrateId={selectedCrateId}
                        inCrate={selectedCrateId ? Boolean(selectedCrate?.trackIds.includes(track.id)) : false}
                        inPrepare={desk.prepare.includes(track.id)}
                        hasQueue={Boolean(onQueue)}
                        onOpen={onOpen}
                        onRate={onRate}
                        onLoad={onLoad}
                        onPrepare={onPrepare}
                        onCrate={onCrate}
                        onRemove={onRemove}
                        onQueueTrack={onQueueTrack}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
