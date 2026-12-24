import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Laptop, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  HOSTING_CHROMEBOOK_URL,
  HOSTING_WINDOWS_URL,
  hostingStatusLabel,
  type HostingStatus,
} from '../shared/hosting';
import * as hostingService from '../services/hostingService';

const statusTone: Record<HostingStatus, string> = {
  not_requested: 'border-tw-border text-tw-muted',
  pending: 'border-freq-neon/40 bg-freq-neon/10 text-freq-neon',
  approved: 'border-freq-neon/60 bg-freq-neon/15 text-freq-neon',
  declined: 'border-tw-border text-tw-muted',
};

/** Hosting section in Settings: request once, then see the studio downloads when approved. */
const HostingPanel: React.FC = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<HostingStatus | null>(null);
  const [requestedAt, setRequestedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState('');

  const loadStatus = useCallback(async (showLoading = false) => {
    if (!user?.id) return;
    if (showLoading) setLoading(true);
    try {
      const next = await hostingService.loadHostingStatus();
      setStatus(next.status);
      setRequestedAt(next.request?.requestedAt ?? null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load hosting status.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadStatus(true);
    const onFocus = () => void loadStatus(false);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadStatus]);

  const onRequest = async () => {
    if (requesting || status !== 'not_requested') return;
    setRequesting(true);
    setError('');
    try {
      const next = await hostingService.requestHosting();
      setStatus(next.status);
      setRequestedAt(next.request?.requestedAt ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the request. Try again.');
      await loadStatus(false);
    } finally {
      setRequesting(false);
    }
  };

  const shown: HostingStatus = status ?? 'not_requested';

  return (
    <section
      aria-labelledby="hosting-heading"
      data-testid="hosting-section"
      className="mb-6 rounded-xl border border-freq-neon/25 bg-black/40 p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="hosting-heading" className="text-xl font-black tracking-tight text-white">Hosting</h2>
        {!loading && (
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${statusTone[shown]}`}>
            {hostingStatusLabel(shown)}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-tw-muted">Checking your hosting status…</p>
      ) : (
        <>
          {shown === 'approved' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <a
                  href={HOSTING_WINDOWS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-freq-neon px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110"
                >
                  <Download className="h-4 w-4" /> Download FREQ Studio for Windows
                </a>
                <a
                  href={HOSTING_CHROMEBOOK_URL}
                  className="inline-flex items-center gap-2 rounded-lg border border-freq-neon/50 bg-freq-neon/10 px-4 py-2.5 text-sm font-bold text-freq-neon transition hover:bg-freq-neon/20"
                >
                  <Laptop className="h-4 w-4" /> Get FREQ Studio for Chromebook
                </a>
              </div>
              <p className="flex items-center gap-2 text-sm font-semibold text-tw-text">
                <CheckCircle2 className="h-4 w-4 text-freq-neon" /> Go on air from the app, never from here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-tw-text">Hosting runs in the FREQ Studio apps on a laptop. Ask once and our staff will review it.</p>
              {shown === 'declined' ? (
                <p className="text-sm text-tw-muted">Your hosting request was declined. You can keep listening and using FREQ.</p>
              ) : (
                <button
                  type="button"
                  onClick={() => void onRequest()}
                  disabled={requesting || shown === 'pending'}
                  aria-disabled={requesting || shown === 'pending'}
                  className="inline-flex items-center gap-2 rounded-lg bg-freq-neon px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-tw-border disabled:text-tw-muted"
                >
                  {shown === 'pending' ? <CheckCircle2 className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {shown === 'pending' ? 'Request sent. We will review it.' : requesting ? 'Sending…' : 'Request to host'}
                </button>
              )}
              {shown === 'pending' && (
                <p className="text-xs text-tw-muted">
                  {requestedAt ? `Asked on ${new Date(requestedAt).toLocaleDateString()}. ` : ''}
                  You only need to ask once.
                </p>
              )}
            </div>
          )}
          {error && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#d6bcbc]" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => void loadStatus(true)} className="font-bold underline">
                Try again
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default HostingPanel;
