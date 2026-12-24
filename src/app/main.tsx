import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/assistant/hebrew-400.css';
import '@fontsource/assistant/hebrew-600.css';
import '@fontsource/assistant/hebrew-700.css';
import '@fontsource/assistant/latin-400.css';
import '@fontsource/assistant/latin-600.css';
import '@fontsource/assistant/latin-700.css';
import './app.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// עבודה בלי אינטרנט: רק כשהתוכנה מוגשת מאתר, לא בקובץ יחיד
if (import.meta.env.PROD && !import.meta.env.VITE_SINGLE && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
