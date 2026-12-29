import React, { useEffect, useState } from 'react';
import {
  Clock,
  Disc3,
  Heart,
  Headphones,
  Music2,
  Radio,
  Star,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Station } from '../types';
import type { DeckBreakdown, LiveBreakdown } from '../shared/liveBreakdown';
import { formatClock } from '../shared/liveBreakdown';
import type { StationStats } from '../services/socialService';
import { timeAgo } from '../services/socialService';

interface StudioBreakdownPanelProps {
  station: Station;
  stats: StationStats | null;
  listenerOnAir: boolean;
  following: boolean;
  ratingBusy: boolean;
  onRate: (rating: number) => void;
  onToggleFollow: () => void;
}

const deckElapsed = (deck: DeckBreakdown, breakdown: LiveBreakdown | null, clock: number): { elapsed: number; left: number } => {
  let elapsed = Math.max(0, Number(deck.elapsedSec) || 0);
  if (deck.playing && breakdown?.updatedAt) {
    const updated = Date.parse(breakdown.updatedAt);
    if (Number.isFinite(updated) && updated > 1_000_000_000_000) {
      const drift = Math.max(0, Math.min((clock - updated) / 1000, 30));
      elapsed += drift;
    }
  }
  if (deck.durationSec > 0) elapsed = Math.min(elapsed, deck.durationSec);
  return { elapsed, left: Math.max(0, (deck.durationSec || 0) - elapsed) };
};

const DeckCard: React.FC<{ label: string; deck: DeckBreakdown; breakdown: LiveBreakdown | null; clock: number; accent: string }> = ({
  label,
  deck,
  breakdown,
  clock,
  accent,
}) => {
  const empty = !deck.title;
  const { elapsed, left } = deckElapsed(deck, breakdown, clock);
  const progress = deck.durationSec > 0 ? Math.min(100, Math.max(0, (elapsed / deck.durationSec) * 100)) : 0;
  return (
    <div className={`rounded-2xl border p-4 ${deck.playing ? 'border-freq-neon/50 bg-freq-neon/[0.06]' : 'border-white/10 bg-black/30'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.18em] ${accent}`}>
          <Disc3 className="h-3.5 w-3.5" /> {label}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wide ${
            deck.playing
              ? 'bg-tw-live/20 text-[#f0b8b8]'
              : empty
                ? 'bg-white/5 text-tw-muted'
                : 'bg-white/10 text-tw-text'
          }`}
        >
          {deck.playing ? 'Playing' : empty ? 'Empty' : 'Paused'}
        </span>
      </div>
      <p className="mt-2.5 truncate text-[15px] font-extrabold text-white" title={deck.title || 'Empty deck'}>
        {empty ? 'Empty deck' : deck.title}
      </p>
      <p className="truncate text-xs text-tw-muted">{empty ? 'Load a track on this deck in Studio.' : deck.artist || 'Unknown artist'}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all duration-500 ${deck.playing ? 'bg-freq-neon' : 'bg-white/30'}`}
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between font-mono text-[11px] font-bold">
        <span className="text-freq-neon">{formatClock(elapsed)}</span>
        <span className="text-tw-muted">-{formatClock(left)}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className="rounded-md border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10.5px] font-bold text-tw-text">
          {deck.bpm ? `${Number(deck.bpm).toFixed(Number(deck.bpm) % 1 === 0 ? 0 : 1)} BPM` : 'BPM not set'}
        </span>
        <span className="rounded-md border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10.5px] font-bold text-tw-text">
          {deck.key || 'Key not set'}
        </span>
      </div>
    </div>
  );
};

/** Live Studio breakdown + last songs, rating, peak, start time and followers on the About tab. */
const StudioBreakdownPanel: React.FC<StudioBreakdownPanelProps> = ({
  station,
  stats,
  listenerOnAir,
  following,
  ratingBusy,
  onRate,
  onToggleFollow,
}) => {
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const breakdown: LiveBreakdown | null =
    stats?.station?.liveBreakdown ?? station.liveBreakdown ?? null;
  const reportedAt = breakdown?.updatedAt ? Date.parse(breakdown.updatedAt) : 0;
  const fallbackAt = stats?.station?.updatedAt ? Date.parse(stats.station.updatedAt) : 0;
  const updatedMs = reportedAt > 1_000_000_000_000 ? reportedAt : fallbackAt;
  const hasContent = Boolean(
    breakdown &&
      (breakdown.listenNow || breakdown.controller || breakdown.decks?.A?.title || breakdown.decks?.B?.title),
  );
  const hasReport = Boolean(breakdown && hasContent && updatedMs > 1_000_000_000_000);
  const stale = !hasReport || clock - updatedMs > 20_000;
  const live = listenerOnAir || station.isLive || Boolean(stats?.station?.isLive);

  const djName = breakdown?.djName?.trim() || stats?.station?.hostName || stats?.station?.host || station.host || station.name || 'On air';
  const controller = breakdown?.controller?.trim() || '';
  const connected = Boolean(breakdown?.controllerConnected);
  const listenNow = breakdown?.listenNow?.trim() || station.currentTrack || stats?.station?.currentTrack || '';
  const deckA: DeckBreakdown = breakdown?.decks?.A ?? { title: '', artist: '', playing: false, elapsedSec: 0, durationSec: 0, timeLeftSec: 0, bpm: 0, key: '' };
  const deckB: DeckBreakdown = breakdown?.decks?.B ?? { title: '', artist: '', playing: false, elapsedSec: 0, durationSec: 0, timeLeftSec: 0, bpm: 0, key: '' };

  const rating = stats?.rating ?? { average: 0, count: 0, myRating: null };
  const myRating = rating.myRating ?? 0;
  const followers = stats?.followers;
  const peak = Math.max(Number(stats?.station?.peakListeners) || 0, Number(stats?.listeners) || 0);
  const startedAtRaw = stats?.station?.showStartedAt || breakdown?.showStartedAt || null;
  const startedMs = startedAtRaw ? Date.parse(startedAtRaw) : NaN;
  const startedLabel = Number.isFinite(startedMs)
    ? new Date(startedMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const showMinutes = Number.isFinite(startedMs) ? Math.max(0, Math.floor((clock - startedMs) / 60_000)) : 0;
  const recent = (stats?.recent ?? []).slice(0, 5);

  return (
    <div className="space-y-5">
      <section className="freq-glass overflow-hidden rounded-2xl lg:rounded-3xl" aria-label="Live Studio breakdown">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 lg:px-6">
          <div>
            <p className="flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
              <Radio className="h-3.5 w-3.5" /> Studio live breakdown
            </p>
            <h2 className="mt-1 text-lg font-black tracking-tight text-white lg:text-xl">
              {live ? 'What is happening in the studio right now' : 'Studio breakdown'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[11px] font-bold text-tw-text">
              <i className={`h-2 w-2 rounded-full ${live ? 'bg-tw-live' : 'bg-white/30'}`} /> {live ? 'LIVE' : 'Off air'}
            </span>
            {live && hasReport && (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${stale ? 'bg-yellow-500/10 text-yellow-200' : 'bg-freq-neon/10 text-freq-neon'}`}>
                {stale ? 'Updating…' : 'Live from Studio'}
              </span>
            )}
          </div>
        </div>

        {!live ? (
          <div className="px-4 py-8 text-center lg:px-6">
            <p className="text-sm font-bold text-white">Studio is off air.</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-tw-muted">
              The live breakdown (controller, DJ, both decks and playing times) appears here when the host goes live from FREQ Studio.
            </p>
          </div>
        ) : !hasReport ? (
          <div className="px-4 py-8 text-center lg:px-6">
            <p className="text-sm font-bold text-white">Waiting for Studio to report…</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-tw-muted">
              The station is live. Deck details refresh automatically every few seconds.
            </p>
          </div>
        ) : (
          <div className="space-y-5 p-4 lg:p-6">
            {/* Top live row: listen now, DJ, controller */}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-freq-neon/30 bg-freq-neon/[0.07] p-4 md:col-span-2">
                <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-freq-neon">
                  <Headphones className="h-3.5 w-3.5" /> Listeners hear now
                </p>
                <p className="mt-1.5 truncate text-base font-black text-white lg:text-lg" title={listenNow || 'Nothing reported'}>
                  {listenNow || 'Nothing playing reported'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  <span className="flex items-center gap-1.5 text-tw-muted">
                    DJ / Host <b className="font-extrabold text-white">{djName}</b>
                  </span>
                  <span className="flex items-center gap-1.5 text-tw-muted">
                    {connected ? (
                      <Wifi className="h-3.5 w-3.5 text-freq-neon" />
                    ) : (
                      <WifiOff className="h-3.5 w-3.5 text-tw-muted" />
                    )}
                    <span>
                      {(breakdown?.controller || 'Controller').trim()} ·{' '}
                      <b className={connected ? 'text-freq-neon' : 'text-tw-muted'}>
                        {connected ? 'Connected' : 'Not connected'}
                      </b>
                    </span>
                  </span>
                </div>
                {!controller && (
                  <p className="mt-2 text-[11px] text-tw-muted">No controller name reported yet.</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-tw-muted">
                    <Users className="h-3.5 w-3.5 text-freq-neon" /> Peak listeners
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-black text-white">{peak}</p>
                  <p className="text-[10.5px] text-tw-muted">this show</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-tw-muted">
                    <Heart className="h-3.5 w-3.5 text-freq-neon" /> Followers
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-black text-white">{followers === undefined ? 'Not yet' : followers}</p>
                  <button
                    type="button"
                    onClick={onToggleFollow}
                    aria-pressed={following}
                    className={`mt-1 text-[11px] font-bold hover:underline ${following ? 'text-freq-neon' : 'text-tw-muted hover:text-white'}`}
                  >
                    {following ? 'Following' : 'Follow'}
                  </button>
                </div>
                <div className="col-span-2 rounded-2xl border border-white/10 bg-black/30 p-3.5">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-tw-muted">
                    <Clock className="h-3.5 w-3.5 text-freq-neon" /> Show started
                  </p>
                  <p className="mt-1 font-mono text-base font-black text-white">
                    {startedLabel || 'Not yet'}
                    {startedLabel && live && <span className="ml-2 text-[11px] font-bold text-tw-muted">on air {showMinutes} min</span>}
                  </p>
                </div>
              </div>
            </div>

            {/* Deck A and Deck B */}
            <div className="grid gap-3 md:grid-cols-2">
              <DeckCard label="Deck A" deck={deckA} breakdown={breakdown} clock={clock} accent="text-[#adc899]" />
              <DeckCard label="Deck B" deck={deckB} breakdown={breakdown} clock={clock} accent="text-[#8fae7b]" />
            </div>
            <p className="text-right text-[10.5px] font-semibold text-tw-muted">
              {stale ? 'Studio signal is catching up…' : `Updated ${timeAgo(new Date(updatedMs).toISOString())}`}
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        {/* Last 5 songs */}
        <section className="freq-glass rounded-2xl p-4 lg:rounded-3xl lg:p-6" aria-label="Last 5 songs played">
          <div className="mb-3 flex items-end justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
                <Music2 className="h-3.5 w-3.5" /> Last 5 songs
              </p>
              <h2 className="mt-1 text-lg font-black tracking-tight text-white">Recently played on this channel</h2>
            </div>
          </div>
          {recent.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/15 bg-black/25 px-4 py-5 text-sm text-tw-muted">
              No songs played yet. The last five tracks show up here as Studio plays them.
            </p>
          ) : (
            <ol className="divide-y divide-white/10">
              {recent.map((play, index) => (
                <li key={play.id || `${play.fullTitle}-${index}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/50 font-mono text-[11px] font-bold text-freq-neon ring-1 ring-white/10">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-white">{play.title || play.fullTitle}</span>
                    <span className="block truncate text-xs text-tw-muted">{play.artist || 'Unknown artist'}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-tw-muted">{timeAgo(play.playedAt)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Rating */}
        <section className="freq-glass rounded-2xl p-4 lg:rounded-3xl lg:p-6" aria-label="Rate this show">
          <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
            <Star className="h-3.5 w-3.5" /> DJ / show rating
          </p>
          <div className="mt-3 flex items-end gap-3">
            <p className="font-mono text-4xl font-black leading-none text-white">
              {rating.count > 0 ? rating.average.toFixed(1) : 'No ratings'} 
            </p>
            <div className="pb-0.5">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => onRate(star)}
                    aria-label={`Rate ${star} out of 5 stars`}
                    aria-pressed={myRating === star}
                    className="rounded p-0.5 transition hover:scale-110 disabled:opacity-50"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        star <= (myRating || Math.round(rating.average))
                          ? myRating >= star || (!myRating && rating.count > 0 && star <= Math.round(rating.average))
                            ? 'fill-freq-neon text-freq-neon'
                            : 'text-freq-neon'
                          : 'text-white/25'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-tw-muted">
                {rating.count > 0 ? `${rating.average.toFixed(1)} from ${rating.count} ${rating.count === 1 ? 'rating' : 'ratings'}` : 'No ratings yet'}
                {myRating ? ` · your vote: ${myRating}/5` : ''}
              </p>
            </div>
          </div>
          <p className="mt-4 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-xs leading-relaxed text-tw-muted">
            {myRating
              ? 'Tap a different star to change your rating. One rating per listener.'
              : 'Tap a star to rate this DJ and show. One rating per listener.'}
          </p>
        </section>
      </div>
    </div>
  );
};

export default StudioBreakdownPanel;
