import React from 'react';
import { createRoot } from 'react-dom/client';
import DjApp from './DjApp';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DjApp />
  </React.StrictMode>,
);
