import React from 'react';
import type { UseDeskGoLive } from '../lib/useDeskGoLive.ts';
import type { CohostBridgeInfo } from '../lib/useDeskCohostBridge.ts';
import StationOwnerCohosts from './StationOwnerCohosts.tsx';

type Props = {
  api: UseDeskGoLive;
  bridgeInfo: CohostBridgeInfo;
};

const DeskLivePanel: React.FC<Props> = ({ api, bridgeInfo }) => {
  const live = api.state.phase === 'live';
  const connecting = api.state.phase === 'connecting';
  const dotClass = live ? 'bg-freq-neon' : connecting ? 'bg-freq-hot' : 'bg-tw-border';

  return (
    <section
      className="freq-panel mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[1500px] flex-col gap-3 p-4"
      aria-label="Go Live and co-hosts"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white">Go Live</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-tw-muted">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden="true" />
            <span className={live ? 'text-freq-neon' : ''}>{api.statusText || 'Off air'}</span>
            {live && api.selectedChannel && <span className="text-tw-muted">· {api.selectedChannel.name}</span>}
          </p>
        </div>
        {live && api.stationPage && (
          <a href={api.stationPage} target="_blank" rel="noreferrer" className="freq-btn px-3 py-2 text-xs">
            Open station page
          </a>
        )}
      </div>

      {api.supportMessage ? (
        <p className="border-l-2 border-freq-neon pl-2 text-[11px] leading-relaxed text-tw-text/85">{api.supportMessage}</p>
      ) : !api.signedIn ? (
        <p className="border-l-2 border-freq-neon pl-2 text-[11px] leading-relaxed text-tw-text/85">{api.notice}</p>
      ) : !api.authChecked ? (
        <p className="text-[11px] text-tw-muted">Checking your channels…</p>
      ) : api.channels.length === 0 ? (
        <p className="border-l-2 border-freq-neon pl-2 text-[11px] leading-relaxed text-tw-text/85">
          Your account has no channel yet. Open FREQ on this site, make a channel, then come back to go live from this desk.
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted sm:max-w-[320px]">
            Channel
            <select
              value={api.selectedChannelId}
              disabled={live || connecting}
              onChange={(event) => api.selectChannel(event.target.value)}
              className="rounded border border-tw-border bg-tw-card px-2 py-2 text-xs font-normal normal-case tracking-normal text-tw-text disabled:opacity-50"
            >
              {api.channels.map((channel, index) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name}
                  {channel.channelSlot > 1 ? ` (channel ${index + 1})` : ''}
                </option>
              ))}
            </select>
          </label>
          {live || connecting ? (
            <button
              type="button"
              onClick={() => void api.stop()}
              className="freq-btn border-freq-neon/60 px-4 py-2 text-xs font-bold text-freq-neon"
            >
              Stop show
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void api.goLive()}
              className="freq-btn freq-btn-primary px-4 py-2 text-xs font-bold"
            >
              Go Live
            </button>
          )}
          {api.state.error && <span className="text-[11px] text-freq-alert">{api.state.error}</span>}
        </div>
      )}

      {api.signedIn && api.selectedChannelId && (
        <p className="font-mono text-[11px] text-tw-muted">
          {bridgeInfo.studioOnline
            ? `Co-host bridge online · ${bridgeInfo.activeCohosts} active ${bridgeInfo.activeCohosts === 1 ? 'co-host' : 'co-hosts'}`
            : 'Co-host bridge waiting for the first update…'}
        </p>
      )}

      {api.signedIn && api.selectedChannelId && (
        <details className="rounded-lg border border-tw-border bg-black/30 px-3 py-2">
          <summary className="cursor-pointer text-xs font-bold text-tw-text">Co-hosts &amp; invite links</summary>
          <p className="mt-2 text-[11px] leading-relaxed text-tw-muted">
            Invite a Co-host or Producer from another browser or phone. Invites last 24 hours, work once by default, and can be revoked at any time. The invited person opens the link, signs in with their own FREQ account, and controls this desk live.
          </p>
          <div className="mt-3">
            <StationOwnerCohosts stationId={api.selectedChannelId} />
          </div>
        </details>
      )}
    </section>
  );
};

export default DeskLivePanel;
