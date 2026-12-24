import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './tokens.css';
import './styles.css';
import './freq-theme.css';
import './ui-system.css';
import './screens.css';
import './dj-pro.css';
import './merge-144.css';
import './controller-145.css';
import './speed-146.css';
import './production-147.css';
import './channels.css';
import './cohost.css';
import './desk-148.css';
import './dj-lights.css';
import './team-1414.css';
import './audio-routing.css';
import { initPerfMode, isLiteMode, PERF_EVENT } from './perf';
import { initLights } from './dj/lights';
import { setAnalysisLiteMode } from './dj/trackAnalysis';
import { installFreqTheme } from '../../shared/freqTheme';

installFreqTheme();

initPerfMode();
initLights();
setAnalysisLiteMode(isLiteMode());
window.addEventListener(PERF_EVENT, () => setAnalysisLiteMode(isLiteMode()));

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
