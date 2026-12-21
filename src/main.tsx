import React from 'react';
import { createRoot } from 'react-dom/client';
import { inject } from '@vercel/analytics';
import { initAnalytics } from '@/lib/analytics';
import { scrubUrls } from '@/lib/scrubUrls';
import App from './App.tsx';
import './index.css';

// Sign-in links put session tokens in the address.
inject({ beforeSend: scrubUrls });
initAnalytics();

// After a deploy, a page left open asks for files that no longer exist. Loading
// the page again gets the new ones. Only once a minute, so it can't loop.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'echo:reloaded-for-update';
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < 60_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);
