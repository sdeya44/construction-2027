import { emptyMarks, newProject } from '../model/defaults';
import type { Project } from '../model/types';

/*
 * קבצים ושמירה אוטומטית. הפרויקט הוא קובץ במחשב; בדפדפן נשמר רק עותק לשחזור.
 */
export const EXT = '.k27';
const KEY = 'k27-autosave', DB = 'construction-2027';

function db(): Promise<IDBDatabase> { return new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
export async function kvSet(k: string, v: unknown): Promise<void> { const d = await db(); await new Promise<void>((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); d.close(); }
export async function kvGet<T>(k: string): Promise<T | undefined> { const d = await db(); const v = await new Promise<T | undefined>((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result as T); r.onerror = () => no(r.error); }); d.close(); return v; }

let t: ReturnType<typeof setTimeout> | undefined;
export function autosave(p: Project) { clearTimeout(t); t = setTimeout(() => { void kvSet(KEY, JSON.stringify(p)).catch(() => {}); }, 500); }
export async function restore(): Promise<Project | null> { try { const s = await kvGet<string>(KEY); return s ? parseProject(s) : null; } catch { return null; } }

/** קריאת קובץ פרויקט. קובץ זר או מגרסה חדשה יותר נדחה עם הסבר. */
export function parseProject(text: string): Project {
  let o: Partial<Project>;
  try { o = JSON.parse(text) as Partial<Project>; } catch { throw new Error('הקובץ אינו קובץ פרויקט תקין'); }
  if (!o || typeof o !== 'object' || o.app !== 'construction-2027') throw new Error('הקובץ אינו קובץ של התוכנה הזו');
  if ((o.schemaVersion as number) !== 1) throw new Error('הקובץ נשמר בגרסה חדשה יותר של התוכנה');
  const d = newProject(), arr = <T,>(x: T[] | undefined): T[] => (Array.isArray(x) ? x : []), rec = <T extends object>(x: T | undefined): T => (x && typeof x === 'object' && !Array.isArray(x) ? x : ({} as T));
  const s = rec(o.settings as object) as Partial<Project['settings']>;
  return {
    ...d, ...o, schemaVersion: 1, app: 'construction-2027', meta: { ...d.meta, ...rec(o.meta) },
    settings: { ...d.settings, ...s, gutter: { ...d.settings.gutter, ...rec(s.gutter) }, plant: { ...d.settings.plant, ...rec(s.plant) } },
    grid: { x: arr(o.grid?.x), y: arr(o.grid?.y), levels: arr(o.grid?.levels) }, objects: arr(o.objects), elements: arr(o.elements), library: arr(o.library), dismissed: arr(o.dismissed),
    overrides: rec(o.overrides), rules: rec(o.rules), joints: rec(o.joints), loads: rec(o.loads), surfaces: rec(o.surfaces), splices: rec(o.splices), marks: { ...emptyMarks(), ...rec(o.marks) }, revision: { ...d.revision, ...rec(o.revision) },
  };
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'project';
interface FileHandle { name: string; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> }
type Pickers = { showSaveFilePicker?: (o: object) => Promise<FileHandle>; showOpenFilePicker?: (o: object) => Promise<FileHandle[]> };
let handle: FileHandle | null = null;
const types = [{ description: 'פרויקט קונסטרוקציה 2027', accept: { 'application/json': [EXT] } }];
export const forgetFile = () => { handle = null; };

/** שמירה לקובץ. מחזיר שם, או null כשהמשתמש ביטל. */
export async function saveProject(p: Project, as = false): Promise<string | null> {
  const blob = new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }), w = window as Pickers;
  if (w.showSaveFilePicker) {
    try {
      if (!handle || as) handle = await w.showSaveFilePicker({ suggestedName: safe(p.meta.name) + EXT, types });
      const f = await handle.createWritable(); await f.write(blob); await f.close(); return handle.name;
    } catch (e) { if ((e as Error).name === 'AbortError') return null; handle = null; }
  }
  const n = safe(p.meta.name) + EXT; download(n, blob); return n;
}
export async function openProject(): Promise<{ p: Project; name: string } | null> {
  const w = window as Pickers;
  if (w.showOpenFilePicker) {
    try { const [h] = await w.showOpenFilePicker({ types }); if (!h) return null; const f = await h.getFile(), p = parseProject(await f.text()); handle = h; return { p, name: f.name }; }
    catch (e) { const n = (e as Error).name; if (n === 'AbortError') return null; if (n !== 'SecurityError') throw e; }
  }
  const f = await pickFile(`${EXT},.json,application/json`); if (!f) return null;
  handle = null; return { p: parseProject(await f.text()), name: f.name };
}
export function pickFile(accept: string): Promise<File | null> { return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; document.body.append(i); i.onchange = () => { ok(i.files?.[0] ?? null); i.remove(); }; i.addEventListener('cancel', () => { ok(null); i.remove(); }); i.click(); }); }

export function download(name: string, data: Blob | Uint8Array | string, type = 'application/octet-stream') {
  const b = data instanceof Blob ? data : new Blob([data as BlobPart], { type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = safe(name); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
/** לוגו: כל תמונה הופכת ל-PNG קטן שנשמר בתוך הפרויקט */
export async function readLogo(): Promise<string | null> {
  const f = await pickFile('image/*'); if (!f) return null;
  const url = URL.createObjectURL(f), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('לא ניתן לקרוא את התמונה'); }
  const k = Math.min(1, 700 / img.naturalWidth, 300 / img.naturalHeight), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); return c.toDataURL('image/png');
}
