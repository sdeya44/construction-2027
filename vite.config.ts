import { readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const single = process.env.SINGLE === '1';

/** קובץ HTML יחיד: הקוד, העיצוב והגופנים בפנים. נפתח בלחיצה כפולה, בלי שרת. */
const inline = (): Plugin => ({
  name: 'single-file', enforce: 'post',
  generateBundle(_, bundle) {
    const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
    if (!html || html.type !== 'asset') return;
    let s = String(html.source).replace(/<!--pwa-->.*?<!--\/pwa-->/s, '');
    for (const f of Object.values(bundle)) {
      if (f.type === 'chunk') { const code = f.code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); s = s.replace(new RegExp(`<script[^>]*src="[^"]*${f.fileName}"[^>]*></script>`), '').replace('</body>', () => `<script type="module">${code}</script>\n</body>`); delete bundle[f.fileName]; }
      else if (f.fileName.endsWith('.css')) { s = s.replace(new RegExp(`<link[^>]*href="[^"]*${f.fileName}"[^>]*>`), () => `<style>${String(f.source)}</style>`); delete bundle[f.fileName]; }
    }
    html.source = s;
  },
});
/** Service worker עם רשימת הקבצים של הבנייה הזו: עובד בלי אינטרנט אחרי הכניסה הראשונה */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  closeBundle() {
    const dir = 'dist', walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [relative(dir, join(d, e.name)).replace(/\\/g, '/')])), files = walk(dir).filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
    writeFileSync(join(dir, 'sw.js'), `const C='k27-${Date.now().toString(36)}',F=${JSON.stringify(['./', ...files])};
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x.startsWith('k27-')).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).catch(()=>caches.match('./'))))});
`);
  },
});

export default defineConfig({
  test: { setupFiles: ['tests/setup.ts'], testTimeout: 20000 },
  base: './',
  plugins: [react(), ...(single ? [inline()] : [offline()])],
  define: { 'import.meta.env.VITE_SINGLE': JSON.stringify(single ? '1' : '') },
  build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 4000, ...(single ? { assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, copyPublicDir: false } : {}) },
});
