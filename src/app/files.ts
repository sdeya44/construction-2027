import {resolvePlacement} from "../structures/placement"
import {validDims} from "../drawing/manual151";
import {parseAutoPolicy} from '../model/auto-connection-policy';
import { parseExternal } from '../external';
import { parseChecks } from '../checks/centre';
import { fromLegacy, parseBasis } from '../basis';
import { emptyMarks, newProject, SCHEMA } from '../model/defaults';
import { migrate1 } from '../model/migrate';
import { parseDetail } from '../connect/studio';
import type { Project } from '../model/types';

/*
 * קבצים ושמירה אוטומטית. הפרויקט הוא קובץ במחשב; בדפדפן נשמר רק עותק לשחזור.
 */
export const EXT = '.k27';
const KEY = 'k27-autosave', OLD = 'k27-backups', DB = 'construction-2027';

function db(): Promise<IDBDatabase> { return new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
export async function kvSet(k: string, v: unknown): Promise<void> { const d = await db(); await new Promise<void>((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); d.close(); }
export async function kvGet<T>(k: string): Promise<T | undefined> { const d = await db(); const v = await new Promise<T | undefined>((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result as T); r.onerror = () => no(r.error); }); d.close(); return v; }

export interface Backup { id: string; name: string; at: number; json: string }
const idOf = (json: string) => /"id":"([^"]+)"/.exec(json)?.[1] ?? '';
/** מה נשמר מהעותק הקודם לפני שפרויקט אחר נכתב במקומו: חמישה פרויקטים אחרונים, עותק אחד לכל פרויקט. פרויקט ריק לא נשמר, וטקסט שאינו נקרא כן. */
export function rotate(list: Backup[], prev: string | undefined, nextId: string, at: number): Backup[] {
  if (!prev || idOf(prev) === nextId) return list;
  let name = 'עותק שלא נפתח', empty = false;
  try { const o = JSON.parse(prev) as Partial<Project>; name = o.meta?.name ?? name; empty = !o.objects?.length && !o.elements?.length; } catch { /* נשמר כמו שהוא */ }
  if (empty) return list;
  const id = idOf(prev) || `raw-${at}`; return [{ id, name, at, json: prev }, ...list.filter((x) => x.id !== id)].slice(0, 5);
}
export const backups = async (): Promise<Backup[]> => { try { return (await kvGet<Backup[]>(OLD)) ?? []; } catch { return []; } };

let t: ReturnType<typeof setTimeout> | undefined, waiting: Project | null = null, chain: Promise<void> = Promise.resolve();
function write() {
  clearTimeout(t); const p = waiting; waiting = null; if (!p) return;
  chain = chain.then(async () => { const prev = await kvGet<string>(KEY), list = await backups(), next = rotate(list, prev, p.id, Date.now()); if (next !== list) await kvSet(OLD, next); await kvSet(KEY, JSON.stringify(p)); }).catch(() => {});
}
export function autosave(p: Project) { if (waiting && waiting.id !== p.id) write(); waiting = p; clearTimeout(t); t = setTimeout(write, 500); }
/** העותק האחרון. broken: יש עותק שלא ניתן לקרוא; הוא נשמר ברשימת העותקים ולא נמחק. */
export async function restore(): Promise<{ p: Project | null; broken: boolean }> {
  let s: string | undefined; try { s = await kvGet<string>(KEY); } catch { return { p: null, broken: false }; }
  if (!s) return { p: null, broken: false };
  try { return { p: parseProject(s), broken: false }; } catch { return { p: null, broken: true }; }
}

const converted = new WeakSet<Project>();
/** הקובץ הומר מגרסה קודמת. שמירה עליו תחליף את המקור, ולכן השמירה הראשונה מבקשת שם. */
export const wasConverted = (p: Project) => converted.has(p);

/** פרט פגום או מגרסה אחרת אינו נקלט. הצומת מבקש אז חישוב מחדש */
const readDetails = (o: object): NonNullable<Project['details']> => Object.fromEntries(Object.entries(o).flatMap(([k, d]) => { try { return [[k, parseDetail(d)] as const]; } catch { return []; } }));
/** קריאת קובץ פרויקט. קובץ זר או מגרסה חדשה יותר נדחה עם הסבר. */
export function parseProject(text: string): Project {
  let o: Partial<Project>;
  try { o = JSON.parse(text) as Partial<Project>; } catch { throw new Error('הקובץ אינו קובץ פרויקט תקין'); }
  if (!o || typeof o !== 'object' || o.app !== 'construction-2027') throw new Error('הקובץ אינו קובץ של התוכנה הזו');
  const v = o.schemaVersion as number;
  if (!Number.isInteger(v) || v < 1) throw new Error('בקובץ חסרה גרסת המבנה');
  if (v > SCHEMA) throw new Error('הקובץ נשמר בגרסה חדשה יותר של התוכנה');
  if (v === 1) o = migrate1(o, (o.settings as Partial<Project['settings']> | undefined)?.stockLength ?? 12000);
  const d = newProject(), arr = <T,>(x: T[] | undefined): T[] => (Array.isArray(x) ? x : []), rec = <T extends object>(x: T | undefined): T => (x && typeof x === 'object' && !Array.isArray(x) ? x : ({} as T));
  const s = rec(o.settings as object) as Partial<Project['settings']>;
  const { fck: _f, code: _c, ...own } = s as typeof s & { fck?: unknown; code?: unknown }, { actions, ...rest } = o as typeof o & { actions?: unknown };
  const out: Project = {
    ...d, ...rest, reviewDims: o.reviewDims===undefined?undefined:validDims(o.reviewDims), schemaVersion: SCHEMA, app: 'construction-2027', meta: { ...d.meta, ...rec(o.meta) },
    settings: { ...d.settings, ...own, gutter: { ...d.settings.gutter, ...rec(s.gutter) }, plant: { ...d.settings.plant, ...rec(s.plant) } },
    grid: { x: arr(o.grid?.x), y: arr(o.grid?.y), levels: arr(o.grid?.levels) }, objects: arr(o.objects), elements: arr(o.elements), library: arr(o.library), dismissed: arr(o.dismissed), external: parseExternal(o.external), approval: o.approval && typeof o.approval === 'object' && [o.approval.rev, o.approval.key, o.approval.by, o.approval.ref].every((x) => typeof x === 'string' && x) ? { ...o.approval, license: String(o.approval.license ?? ''), at: String(o.approval.at ?? ''), open: arr(o.approval.open) } : null,
    autoConnectionPolicy:parseAutoPolicy(o.autoConnectionPolicy), overrides: rec(o.overrides), rules: rec(o.rules), joints: rec(o.joints), loads: rec(o.loads), forces: o.forces && typeof o.forces === 'object' && typeof o.forces.modelKey === 'string' && o.forces.joints ? o.forces : null, fixity: rec(o.fixity), ...(o.details && typeof o.details === 'object' ? { details: readDetails(o.details) } : {}), checks: parseChecks(o.checks), basis: o.basis ? parseBasis(o.basis) : fromLegacy(actions, s), surfaces: rec(o.surfaces), splices: rec(o.splices), marks: { ...emptyMarks(), ...rec(o.marks) }, revision: { ...d.revision, ...rec(o.revision) },
  };
  const settled=resolvePlacement(out); if (v < SCHEMA) converted.add(settled);
  return settled;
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
  if (w.showSaveFilePicker || (handle && !as)) {
    try {
      if (!handle || as) handle = await w.showSaveFilePicker!({ suggestedName: safe(p.meta.name) + EXT, types });
      const f = await handle.createWritable(); await f.write(blob); await f.close(); return handle.name;
    } catch (e) { if ((e as Error).name === 'AbortError') return null; handle = null; }
  }
  const n = safe(p.meta.name) + EXT; download(n, blob); return n;
}
export async function openProject(): Promise<{ p: Project; name: string } | null> {
  const w = window as Pickers;
  if (w.showOpenFilePicker) {
    try { const [h] = await w.showOpenFilePicker({ types }); if (!h) return null; const f = await h.getFile(), p = parseProject(await f.text()); handle = wasConverted(p) ? null : h; return { p, name: f.name }; }
    catch (e) { const n = (e as Error).name; if (n === 'AbortError') return null; if (n !== 'SecurityError') throw e; }
  }
  const f = await pickFile(`${EXT},.json,application/json`); if (!f) return null;
  handle = null; return { p: parseProject(await f.text()), name: f.name };
}
/** פרויקט שנפתח בלחיצה כפולה ב-Windows. השירות המקומי קורא את הקובץ ושומר בחזרה לאותו מקום */
export async function openLinked(id: string): Promise<{ p: Project; name: string }> {
  const at = `/api/file/${id}`, r = await fetch(at, { cache: 'no-store' }), x = (await r.json()) as { name: string; text: string; error?: string }; if (!r.ok) throw new Error(x.error ?? 'הקובץ אינו נגיש');
  const p = parseProject(x.text), file = () => Promise.resolve(new File([x.text], x.name));
  handle = wasConverted(p) ? null : { name: x.name, getFile: file, createWritable: () => { let b: Blob | null = null; return Promise.resolve({ write: (q: Blob) => { b = q; return Promise.resolve(); }, close: async () => { const w = await fetch(at, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: await b!.text() }) }); if (!w.ok) throw new Error(((await w.json().catch(() => ({}))) as { error?: string }).error ?? 'הקובץ לא נשמר'); } }); } };
  return { p, name: x.name };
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

/** Diagnostic data only; no fabrication/production artifacts. */
export function exportTopologyEvidence(r:import('./topology-lab').TopologyResult){
 download('KAYAN-topology-evidence.json',JSON.stringify({format:'kayan-topology/1',scope:'Geometric composition; no structural approval',id:r.id,spec:r.spec,rows:r.rows,complete:r.complete,done:r.done,total:r.total},null,2),'application/json');
}

/** Architect evaluation evidence only. Excludes project snapshots and production data. */
export function exportArchitectEvidence(r:import('./architect').ArchitectRun){
 download('KAYAN-architect-evidence.json',JSON.stringify({format:'kayan-architect/1',scope:'Finite concept screening; no engineering or fabrication approval',joint:r.id,targets:r.targets,complete:r.complete,done:r.done,total:r.total,reason:r.reason,rows:r.rows.map(({plan,...x})=>x)},null,2),'application/json');
}

/** Intent study diagnostics, explicitly not a production artifact. */
export function exportIntentEvidence(r:import('./intent').IntentRun){
 const {base,...data}=r;
 download('KAYAN-intent-evidence.json',JSON.stringify({format:'kayan-intent/1',scope:'finite geometry checks; not structural or fabrication release',project:base.meta.name,...data},null,2),'application/json');
}
