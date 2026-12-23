import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import App from './App';
import DeskPage from './components/DeskPage';
import { AuthProvider } from './context/AuthContext';
import { installFreqTheme } from './shared/freqTheme';
import { registerFreqServiceWorker } from './lib/pwa';

installFreqTheme();
registerFreqServiceWorker();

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
