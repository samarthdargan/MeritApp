import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/globals.css';
import { ReaderApp } from './ReaderApp';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ReaderApp />
  </React.StrictMode>,
);
