import { twinOwner } from '../connect/twin';
import {settleEdit} from "../structures/placement"
import {adoptAutoPolicy} from '../model/auto-connection-policy';
import {blockedTypes,getCuration} from './catalog-curation';
import { useSyncExternalStore } from 'react';
import { derive, type Model } from '../connect/engine';
import { current, ownerOf, RUNS, visible, type RunId } from '../checks/centre';
import { sourceOf, stamp } from '../core/source';
import type { Vec3 } from '../core/vec';
import { buildEnvelope, type Envelope } from '../envelope';
import { computeFabrication, type Fabrication } from '../fab/marks';
import { newProject } from '../model/defaults';
import type { ConnChoice, Family, Project, Role, ValidationIssue } from '../model/types';
import { refusals, type Refusal, type ReleaseKind } from '../release';
import { autosave } from './files';
import type { DimGroup } from '../connect/dims';
import type { PutKind } from '../connect/place';

export type Workspace = 'model' | 'joints' | 'analysis' | 'envelope' | 'check' | 'sheets' | 'make';
export type ViewKind = { k: '3d' } | { k: 'plan'; z: number } | { k: 'x'; at: number } | { k: 'y'; at: number };
export type Tool =
  | { k: 'draw'; role: Role; profile: string; vertical: boolean; height: number }
  | { k: 'move'; copy: boolean }
  | { k: 'place'; objId: string }
  | { k: 'measure' };
export interface Show { bolts: boolean; plates: boolean; clad: boolean; edges: boolean; grid: boolean; axisDims?:boolean }

export interface ConnectionEditorRequest { id:string; sample?:Project; choice?:ConnChoice; templateId?:string }
export interface LibView { rel: string; pa: string; pb: string; jointId: string | null }

/** מצב המסך. אינו נשמר בפרויקט. */
export interface Ui {
  pack21?:'profiles'|'plates';
  request20?:{key:string;side:number;op:string};
  mode18?:"nodes"|"dims"; roles18?:boolean;
  /** מה מוצג על המודל בסביבת ההנדסה. off: המודל הרגיל. combo ריק: המעטפת */ result?: { k: import('./results').Result | 'off'; combo: string | null };
  ws: Workspace;
  sel: string[];
  objId: string | null;
  jointId: string | null;
  surfaceId: string | null;
  /** החלק שנבחר בתוך הצומת: פלטה, זוויתן או בורג */
  partId: string | null;
  /** מספרי החלקים על הצומת, ורצועת החלופות מתחתיו */
  pins: boolean; strip: boolean;
  /** מידות על הצומת, המידה שנבחרה, בחירת המקור לקשר, והקשר שמוצע ועוד לא אושר */
  dims: boolean; dim: string | null; linking: boolean; offer: { key: string; s: string; snap?: boolean } | null; dimGroup: DimGroup | null;
  /** החלק שמניחים בלחיצה הבאה על המודל */ put: PutKind | null;
  /** לשונית הבנייה פתוחה: גרירת חלק מזיזה אותו. holes: עורך הקדחים והפינות פתוח */ build: false | 'move' | 'holes';
  /** בניית פרט חדש לספרייה: על איזה צומת, ומה היה בו קודם */ making: { id: string; before: ConnChoice | null } | null;
  /** האלמנטים שקופים, כדי לראות את המחבר */
  slice22?:import('./view/detail22').Slice22
  transparent22?:boolean
  weld22?:boolean
  /** הלשונית בחלונית האלמנט. נשמרת במעבר בין אלמנטים */ etab?: 'cut' | 'strong' | 'joints' | 'place';
  inspect23?:'length'|'links'|'transform'
  return23?:string
  /** הקמה לפי שלבים: השלב והמבנה */ stage?: { id: import('./stages').StageId; obj: string } | null;
  /** סימון חיזוקים על המודל */ mark?: import('./marking').Marking | null;
  xray: boolean;
  family: Family | null;
  tool: Tool | null;
  level: number;
  view: ViewKind;
  show: Show;
  /** להציג רק את האלמנטים האלה */
  solo: string[] | null;
  dialog: 'settings' | 'basis' | 'gallery' | 'sheets' | 'help' | 'actions' | 'one' | null;
  /** מה לפתוח בתוך המסך שמגיעים אליו, למשל basis:wind או make:nest */
  focus: string | null;
  sheetId: string | null;
  /** ספריית המחברים פתוחה: צורת המפגש והפרופילים. jointId: נפתחה מצומת בפרויקט */
  lib: LibView | null;
  connectionEditor?: ConnectionEditorRequest | null;
  toast: { text: string; bad?: boolean; undo?: boolean } | null;
}
/** failed: למה החישוב של p לא הושלם. כל עוד הוא קיים, m ו-env שייכים לקלט אחר ומשמשים לצפייה בלבד. */
export interface State { p: Project; m: Model; env: Envelope; failed: string | null; busy: boolean; canUndo: boolean; canRedo: boolean; dirty: boolean; ui: Ui; fileName: string | null }

const ui0: Ui = { roles18: true, ws: 'model', sel: [], objId: null, jointId: null, surfaceId: null, partId: null, pins: false, dims: true, dim: null, linking: false, offer: null, dimGroup: null, strip: true, put: null, making: null, build: false, xray: false, family: null, tool: null, level: 0, view: { k: '3d' }, show: { bolts: true, plates: true, clad: false, edges: true, grid: true, axisDims:true }, solo: null, dialog: null, focus: null, sheetId: null, lib: null, connectionEditor:null, toast: null };
const calc = (p: Project) => { const m = derive(p); return { m, env: buildEnvelope(p, m.surfaces) }; };
/** חישוב בפתיחת קובץ. קובץ שהחישוב שלו נכשל עדיין נפתח: מוצגים האלמנטים בלי מחברים, כדי שאפשר יהיה לתקן ולשמור. */
function calcOpen(p: Project): ReturnType<typeof calc> & { failed: string | null } {
  try { return { ...calc(p), failed: null }; } catch (e) {
    const failed = (e as Error).message;
    try { return { ...calc({ ...p, autoConnect: false }), failed }; } catch { return { ...calc(newProject()), failed }; }
  }
}

const first = newProject();
let S: State = { p: first, ...calc(first), failed: null, busy: false, canUndo: false, canRedo: false, dirty: false, ui: ui0, fileName: null };
const subs = new Set<() => void>();
const emit = (n: Partial<State>) => { S = { ...S, ...n }; subs.forEach((f) => f()); };
export const get = (): State => S;
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useStore<T>(pick: (s: State) => T): T { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(S)); }

// ───────── היסטוריה וחישוב ─────────
let past: Project[] = [], future: Project[] = [], lastKey = '', lastAt = 0, timer: ReturnType<typeof setTimeout> | null = null;

function recompute() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    let r: ReturnType<typeof calc>;
    try { r = calc(S.p); } catch (e) { emit({ busy: false, failed: (e as Error).message }); return; }
    // בחירות שכבר אינן קיימות
    const u = S.ui, ids = new Set(r.m.elems.map((e) => e.id));
    emit({ ...r, failed: null, busy: false, ui: { ...u, sel: u.sel.filter((x) => ids.has(x)), jointId: u.jointId && r.m.joints.has(u.jointId) ? u.jointId : null, objId: S.p.objects.some((o) => o.id === u.objId) ? u.objId : null, surfaceId: r.env.surfaces.some((s) => s.s.id === u.surfaceId) ? u.surfaceId : null } });
  }, 12);
}
/** כל שינוי בפרויקט עובר כאן, ולכן כל שינוי ניתן לביטול. key זהה ברצף מהיר נחשב פעולה אחת. */
export function commit(f: (p: Project) => Project, key = '') {
  let next = f(S.p); if (next === S.p) return;
  try { next=settleEdit(S.p,next) } catch(e){toast((e as Error).message,true);return}
  const prefs=getCuration();
  // Apply global curation only to future sites; the old site's original policy is preserved.
  if(prefs.autoConfigured&&!S.busy&&!S.failed){
    const adopted=adoptAutoPolicy(S.p,S.m.sites.keys(),blockedTypes(prefs));
    if(adopted!==S.p)next={...next,autoConnectionPolicy:adopted.autoConnectionPolicy};
  }
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 900) { past.push(S.p); if (past.length > 200) past.shift(); }
  lastKey = key; lastAt = now; future = [];
  emit({ p: next, busy: true, dirty: true, canUndo: true, canRedo: false }); autosave(next); recompute();
}
/** רישום שאינו משנה את המודל: אין חישוב מחדש ואין צעד ביטול. המודל המחושב נשאר שייך לאותו תוכן. */
export function annotate(f: (p: Project) => Project) {
  if (S.busy || S.failed) throw new Error('המודל עדיין מחושב. יש לנסות שוב בעוד רגע');
  const old = S.p, next = f(old); if (next === old) return;
  for (const x of [S.m, S.env, ...(fabOf?.m === S.m ? [fabOf.f] : [])]) if (sourceOf(x) === old) stamp(x, next);
  emit({ p: next, dirty: true }); autosave(next);
}
/** Curation changes made in the live editor are synced after it closes, not while a draft owns a transaction. */
export function syncCatalogPolicy(){
 const prefs=getCuration();
 if(prefs.autoConfigured&&!S.busy&&!S.failed)annotate(p=>adoptAutoPolicy(p,S.m.sites.keys(),blockedTypes(prefs)));
}
/** ממתין לסיום החישוב */
export const settled = (): Promise<void> => new Promise((ok) => { const f = () => { if (!S.busy) { subs.delete(f); ok(); } }; subs.add(f); f(); });
export function undo() { const p = past.pop(); if (!p) return; future.push(S.p); lastKey = ''; emit({ p, busy: true, dirty: true, canUndo: past.length > 0, canRedo: true }); autosave(p); recompute(); }
export function redo() { const p = future.pop(); if (!p) return; past.push(S.p); lastKey = ''; emit({ p, busy: true, dirty: true, canUndo: true, canRedo: future.length > 0 }); autosave(p); recompute(); }
export function load(p: Project, fileName: string | null = null) { past = []; future = []; lastKey = ''; emit({ p, ...calcOpen(p), busy: false, dirty: false, canUndo: false, canRedo: false, fileName, ui: { ...ui0, show: S.ui.show, pins: S.ui.pins, dims: S.ui.dims, strip: S.ui.strip } }); autosave(p); }
export const saved = (fileName: string) => emit({ dirty: false, fileName });

export function setUi(u: Partial<Ui>) { if((u.sel||u.tool||u.mode18)&&!('inspect23' in u))u={...u,inspect23:undefined};emit({ ui: { ...S.ui, ...u } }); }
let tt: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, bad = false, undoable = false) { clearTimeout(tt); setUi({ toast: { text, bad, undo: undoable } }); tt = setTimeout(() => setUi({ toast: null }), bad ? 8000 : 4500); }

export function goto(ws: Workspace) { const u = S.ui; setUi({ ws, inspect23:undefined,return23:undefined,mode18:undefined, lib: null, connectionEditor:null, tool: null, jointId: null, partId: null, put: null, making: null, surfaceId: null, solo: null, family: null, ...(ws === 'model' ? {} : { sel: [], objId: null }), show: { ...u.show, clad: ws === 'envelope' ? true : ws === u.ws ? u.show.clad : false }, ...(ws === 'envelope' ? { view: { k: '3d' } as ViewKind } : {}) }); }
export const openJoint = (id: string) => setUi({ return23:S.ui.ws==='model'&&S.ui.sel.length===1?S.ui.sel[0]:S.ui.return23,inspect23:undefined,ws: 'joints', lib: null, connectionEditor:null, jointId: id, partId: null, dim: null, linking: false, offer: null, put: null, making: null, sel: [], objId: null, tool: null, solo: null, view: { k: '3d' } });
export function openConnectionEditor(id:string,choice?:ConnChoice,sample?:Project,templateId?:string){
 if(S.busy||S.failed){toast('המתן לסיום חישוב המודל',true);return}
 if(!sample&&!S.m.joints.has(id)){toast('בחר צומת קיים',true);return}
 if(!sample)openJoint(id);
 setUi({connectionEditor:{id,choice:choice?structuredClone(choice):undefined,sample,templateId}});
}
export const select = (sel: string[], objId: string | null = null) => setUi({ sel: [...new Set(sel.map((x) => twinOwner(x, S.m.byId)))], objId });
export function focusIssue(i: ValidationIssue) {
  if (i.jointId && S.m.joints.has(i.jointId)) openJoint(i.jointId);
  else if (i.surfaceId) { goto('envelope'); setUi({ surfaceId: i.surfaceId }); }
  else if (i.elementId) { setUi({ ws: 'model', etab: 'strong', jointId: null, sel: [...new Set([i.elementId, ...(i.relatedIds ?? [])].map((x) => twinOwner(x, S.m.byId)))].filter((x) => S.m.byId.has(x)), objId: null, view: { k: '3d' } }); viewApi.zoom?.(); }
}

/** הקלט שממנו חושב המודל המוצג. שונה מ-p בזמן חישוב ואחרי חישוב שנכשל, ולכן כל תצוגה של שרטוט או רשימה משתמשת בו. */
export const shownInput = (s: State): Project => sourceOf(s.m) ?? s.p;
/** מספור וסימונים מחושבים רק כשצריך אותם, ותמיד מהקלט של המודל עצמו */
let fabOf: { m: Model; f: Fabrication } | null = null;
export function fabrication(): Fabrication { if (!fabOf || fabOf.m !== S.m) fabOf = { m: S.m, f: computeFabrication(shownInput(S), S.m) }; return fabOf.f; }
/** למה אי אפשר להפיק קבצים עכשיו. רשימה ריקה: אפשר. */
export const releaseRefusals = (s: State, kind: ReleaseKind): Refusal[] => refusals({ kind, p: s.p, m: s.m, env: s.env, failed: s.failed, current: () => s.p });
/** הסיבה כטקסט לממשק. בזמן חישוב רגיל הכפתורים ממתינים בלי הודעה. */
export const useWhy = (kind: ReleaseKind): string => useStore((s) => (s.busy ? '' : releaseRefusals(s, kind).map((r) => r.message).join('. ')));
/** כל הבעיות: שלד, מחברים ומעטפת */
export const allIssues = (s: State): ValidationIssue[] => { if (s.failed) return [{ code: 'CALC', severity: 'error', message: `החישוב לא הושלם: ${s.failed}`, detail: 'הבדיקות של המודל הקודם אינן מוצגות, כי הן אינן שייכות לקלט הנוכחי.' }]; const r = { error: 0, warning: 1, info: 2 }; return [...s.m.issues, ...s.env.issues].sort((a, b) => r[a.severity] - r[b.severity]); };
const onOf = new WeakMap<Project, { m: Model; env: Envelope; on: Set<RunId> }>();
/** הבדיקות שהמשתמש הפעיל ועדיין בתוקף. בזמן חישוב או אחרי כשל אין כאלה. */
export function activeChecks(s: State): Set<RunId> {
  if (s.failed || s.busy) return NONE; const c = onOf.get(s.p); if (c && c.m === s.m && c.env === s.env) return c.on;
  const on = current(s.p, s.m, s.env); onOf.set(s.p, { m: s.m, env: s.env, on }); return on;
}
const NONE = new Set<RunId>();
/** מה שמוצג למשתמש. בזמן מידול: רק מה שמונע בנייה. */
/** התוצאה שמוצגת עכשיו על המודל, או null כשאין תוצאות בתוקף */
export function resultOn(s: Pick<State, 'ui' | 'm' | 'p'>): { k: import('./results').Result; combo: string | null } | null {
  const u = s.ui; if ((u.ws !== 'analysis' && u.ws !== 'check') || u.jointId || u.lib || !s.m.forcesValid || !s.p.forces) return null; const r = u.result ?? { k: 'util' as const, combo: null }; return r.k === 'off' ? null : { k: r.k, combo: r.combo };
}
export const shownIssues = (s: State): ValidationIssue[] => (s.failed ? allIssues(s) : visible(allIssues(s), activeChecks(s)));
/** בדיקות שלא הופעלו ויש בהן שגיאות. הפקה חסומה בגללן, אבל המספר מוצג רק אחרי שהן רצות */
export const pendingChecks = (s: State): RunId[] => { if (s.failed) return []; const seen = new Set(shownIssues(s)); return [...new Set(allIssues(s).filter((i) => i.severity === 'error' && !seen.has(i)).map(ownerOf))].filter((o): o is RunId => (RUNS as string[]).includes(o)); };
/** מספר הבעיות. המונה היחיד בתוכנה: בכותרת, בעץ ובמסך הבדיקה */
export const problemCount = (s: State): number => shownIssues(s).filter((i) => i.severity === 'error').length;
export const issueKey = (i: ValidationIssue) => `${i.code}|${i.jointId ?? i.elementId ?? i.surfaceId ?? ''}|${i.message}`;

/** גישה לתצוגה מתוך החלוניות */
/** תנוחת המצלמה, כדי שמעבר בין סביבות יחזיר אותה בדיוק */
export interface Pose { view: ViewKind; pos: number[]; target: number[]; up: number[]; zoom: number; box: number[] }
/** hold: תנוחה שתוחזר אחרי הרינדור הבא במקום ברירת המחדל */
export const viewApi: { pose?: () => Pose; hold?: Pose | null; pointer23?:()=>void; range22?:(axis:"x"|"y"|"z")=>readonly [number,number]; views19?:(p:HTMLCanvasElement[])=>void;hit19?:(p:HTMLCanvasElement,x:number,y:number)=>string|null; snap20?:(x:number,y:number,face:boolean)=>{name:string;p:Vec3}|null;preview20?:()=>void; labels27?: (l: { id: string; t: string; x: number; y: number; z: number }[]) => void; project18?:()=>void; fit?: () => void; zoom?: () => void; look?: (d: 'iso' | 'front' | 'side' | 'top') => void; shot?: () => string; joint?: (d: 'iso' | 'front' | 'end' | 'top') => void; screen?: (p: Vec3) => { x: number; y: number } } = {};
