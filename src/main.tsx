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


createRoot(document.getElementById("root")!).render(<App />);
