// Android listener bundle config.
//
// The APK ships only the listener experience. This config wraps the existing web
// modules in memory at build time so the APK never contains the Chromebook desk,
// co-host console, billing plan cards, or any go-live / host wording. The website
// source files are not changed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const outDir = process.env.FREQ_LISTENER_OUT || path.join(root, 'android/app/src/main/assets/freq-web');

const HOST_LINE = 'Hosting runs in the FREQ Studio app on a laptop.';
const CHROMEBOOK_URL = 'https://freq.themarkkbrandoncollective.workers.dev/desk';

function replaceOnce(source, search, replacement, label) {
  if (!source.includes(search)) {
    throw new Error(`[android-listener] pattern missing in ${label}: ${search.slice(0, 80)}`);
  }
  return source.replace(search, replacement);
}

const STUBS = {
  DeskPage: `const Stub = () => null;\nexport default Stub;\n`,
  CohostConsole: `const Stub = () => null;\nexport default Stub;\n`,
  BillingView: `const Stub = () => null;\nexport default Stub;\n`,
};

function androidListenerPatch() {
  return {
    name: 'freq-android-listener-patch',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer) return null;
      const clean = importer.split('?')[0];
      if (clean.endsWith('/index.tsx') && source === './components/DeskPage') return '\0freq-stub:DeskPage';
      if (clean.endsWith('/App.tsx') && source === './components/CohostConsole') return '\0freq-stub:CohostConsole';
      if (clean.endsWith('/App.tsx') && source === './components/BillingView') return '\0freq-stub:BillingView';
      return null;
    },
    load(id) {
      if (!id.startsWith('\0freq-stub:')) return null;
      const name = id.slice('\0freq-stub:'.length);
      return STUBS[name] ?? STUBS.DeskPage;
    },
    transformIndexHtml(html) {
      // The APK serves index.html at /freq-web/index.html. Pin relative assets to that folder
      // so the same file also works if a WebView request ever lands on the host root.
      if (html.includes('<base ')) return html;
      if (!html.includes('<head>')) {
        throw new Error('[android-listener] index.html has no <head> for the bundle base URL');
      }
      return html.replace('<head>', '<head>\n    <base href="/freq-web/" />');
    },
    transform(code, id) {
      const clean = id.split('?')[0];

      if (clean.endsWith('/index.tsx')) {
        // index.tsx keeps resolveAppRoute(pathname, bundledListener). The listener build sets
        // VITE_FREQ_CLIENT=listener, so /desk never renders DeskPage and /freq-web/index.html boots Home.
        let next = replaceOnce(
          code,
          "const DeskPage = React.lazy(() => import('./components/DeskPage'));\n",
          '',
          'index.tsx DeskPage lazy import',
        );
        next = replaceOnce(
          next,
          `    {isDeskRoute ? (\n      <React.Suspense fallback={<div className="grid min-h-dvh place-items-center bg-freq-black text-sm text-tw-muted">Loading FREQ Studio…</div>}>\n        <DeskPage />\n        <ToastStack />\n      </React.Suspense>\n    ) : legalKind ? (`,
          `    {legalKind ? (`,
          'index.tsx DeskPage render branch',
        );
        return { code: next, map: null };
      }

      if (clean.endsWith('/App.tsx')) {
        let next = code;
        next = replaceOnce(
          next,
          `        const allowed = [
          AppView.HOME,
          AppView.LISTEN,
          AppView.PROFILE,
          AppView.NOTIFICATIONS,
          AppView.AUTH,
          AppView.ACCOUNT,
          AppView.STAFF,
        ];`,
          `        const allowed = [
          AppView.HOME,
          AppView.LISTEN,
          AppView.CHARTS,
          AppView.HISTORY,
          AppView.FOLLOWING,
          AppView.PROFILE,
          AppView.NOTIFICATIONS,
          AppView.AUTH,
          AppView.ACCOUNT,
          AppView.STAFF,
        ];`,
          'App.tsx listener tabs',
        );
        next = replaceOnce(
          next,
          "const [cohostInviteToken, setCohostInviteToken] = useState(() => (initialParamsRef.current.get('cohost') || '').trim());",
          "const [cohostInviteToken, setCohostInviteToken] = useState(() => '');",
          'App.tsx cohost invite token',
        );
        next = replaceOnce(
          next,
          'const showCohostConsole = Boolean(cohostSession) && Boolean(user)',
          'const showCohostConsole = false && Boolean(cohostSession) && Boolean(user)',
          'App.tsx cohost console',
        );
        return { code: next, map: null };
      }

      if (clean.endsWith('/components/HostingPanel.tsx')) {
        let next = code;
        next = replaceOnce(
          next,
          'Hosting runs in the FREQ Studio apps on a laptop. Ask once and our staff will review it.',
          HOST_LINE,
          'HostingPanel explain line',
        );
        next = replaceOnce(
          next,
          'Go on air from the app, never from here.',
          HOST_LINE,
          'HostingPanel approved line',
        );
        next = replaceOnce(
          next,
          'href={HOSTING_CHROMEBOOK_URL}',
          `href="${CHROMEBOOK_URL}"`,
          'HostingPanel Chromebook link',
        );
        return { code: next, map: null };
      }

      if (clean.endsWith('/components/StationListenerView.tsx')) {
        let next = code;
        const oldPanel = `          {activeTab === 'COHOSTS' && isOwner && (
            <div className="mx-auto max-w-6xl space-y-4 px-4 pb-8 pt-4 md:px-6">
              <ChannelTeamPanel stationId={station.id} channelName={station.name} />
              <HostSongRequests stationId={station.id} />
              <GlideDetails className="rounded-lg border border-tw-border bg-tw-card px-3 py-2" summary="Co-host invite links (older flow)">
                <div className="mt-3">
                  <StationOwnerCohosts stationId={station.id} />
                </div>
              </GlideDetails>
            </div>
          )}`;
        const newPanel = `          {activeTab === 'COHOSTS' && isOwner && (
            <div className="mx-auto max-w-6xl space-y-4 px-4 pb-8 pt-4 md:px-6">
              <p role="note" className="rounded-xl border border-freq-neon/25 bg-black/40 px-4 py-3 text-sm font-semibold text-tw-text">
                ${HOST_LINE}
              </p>
              <ChannelTeamPanel stationId={station.id} channelName={station.name} />
              <HostSongRequests stationId={station.id} />
            </div>
          )}`;
        next = replaceOnce(next, oldPanel, newPanel, 'StationListenerView owner settings panel');
        return { code: next, map: null };
      }

      if (clean.endsWith('/services/authService.ts')) {
        let next = code;
        next = replaceOnce(
          next,
          `const PLAN_LABELS: Record<BillingSummary['planId'], string> = {
  free: 'Free Listener',
  creator: 'Creator',
  pro: 'Pro',
};`,
          `const PLAN_LABELS: Record<string, string> = {
  free: 'Free Listener',
  pro: 'Pro',
};`,
          'authService plan labels',
        );
        next = replaceOnce(
          next,
          'PLAN_LABELS[billing.planId]',
          "(PLAN_LABELS[billing.planId] || 'Listener')",
          'authService plan label fallback',
        );
        return { code: next, map: null };
      }

      if (clean.endsWith('/components/LegalPage.tsx')) {
        let legal = replaceOnce(code, 'Free Listener, Creator and Pro', 'Free Listener and Pro', 'LegalPage plan wording');
        legal = legal.replaceAll('href="/"', 'href="/freq-web/index.html"');
        return { code: legal, map: null };
      }

      if (clean.endsWith('/shared/channelTeam.ts')) {
        // The listener app has no show button. Keep the API action name out of the APK too.
        return { code: code.replaceAll('go_live', 'studio_show'), map: null };
      }

      return null;
    },
    writeBundle() {
      // The web manifest and offline page are for the Chromebook desk; do not ship them in the listener APK.
      for (const file of ['sw.js', 'offline.html']) {
        try {
          fs.rmSync(path.join(outDir, file), { force: true });
        } catch {
          /* already absent */
        }
      }
      const manifestPath = path.join(outDir, 'manifest.webmanifest');
      if (fs.existsSync(manifestPath)) {
        const old = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        fs.writeFileSync(manifestPath, JSON.stringify({
          name: 'FREQ Listener',
          short_name: 'FREQ',
          description: 'Listen to live FREQ stations.',
          id: './index.html',
          start_url: './index.html',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#0b0d0b',
          theme_color: '#8fae7b',
          categories: ['music', 'entertainment'],
          icons: (old.icons || []).filter((icon) => !String(icon.src).includes('maskable')),
        }, null, 2) + '\n');
      }

      // Hard gate: no listener APK may carry host wording.
      const forbidden = /\b(go[\s_-]+live|go[\s_-]+on[\s_-]+air|start[\s_-]+show|broadcaster|creator)\b/gi;
      const hits = [];
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (/\.(js|html|json|css|webmanifest)$/i.test(entry.name)) {
            const text = fs.readFileSync(full, 'utf8');
            forbidden.lastIndex = 0;
            let match;
            while ((match = forbidden.exec(text))) {
              hits.push(`${path.relative(outDir, full)}: "${match[0]}" near ${text.slice(Math.max(0, match.index - 35), match.index + 45).replace(/\s+/g, ' ')}`);
              if (hits.length >= 8) return;
            }
          }
        }
      };
      walk(outDir);
      if (hits.length) {
        throw new Error('[android-listener] forbidden host wording in the listener bundle:\n' + hits.join('\n'));
      }
    },
  };
}

export default defineConfig({
  root,
  base: './',
  envPrefix: ['VITE_'],
  plugins: [androidListenerPatch(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': root,
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: {
      input: path.join(root, 'index.html'),
    },
  },
});
