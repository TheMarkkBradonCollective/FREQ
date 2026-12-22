import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { compatibleKeys, formatDuration } from '../dj/theory';
import { readCachedCatalog } from '../liveCatalog';
import { useOnline } from '../offline';
import { savedTimeLabel } from '../dj/musicFolder';
import type { Desk, Track } from './Desk';
import type { DeckId } from '../studioEngine';

type SortKey = 'title' | 'artist' | 'bpm' | 'key' | 'duration';

const DECK_TAG_COLOR: Record<DeckId, string> = { A: '#2fa8ff', B: '#ff7a1a', C: '#3ddc84', D: '#b26bff' };
const DOT_COLORS = ['#ff5a36', '#ffb020', '#45d67a', '#2fa9ff', '#a970ff', '#ff5cc0', '#20d5c8', '#f2e14b'];
const ROW_HEIGHT = 38;
const HEAD_HEIGHT = 32;
const OVERSCAN = 12;

function trackDot(track: Track) {
  const seed = track.artist || track.title || track.id;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}

function Stars({ track, onRate }: { track: Track; onRate: (value: number) => void }) {
  return (
    <span className="lib2-rating" onClick={(event) => event.stopPropagation()}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={`lib2-star ${track.rating >= n ? 'on' : ''}`}
          title={track.rating === n ? 'Clear rating' : `Rate ${n} star${n > 1 ? 's' : ''}`}
          aria-label={`Rate ${n} star${n > 1 ? 's' : ''}`}
          onClick={(event) => {
            event.stopPropagation();
            onRate(track.rating === n ? 0 : n);
          }}
        >
          ★
        </button>
      ))}
    </span>
  );
}

export function LibraryView({ desk, onQueue }: { desk: Desk; onQueue?: (track: Track) => void }) {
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
  const stations = useMemo(() => readCachedCatalog()?.stations ?? [], [online]);
  const canPickFolder = Boolean((globalThis as unknown as { freqStream?: Window['freqStream'] }).freqStream?.freqLibrary?.pickFolder);
  const folder = desk.folder;
  const offer = desk.folderOffer;
  const chooseFolder = () => {
    if (canPickFolder) void desk.pickMusicFolder();
    else folderInput.current?.click();
  };

  const inPrepare = (track: Track) => desk.prepare.includes(track.id);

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

  const measure = () => {
    const el = table.current;
    if (!el) return;
    const count = rowsRef.current.length;
    const start = Math.max(0, Math.floor(Math.max(0, el.scrollTop - HEAD_HEIGHT) / ROW_HEIGHT) - OVERSCAN);
    const visible = Math.ceil(el.clientHeight / ROW_HEIGHT) + OVERSCAN * 2;
    const next = { start, end: Math.min(count, start + visible) };
    setWindow((current) => (current.start === next.start && current.end === next.end ? current : next));
  };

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
  }, [rows]);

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
  }, [desk.browserTrackId]);

  useEffect(() => () => {
    if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
  }, []);

  const toggleSort = (key: SortKey) => setSort((current) => (current.key === key ? { key, dir: current.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const selectedCrate = desk.crates.find((crate) => crate.id === desk.crateId);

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
    <div className="lib2">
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
          <span className="lib2-count">{desk.crateId === 'history' ? `${desk.history.length} played` : `${rows.length} tracks`}</span>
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
              <button type="button" className={sort.key === 'artist' ? 'sort-on' : ''} onClick={() => toggleSort('artist')}>Artist{sortMark('artist')}</button>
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
                    const onDecks = desk.activeDecks.filter((deck) => desk.decks[deck].trackId === track.id);
                    return (
                      <div
                        key={track.id}
                        className={`lib2-row ${index % 2 === 1 ? 'lib2-row-alt' : ''} ${desk.browserTrackId === track.id ? 'lib2-row-sel' : ''} ${track.error ? 'lib2-row-err' : ''}`}
                        draggable
                        onClick={() => desk.setBrowserTrackId(track.id)}
                        onDragStart={(event) => {
                          event.dataTransfer.setData('application/x-freq-track', track.id);
                          event.dataTransfer.effectAllowed = 'copy';
                        }}
                        onDoubleClick={(event) => desk.loadDeck(event.shiftKey ? 'B' : 'A', track)}
                        title={track.error || 'Double-click loads deck A (Shift loads deck B). Drag to a deck.'}
                      >
                        <span className="lib2-num">{index + 1}</span>
                        <span className="lib2-art-cell">
                          {track.coverUrl ? (
                            <img className="lib2-art-thumb" src={track.coverUrl} alt="" draggable={false} />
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
                        <span className="lib2-title-cell">
                          {onDecks.map((deck) => (
                            <i key={deck} className={`lib2-on ${deck === 'B' ? 'lib2-on-b' : ''}`} style={{ background: DECK_TAG_COLOR[deck] }} title={`Loaded on deck ${deck}`}>ON {deck}</i>
                          ))}
                          {track.error && <i className="lib2-err" title={track.error}>!</i>}
                          <span title={track.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title}</span>
                        </span>
                        <span className="lib2-artist">{track.artist || '—'}</span>
                        <span className="lib2-bpm">{track.analyzing ? '…' : track.bpm ? track.bpm.toFixed(1) : '—'}</span>
                        <span className="lib2-key" title={track.keyName ? `${track.key} · ${track.keyName}` : track.key || ''}>
                          {track.key || '—'}{track.keyName && <small>{track.keyName}</small>}
                        </span>
                        <Stars track={track} onRate={(value) => desk.setRating(track.id, value)} />
                        <span className="lib2-len">{track.duration ? formatDuration(track.duration) : '—'}</span>
                        <span className="lib2-actions">
                          {desk.activeDecks.map((deck) => (
                            <button key={deck} type="button" className={`lib2-abtn lib2-abtn-${deck.toLowerCase()}`} onClick={(event) => { event.stopPropagation(); desk.loadDeck(deck, track); }} title={`Load on deck ${deck}`}>{deck}</button>
                          ))}
                          <button
                            type="button"
                            className={`lib2-abtn pre ${inPrepare(track) ? 'on' : ''}`}
                            title="Prepare"
                            onClick={(event) => { event.stopPropagation(); desk.setPrepare((current) => (current.includes(track.id) ? current.filter((id) => id !== track.id) : [...current, track.id])); }}
                          >
                            PRE
                          </button>
                          {selectedCrate && (
                            <button
                              type="button"
                              className={`lib2-abtn ${selectedCrate.trackIds.includes(track.id) ? 'on' : ''}`}
                              title={selectedCrate.trackIds.includes(track.id) ? 'Remove from crate' : 'Add to crate'}
                              onClick={(event) => {
                                event.stopPropagation();
                                desk.setCrates((current) => current.map((crate) => {
                                  if (crate.id !== selectedCrate.id) return crate;
                                  const has = crate.trackIds.includes(track.id);
                                  return { ...crate, trackIds: has ? crate.trackIds.filter((id) => id !== track.id) : [...crate.trackIds, track.id] };
                                }));
                              }}
                            >
                              {selectedCrate.trackIds.includes(track.id) ? '−' : '+'}
                            </button>
                          )}
                          {onQueue && <button type="button" className="lib2-abtn" onClick={(event) => { event.stopPropagation(); onQueue(track); }} title="Add to the show set list">+SET</button>}
                          <button type="button" className="lib2-abtn danger" title="Remove from collection" onClick={(event) => { event.stopPropagation(); desk.removeTrack(track.id); }}>✕</button>
                        </span>
                      </div>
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
