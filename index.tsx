import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import App from './App';
import DeskPage from './components/DeskPage';
import { AuthProvider } from './context/AuthContext';
import { installFreqTheme } from './shared/freqTheme';
import { registerFreqServiceWorker } from './lib/pwa';
import { isBundledListener } from './lib/clientMode';

installFreqTheme();
registerFreqServiceWorker();
// Scoped polish for the Android listener app only; the website keeps its own look.
if (isBundledListener()) document.documentElement.classList.add('freq-listener');

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

// /desk is a standalone browser DJ desk: no account, no network needed.
const isDeskRoute = /\/desk\/?$/i.test(window.location.pathname);

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {isDeskRoute ? (
      <DeskPage />
    ) : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </React.StrictMode>,
);
