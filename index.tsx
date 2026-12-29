import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import App from './App';
import DeskPage from './components/DeskPage';
import LegalPage, { type LegalKind } from './components/LegalPage';
import ToastStack from './components/ToastStack';
import FreqMark from './components/FreqMark';
import { AuthProvider } from './context/AuthContext';
import { installFreqTheme } from './shared/freqTheme';
import { initInstallPromptCapture, registerFreqServiceWorker } from './lib/pwa';
import { isBundledListener } from './lib/clientMode';
import { installCraft } from './lib/craft';

installFreqTheme();
initInstallPromptCapture();
registerFreqServiceWorker();
installCraft();
// Scoped polish for the Android listener app only; the website keeps its own look.
if (isBundledListener()) document.documentElement.classList.add('freq-listener');

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
// /desk is the installable FREQ Studio DJ/host desk for Chromebook: no account, no network needed.
const isDeskRoute = cleanPath === '/desk';
const isKnownAppRoute = cleanPath === '/' || cleanPath === '/index.html';
const legalKind: LegalKind | null = cleanPath === '/privacy'
  ? 'privacy'
  : cleanPath === '/terms'
    ? 'terms'
    : cleanPath === '/cookies'
      ? 'cookies'
      : null;
const isNotFoundRoute = !isDeskRoute && !isKnownAppRoute && !legalKind;

const NotFoundPage: React.FC = () => (
  <div className="flex min-h-screen flex-col items-center justify-center bg-freq-black px-6 text-center text-white">
    <div className="mb-5 grid h-20 w-20 place-items-center rounded-2xl border border-tw-border bg-tw-card">
      <FreqMark size={56} />
    </div>
    <p className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-freq-neon">Off the air</p>
    <h1 className="mt-2 text-4xl font-black tracking-tighter">404</h1>
    <p className="mt-3 max-w-sm text-sm leading-relaxed text-tw-muted">
      This page is not on the air. Check the link, or head back to FREQ.
    </p>
    <a href="/" className="mt-6 inline-flex h-11 items-center rounded-full bg-freq-neon px-6 text-sm font-black text-black hover:bg-freq-neon-hot">
      Back to FREQ
    </a>
  </div>
);

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {isDeskRoute ? (
      <>
        <DeskPage />
        <ToastStack />
      </>
    ) : legalKind ? (
      <LegalPage kind={legalKind} />
    ) : isNotFoundRoute ? (
      <NotFoundPage />
    ) : (
      <AuthProvider>
        <App />
        <ToastStack />
      </AuthProvider>
    )}
  </React.StrictMode>,
);
