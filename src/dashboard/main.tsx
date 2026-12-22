import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/globals.css';
import { DashboardApp } from './DashboardApp';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DashboardApp />
  </React.StrictMode>,
);
