import { useSyncExternalStore } from 'react';
import { derive, type Model } from '../connect/engine';
import type { Vec3 } from '../core/vec';
import { buildEnvelope, type Envelope } from '../envelope';
import { computeFabrication, type Fabrication } from '../fab/marks';
import { newProject } from '../model/defaults';
import type { Family, Project, Role, ValidationIssue } from '../model/types';
import { autosave } from './files';

export type Workspace = 'model' | 'joints' | 'envelope' | 'check' | 'make';
export type ViewKind = { k: '3d' } | { k: 'plan'; z: number } | { k: 'x'; at: number } | { k: 'y'; at: number };
export type Tool =
  | { k: 'draw'; role: Role; profile: string; vertical: boolean; height: number }
  | { k: 'move'; copy: boolean }
  | { k: 'place'; objId: string }
  | { k: 'measure' };
export interface Show { bolts: boolean; plates: boolean; clad: boolean; edges: boolean; grid: boolean }

/** מצב המסך. אינו נשמר בפרויקט. */
export interface Ui {
  ws: Workspace;
  sel: string[];
  objId: string | null;
  jointId: string | null;
  surfaceId: string | null;
  /** החלק שנבחר בתוך הצומת: פלטה, זוויתן או בורג */
  partId: string | null;
  /** האלמנטים שקופים, כדי לראות את המחבר */
  xray: boolean;
  family: Family | null;
  tool: Tool | null;
  level: number;
  view: ViewKind;
  show: Show;
  /** להציג רק את האלמנטים האלה */
  solo: string[] | null;
  dialog: 'settings' | 'gallery' | 'sheets' | 'help' | null;
  sheetId: string | null;
  toast: { text: string; bad?: boolean; undo?: boolean } | null;
}
export interface State { p: Project; m: Model; env: Envelope; busy: boolean; canUndo: boolean; canRedo: boolean; dirty: boolean; ui: Ui; fileName: string | null }

const ui0: Ui = { ws: 'model', sel: [], objId: null, jointId: null, surfaceId: null, partId: null, xray: false, family: null, tool: null, level: 0, view: { k: '3d' }, show: { bolts: true, plates: true, clad: false, edges: true, grid: true }, solo: null, dialog: null, sheetId: null, toast: null };
const calc = (p: Project) => { const m = derive(p); return { m, env: buildEnvelope(p, m.surfaces) }; };

const first = newProject();
let S: State = { p: first, ...calc(first), busy: false, canUndo: false, canRedo: false, dirty: false, ui: ui0, fileName: null };
const subs = new Set<() => void>();
const emit = (n: Partial<State>) => { S = { ...S, ...n }; subs.forEach((f) => f()); };
export const get = (): State => S;
export function useStore<T>(pick: (s: State) => T): T { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(S)); }

// ───────── היסטוריה וחישוב ─────────
let past: Project[] = [], future: Project[] = [], lastKey = '', lastAt = 0, timer: ReturnType<typeof setTimeout> | null = null;

function recompute() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    let r: ReturnType<typeof calc>;
    try { r = calc(S.p); } catch (e) { emit({ busy: false }); toast(`החישוב נכשל: ${(e as Error).message}. אפשר לבטל את הפעולה האחרונה.`, true); return; }
    // בחירות שכבר אינן קיימות
    const u = S.ui, ids = new Set(r.m.elems.map((e) => e.id));
    emit({ ...r, busy: false, ui: { ...u, sel: u.sel.filter((x) => ids.has(x)), jointId: u.jointId && r.m.joints.has(u.jointId) ? u.jointId : null, objId: S.p.objects.some((o) => o.id === u.objId) ? u.objId : null, surfaceId: r.env.surfaces.some((s) => s.s.id === u.surfaceId) ? u.surfaceId : null } });
  }, 12);
}
/** כל שינוי בפרויקט עובר כאן, ולכן כל שינוי ניתן לביטול. key זהה ברצף מהיר נחשב פעולה אחת. */
export function commit(f: (p: Project) => Project, key = '') {
  const next = f(S.p); if (next === S.p) return;
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 900) { past.push(S.p); if (past.length > 200) past.shift(); }
  lastKey = key; lastAt = now; future = [];
  emit({ p: next, busy: true, dirty: true, canUndo: true, canRedo: false }); autosave(next); recompute();
}
export function undo() { const p = past.pop(); if (!p) return; future.push(S.p); lastKey = ''; emit({ p, busy: true, dirty: true, canUndo: past.length > 0, canRedo: true }); autosave(p); recompute(); }
export function redo() { const p = future.pop(); if (!p) return; past.push(S.p); lastKey = ''; emit({ p, busy: true, dirty: true, canUndo: true, canRedo: future.length > 0 }); autosave(p); recompute(); }
export function load(p: Project, fileName: string | null = null) { past = []; future = []; lastKey = ''; emit({ p, ...calc(p), busy: false, dirty: false, canUndo: false, canRedo: false, fileName, ui: { ...ui0, show: S.ui.show } }); autosave(p); }
export const saved = (fileName: string) => emit({ dirty: false, fileName });

export function setUi(u: Partial<Ui>) { emit({ ui: { ...S.ui, ...u } }); }
let tt: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, bad = false, undoable = false) { clearTimeout(tt); setUi({ toast: { text, bad, undo: undoable } }); tt = setTimeout(() => setUi({ toast: null }), bad ? 8000 : 4500); }

export function goto(ws: Workspace) { const u = S.ui; setUi({ ws, tool: null, jointId: null, partId: null, surfaceId: null, solo: null, family: null, ...(ws === 'model' ? {} : { sel: [], objId: null }), show: { ...u.show, clad: ws === 'envelope' ? true : ws === u.ws ? u.show.clad : false }, ...(ws === 'envelope' ? { view: { k: '3d' } as ViewKind } : {}) }); }
export const openJoint = (id: string) => setUi({ ws: 'joints', jointId: id, partId: null, sel: [], objId: null, tool: null, solo: null, view: { k: '3d' } });
export const select = (sel: string[], objId: string | null = null) => setUi({ sel, objId });
export function focusIssue(i: ValidationIssue) {
  if (i.jointId && S.m.joints.has(i.jointId)) openJoint(i.jointId);
  else if (i.surfaceId) { goto('envelope'); setUi({ surfaceId: i.surfaceId }); }
  else if (i.elementId) { setUi({ ws: 'model', jointId: null, sel: [i.elementId, ...(i.relatedIds ?? [])].filter((x) => S.m.byId.has(x)), objId: null, view: { k: '3d' } }); viewApi.zoom?.(); }
}

/** מספור וסימונים מחושבים רק כשצריך אותם */
let fabOf: { m: Model; p: Project; f: Fabrication } | null = null;
export function fabrication(): Fabrication { if (!fabOf || fabOf.m !== S.m || fabOf.p !== S.p) fabOf = { m: S.m, p: S.p, f: computeFabrication(S.p, S.m) }; return fabOf.f; }
/** כל הבעיות: שלד, מחברים ומעטפת */
export const allIssues = (s: State): ValidationIssue[] => { const r = { error: 0, warning: 1, info: 2 }; return [...s.m.issues, ...s.env.issues].sort((a, b) => r[a.severity] - r[b.severity]); };
export const issueKey = (i: ValidationIssue) => `${i.code}|${i.jointId ?? i.elementId ?? i.surfaceId ?? ''}|${i.message}`;

/** גישה לתצוגה מתוך החלוניות */
export const viewApi: { fit?: () => void; zoom?: () => void; look?: (d: 'iso' | 'front' | 'side' | 'top') => void; shot?: () => string; joint?: (d: 'iso' | 'front' | 'end' | 'top') => void; screen?: (p: Vec3) => { x: number; y: number } } = {};
