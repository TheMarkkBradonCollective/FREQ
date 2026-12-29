import React from 'react';
import { BarChart3, Headphones, Radio, Users } from 'lucide-react';
import type { Station } from '../types';
import FreqMark from './FreqMark';
import { compact } from '../lib/format';

interface Props {
  stations: Station[];
  onEnter: () => void;
  onSignUp: () => void;
  onSignIn: () => void;
}

/** Public landing page: black and faded green, music first, real live stations. */
const SiteLanding: React.FC<Props> = ({ stations, onEnter, onSignUp, onSignIn }) => {
  const live = [...stations].filter((s) => s.isLive).sort((a, b) => b.listeners - a.listeners);
  const totalListeners = live.reduce((sum, s) => sum + s.listeners, 0);
  return (
    <div className="h-dvh overflow-y-auto bg-tw-bg text-tw-text">
      <header className="sticky top-0 z-30 border-b border-tw-border bg-freq-black/95">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center gap-3 px-5 lg:px-8">
          <FreqMark size={34} />
          <span className="text-[22px] font-black tracking-tighter text-white">FREQ</span>
          <span className="hidden text-[10px] font-bold uppercase tracking-[0.22em] text-freq-neon sm:block">Own the air</span>
          <nav className="ml-auto flex items-center gap-2">
            <button type="button" onClick={onSignIn} className="h-9 rounded-md px-3 text-sm font-bold text-tw-muted hover:text-white">Log in</button>
            <button type="button" onClick={onEnter} className="hidden h-9 rounded-md border border-tw-border px-3.5 text-sm font-bold text-tw-text hover:border-freq-neon sm:block">Listen now</button>
            <button type="button" onClick={onSignUp} className="h-9 rounded-md border border-freq-neon/60 px-4 text-sm font-bold text-freq-neon hover:bg-freq-neon/10">Join free</button>
          </nav>
        </div>
      </header>

      <main>
        <section className="border-b border-tw-border">
          <div className="mx-auto grid max-w-[1180px] gap-10 px-5 py-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:px-8 lg:py-20">
            <div>
              <p className="mb-4 flex items-center gap-2 text-xs font-bold text-freq-neon">
                {live.length > 0 && <i className="freq-live-dot" />}
                {live.length ? `${live.length} stations on air right now` : 'Live radio, built for everyone'}
              </p>
              <h1 className="max-w-2xl text-[42px] font-black leading-[1.02] tracking-tight text-white sm:text-[56px] lg:text-[64px]">
                Live radio,<br /><span className="text-freq-neon">your taste.</span>
              </h1>
              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-tw-muted sm:text-base">
                FREQ is live radio and a music profile in one place. Tune in to real stations, follow DJs, see what is playing across every channel, and keep your own listening history, charts and recent plays.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <button type="button" onClick={onEnter} className="freq-btn freq-btn-primary h-11 px-5 text-sm"><Headphones className="h-4 w-4" /> Open FREQ</button>
                <button type="button" onClick={onSignUp} className="freq-btn h-11 px-5 text-sm">Create a profile</button>
              </div>
              <div className="mt-8 flex flex-wrap gap-6 border-t border-tw-border pt-5 text-xs text-tw-muted">
                <span><b className="block font-mono text-xl text-white">{compact(totalListeners)}</b> listening right now</span>
                <span><b className="block font-mono text-xl text-white">{live.length}</b> live stations</span>
                <span><b className="block font-mono text-xl text-white">Free</b> to listen</span>
              </div>
            </div>

            <div className="freq-panel overflow-hidden">
              <div className="freq-panel-head">
                <h2 className="freq-panel-title flex items-center gap-2"><Radio className="h-4 w-4 text-freq-neon" /> Live now on FREQ</h2>
                <span className="freq-panel-note">real station catalog</span>
              </div>
              {live.length === 0 ? (
                <div className="p-6">
                  <p className="text-sm text-tw-muted">No station is live this minute. Open FREQ to see the catalog and recent stations.</p>
                  <button type="button" onClick={onEnter} className="freq-btn mt-4">Browse stations</button>
                </div>
              ) : (
                <ul className="divide-y divide-tw-border">
                  {live.slice(0, 5).map((station) => (
                    <li key={station.id} className="flex items-center gap-3 px-4 py-3">
                      <img src={station.avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold text-white">{station.name}</span>
                        <span className="block truncate text-[11.5px] text-tw-muted">{station.currentTrack || station.genre || `@${station.host}`}</span>
                      </span>
                      <span className="text-right font-mono text-[11px] text-freq-neon">{compact(station.listeners)}<span className="block text-[9px] font-bold uppercase tracking-wider text-tw-muted">listening</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-5 py-12 lg:px-8">
          <div className="freq-panel divide-y divide-tw-border">
            {[
              { icon: Radio, title: 'Live stations', body: 'Tune in to real stations from FREQ Studio. No video, no noise. Just live radio, chat and reactions.' },
              { icon: BarChart3, title: 'Charts from real plays', body: 'Most played tracks and artists come from real station play history, not a hand-picked list.' },
              { icon: Users, title: 'Your music profile', body: 'Follow stations, keep your listening history, and see your top artists and recent plays on your profile.' },
            ].map((item) => (
              <article key={item.title} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-freq-neon/12 text-freq-neon"><item.icon className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold text-white">{item.title}</h2>
                  <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-tw-muted">{item.body}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-tw-border">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-5 px-5 py-10 lg:px-8">
            <div>
              <FreqMark size={30} />
              <h2 className="mt-3 text-xl font-bold text-white">Black. Faded green. Music first.</h2>
              <p className="mt-1 text-sm text-tw-muted">The same look on the web, Android and FREQ Studio.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onEnter} className="freq-btn freq-btn-primary">Open the feed</button>
              <button type="button" onClick={onSignUp} className="freq-btn">Create a profile</button>
            </div>
          </div>
        </section>

        <footer className="border-t border-tw-border">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs font-bold text-tw-muted lg:px-8">
            <span>© {new Date().getFullYear()} The Markk Brandon Collective</span>
            <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-2">
              <a href="/privacy" className="hover:text-freq-neon">Privacy Policy</a>
              <a href="/terms" className="hover:text-freq-neon">Terms of Use</a>
              <a href="/cookies" className="hover:text-freq-neon">Cookie Policy</a>
            </nav>
          </div>
        </footer>
      </main>
    </div>
  );
};

export default SiteLanding;
