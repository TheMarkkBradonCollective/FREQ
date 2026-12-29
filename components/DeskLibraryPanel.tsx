import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { UseDeskLibrary } from '../lib/useDeskLibrary.ts';
import {
  formatBytes,
  formatLoudness,
  libraryTotals,
  searchLibrary,
  sortLibrary,
  type ImportFileEntry,
  type LibrarySort,
  type LibraryTrack,
} from '../shared/deskLibrary.ts';
import { formatTime, type DeskDeckId } from '../shared/deskState.ts';

type Props = {
  api: UseDeskLibrary;
  onLoad: (deck: DeskDeckId, track: LibraryTrack) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
};

const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: 'added', label: 'Recently added' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'artist', label: 'Artist A–Z' },
  { value: 'bpm', label: 'BPM low to high' },
  { value: 'key', label: 'Key' },
  { value: 'duration', label: 'Longest first' },
  { value: 'size', label: 'Largest first' },
];

async function readDirectoryEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  for (let batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject)); batch.length; batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))) {
    all.push(...batch);
  }
  return all;
}

async function collectDropEntry(entry: FileSystemEntry, out: ImportFileEntry[]) {
  if (entry.isFile) {
    try {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, path: entry.fullPath.replace(/^\/+/, '') || file.name });
    } catch {
      /* skip unreadable drop item */
    }
    return;
  }
  if (entry.isDirectory) {
    try {
      const children = await readDirectoryEntries((entry as FileSystemDirectoryEntry).createReader());
      for (const child of children) await collectDropEntry(child, out);
    } catch {
      /* skip unreadable folder */
    }
  }
}

async function filesFromDrop(dataTransfer: DataTransfer): Promise<ImportFileEntry[]> {
  const items = Array.from(dataTransfer.items || []);
  const roots: FileSystemEntry[] = [];
  for (const item of items) {
    const getEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry;
    if (typeof getEntry === 'function') {
      try {
        const entry = getEntry.call(item);
        if (entry) roots.push(entry);
      } catch {
        /* fall back to plain files */
      }
    }
  }
  if (roots.length) {
    const out: ImportFileEntry[] = [];
    for (const root of roots) await collectDropEntry(root, out);
    if (out.length) return out;
  }
  return Array.from(dataTransfer.files || []).map((file) => ({ file, path: file.name }));
}

const DeskLibraryPanel: React.FC<Props> = ({ api, onLoad, onRemove, onClear }) => {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('added');
  const [dragging, setDragging] = useState(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  const totals = useMemo(() => libraryTotals(api.tracks), [api.tracks]);
  const visible = useMemo(() => sortLibrary(searchLibrary(api.tracks, query), sort), [api.tracks, query, sort]);

  const startImport = useCallback(
    (entries: ImportFileEntry[]) => {
      if (!entries.length) return;
      void api.importFiles(entries);
    },
    [api],
  );

  const onPickFolder = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    startImport(
      files.map((file) => ({
        file,
        path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      })),
    );
  };

  const onPickFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    startImport(files.map((file) => ({ file, path: file.name })));
  };

  const progress = api.progress;
  const showProgress = progress.phase !== '' && progress.total > 0;
  const progressDone = progress.phase === 'reading' ? progress.done : Math.min(progress.total, progress.done + 1);
  const progressPercent = Math.max(0, Math.min(100, Math.round((progressDone / progress.total) * 100)));

  return (
    <section
      className="freq-panel mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[1500px] flex-col gap-3 p-4"
      aria-label="Music library"
      onDragOver={(event) => {
        event.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const transfer = event.dataTransfer;
        if (!transfer) return;
        void filesFromDrop(transfer).then(startImport);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white">Music Library</h2>
          <p className="font-mono text-[11px] text-tw-muted">
            {totals.count === 0
              ? 'No tracks saved yet'
              : `${totals.count} ${totals.count === 1 ? 'track' : 'tracks'} · ${formatBytes(totals.totalBytes)}`}
            {totals.count > 0 ? (api.persistent ? ' · saved in this browser, works offline' : ' · this session only') : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="freq-btn freq-btn-primary px-3 py-2 text-xs"
            onClick={() => folderInputRef.current?.click()}
          >
            Import folder
          </button>
          <button type="button" className="freq-btn px-3 py-2 text-xs" onClick={() => filesInputRef.current?.click()}>
            Import files
          </button>
          <button
            type="button"
            className="freq-btn px-3 py-2 text-xs disabled:opacity-40"
            disabled={!api.tracks.length}
            onClick={() => {
              if (window.confirm('Remove all tracks and saved analysis from this browser?')) onClear();
            }}
          >
            Clear library
          </button>
          <input
            ref={(el) => {
              folderInputRef.current = el;
              if (el) {
                el.setAttribute('webkitdirectory', '');
                el.setAttribute('directory', '');
              }
            }}
            type="file"
            multiple
            className="hidden"
            onChange={onPickFolder}
          />
          <input
            ref={filesInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,.webm"
            multiple
            className="hidden"
            onChange={onPickFiles}
          />
        </div>
      </div>

      {api.notice && (
        <p className="rounded border border-freq-neon/35 px-2 py-1 text-[11px] leading-relaxed text-tw-text/85">{api.notice}</p>
      )}

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2.5 text-xs transition-colors ${
          dragging ? 'border-freq-neon bg-freq-neon/10 text-freq-neon' : 'border-tw-border bg-black/30 text-tw-muted'
        }`}
      >
        <span>{dragging ? 'Release to import into the library' : 'Drop a folder or audio files here to import.'}</span>
        <span className="text-[11px] text-tw-muted">Files stay in this browser. No upload.</span>
      </div>

      {showProgress && (
        <div>
          <p className="font-mono text-[11px] text-freq-neon">
            {progress.phase === 'reading'
              ? `Reading ${progress.done} of ${progress.total} files…`
              : `Analysing ${progressDone} of ${progress.total}${progress.title ? ` · ${progress.title}` : ''}…`}
          </p>
          <div className="mt-1 h-1 w-full overflow-hidden rounded bg-black">
            <div className="h-full bg-freq-neon" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
      )}

      {api.tracks.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search library</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, artist or folder"
              className="w-full rounded border border-tw-border bg-black/50 px-2.5 py-2 text-xs text-tw-text placeholder:text-tw-muted focus:border-freq-neon focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-tw-muted">
            <span>Sort</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as LibrarySort)}
              className="rounded border border-tw-border bg-tw-card px-2 py-2 text-xs text-tw-text"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {!api.ready ? (
        <p className="text-[11px] text-tw-muted">Opening the library…</p>
      ) : api.tracks.length === 0 ? (
        <p className="rounded border border-dashed border-tw-border px-3 py-4 text-center text-xs text-tw-muted">
          No tracks yet. Import a folder or drop audio files here. Then wait for the line to finish and load a deck.
        </p>
      ) : visible.length === 0 ? (
        <p className="rounded border border-dashed border-tw-border px-3 py-3 text-center text-xs text-tw-muted">
          No tracks match “{query}”.
        </p>
      ) : (
        <ul className="freq-edge-fade max-h-[420px] divide-y divide-tw-border/60 overflow-y-auto pr-0.5 lg:max-h-[360px]">
          {visible.map((track) => {
            const analysing = !track.analysed && api.analysisSupported;
            const bpmText = track.bpm ? `${track.bpm.toFixed(1)} BPM` : analysing ? 'BPM …' : 'No BPM';
            const keyText = track.key ? `${track.key}${track.keyName ? ` ${track.keyName}` : ''}` : analysing ? 'Key …' : 'No key';
            const loud = formatLoudness(track.loudnessDb);
            return (
              <li key={track.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                {track.artwork && (
                  <img
                    src={track.artwork}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded border border-tw-border bg-black object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{track.title}</p>
                  <p className="truncate text-[11px] text-tw-muted">
                    {track.artist || 'Unknown artist'}
                    {track.folderPath ? ` · ${track.folderPath}` : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-tw-muted">
                    <span>{track.duration > 0 ? formatTime(track.duration) : '–:––'}</span>
                    <span className="text-freq-neon">{bpmText}</span>
                    <span className={track.key ? 'text-freq-neon' : ''}>{keyText}</span>
                    {loud && <span>{loud}</span>}
                    <span>{formatBytes(track.size)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                  <button
                    type="button"
                    className="freq-btn border-freq-neon/60 px-2.5 py-2 text-[11px] text-freq-neon"
                    onClick={() => onLoad('A', track)}
                    title={`Load ${track.title} into deck A`}
                  >
                    Load A
                  </button>
                  <button
                    type="button"
                    className="freq-btn border-freq-neon/60 px-2.5 py-2 text-[11px] text-freq-neon"
                    onClick={() => onLoad('B', track)}
                    title={`Load ${track.title} into deck B`}
                  >
                    Load B
                  </button>
                  <button
                    type="button"
                    className="freq-btn px-2.5 py-2 text-[11px] text-tw-muted"
                    onClick={() => onRemove(track.id)}
                    title={`Remove ${track.title} from the library`}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default DeskLibraryPanel;
