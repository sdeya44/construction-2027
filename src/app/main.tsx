import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-400.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-600.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-700.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-400.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-600.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-700.css';
import './ui/tokens.css';
import './app.css';
import './steel15.css';
import './workshop16.css';
import './desk.css';
import './cad17.css';
import './studio18.css';
import './atelier19.css';
import './cad22.css';
import './shell/shell.css';
import './results.css';
import './shell/ribbon.css';
import './ui/inspector.css';
import wasm from 'manifold-3d/manifold.wasm?url';
import { loadKernel } from '../geometry/kernel';
import { App } from './App';

// ספריית הגופים נטענת לפני החישוב הראשון. אם היא לא נטענה, התוכנה נפתחת והבדיקה חוסמת ייצור עם הסבר.
void fetch(wasm).then((r) => r.arrayBuffer()).then(loadKernel).catch((e: Error) => console.error(e)).finally(() => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>));
// עבודה בלי אינטרנט: רק כשהתוכנה מוגשת מאתר, לא בקובץ יחיד
if (import.meta.env.PROD && !import.meta.env.VITE_SINGLE && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
