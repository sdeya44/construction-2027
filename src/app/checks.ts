import {blockedTypes,getCuration} from './catalog-curation';
import { useSyncExternalStore } from 'react';
import { defer, needs, record, RUNS, undefer, type RunId } from '../checks/centre';
import type { CheckId } from '../checks/coverage';
import { strengthen } from '../connect/design';
import type { ConnChoice, IssueFix } from '../model/types';
import { applyFix } from './actions';
import { compute, computeStale, sizeGroup } from './connector';
import { isStudio } from '../connect/studio';
import { analysisInput, runAnalysis, service } from './analysis';
import { activeChecks, annotate, commit, get, setUi, settled, subscribe, toast } from './store';

/* הפעלת הבדיקות שהמשתמש בחר. בדיקה נרשמת רק אחרי שהסתיימה, ומה שלא יכול היה לרוץ נשאר "טרם נבדק" עם הסיבה. */
let blocked: Partial<Record<CheckId, string>> = {}, running = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
let snap = { blocked, running }; const set = (b: typeof blocked, r: boolean) => { blocked = b; running = r; snap = { blocked, running }; tell(); };
export async function checksDone(): Promise<void> { while (running) await new Promise((r) => setTimeout(r, 100)); }
export const useCheckRun = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

const mark = (ids: RunId[]) => annotate((p) => ({ ...p, checks: record(p, get().m, get().env, ids, new Date().toISOString()) }));
export async function runChecks(picked: CheckId[]): Promise<void> {
  if (running) return; await settled(); let s = get(); if (s.failed) return;
  const all = [...needs(picked, s.p, s.m), ...picked], why: typeof blocked = {}; set({}, true);
  try {
    if (all.includes('geometry')) mark(['geometry']);
    if (all.includes('analysis')) {
      const i = analysisInput(s.p, s.m), no = i.problems.length ? i.problems.join('. ') : !(await service()) ? 'מנוע החישוב אינו פועל. מפעילים את KAYAN 2027 מהסמל בשולחן העבודה' : '';
      if (no) why.analysis = no; else { const e = await runAnalysis(i.model!); await settled(); if (e) why.analysis = e; }
    }
    if (all.includes('connections') || all.includes('analysis')) { await computeStale(); await settled(); }
    s = get(); const rest = RUNS.filter((x) => x !== 'geometry' && all.includes(x)); mark(rest);
    for (const id of rest) if (!get().p.checks.runs[id] || !activeChecks(get()).has(id)) why[id] = why.analysis ? 'צריכה תוצאות אנליזה, והאנליזה לא הסתיימה' : 'אין נתונים שאפשר לבדוק';
  } catch (e) { toast(`הבדיקות לא הושלמו: ${(e as Error).message}`, true); }
  set(why, false);
}
export function deferCheck(id: CheckId, why: string) { try { annotate((p) => ({ ...p, checks: defer(p.checks, id, why, p.meta.designer || p.meta.drawnBy, new Date().toISOString()) })); } catch (e) { toast((e as Error).message, true); } }
export const undeferCheck = (id: CheckId) => annotate((p) => ({ ...p, checks: undefer(p.checks, id) }));

/** תיקון מתוך רשימת הבעיות: הבדיקות שהיו בתוקף מתעדכנות אחריו, כדי שהרשימה לא תיעלם אחרי כל תיקון */
export const fixAndCheck = (f: IssueFix) => keepChecks(() => applyFix(f));
export function keepChecks(edit: () => void) {
  const ids = [...activeChecks(get())], p0 = get().p; edit(); if (!ids.length) return;
  const go = () => { const s = get(); if (s.p === p0 || s.busy) return; stop(); clearTimeout(t); if (!s.failed) setTimeout(() => { if (!get().busy && !get().failed) mark(ids); }); }, stop = subscribe(go), t = setTimeout(stop, 60000); go();
}

const weak = () => { const m = get().m, soft = new Set(m.issues.filter((i) => i.code === 'STIFFNESS').map((i) => i.jointId)); return [...m.joints.values()].filter((j) => j.report?.status === 'fail' || soft.has(j.id) || (isStudio(j.type?.key) && !!j.report?.uncovered?.length)).map((j) => j.id); };
/**
 * חיזוק של כל המחברים שנכשלו. מחבר שלא נמצא לו פרט שעומד נשאר כפי שהיה.
 * חיזוק של ברך או רכס משנה את הקשיחות שלהם, ולכן את הכוחות. אז האנליזה רצה שוב, ומה שנכשל בכוחות החדשים מחוזק, עד שלושה סבבים.
 */
export async function strengthenAll(): Promise<void> {
  for (let round = 0; round < 3; round++) {
    if (!(await strengthenOnce())) return; await settled(); if (get().m.forces.state !== 'stale') return;
    if (!(await service())) { toast('החיזוק שינה את הקשיחות של ברך או בסיס, והכוחות הקודמים אינם תקפים. יש להריץ את האנליזה שוב', true); return; }
    setUi({ toast: { text: 'הקשיחות של ברך או בסיס השתנתה. מריץ את האנליזה שוב…' } }); await runChecks([...RUNS]); await settled(); if (get().m.forces.state !== 'complete') return;
    if (!weak().length) { toast('המחברים חוזקו, והאנליזה רצה שוב עם הקשיחות החדשה'); return; }
  }
}
async function strengthenOnce(): Promise<boolean> {
  const p0 = get().p, ids = weak(), mine = ids.filter((id) => isStudio(get().m.joints.get(id)?.type?.key)), own = ids.filter((id) => !mine.includes(id)), got: Record<string, ConnChoice> = {};
  if (mine.length) setUi({ toast: { text: `המחולל מתאים ${mine.length} מחברים לכוחות…` } }); const { joints: sized, details } = await sizeGroup(p0, mine); if (get().p !== p0) { toast('הפרויקט השתנה, והחיזוק הופסק', true); return false; }
  Object.assign(got, sized);
  for (const [i, id] of own.entries()) {
    setUi({ toast: { text: `מחזק מחבר ${i + 1} מתוך ${own.length}…` } }); await new Promise((r) => setTimeout(r));
    if (get().p !== p0) { toast('הפרויקט השתנה, והחיזוק הופסק', true); return false; }
    const r = strengthen(p0, id,blockedTypes(getCuration())); if (r) got[id] = r.choice;
  }
  const n = ids.filter((id) => got[id]).length, left = ids.length - n; if (n) keepChecks(() => commit((p) => ({ ...p, joints: { ...p.joints, ...got }, ...(Object.keys(details).length ? { details: { ...p.details, ...details } } : {}) })));
  if (Object.keys(sized).length) { await settled(); await compute(Object.keys(sized)); }
  toast(n ? `${n} מחברים חוזקו ועומדים במה שנבדק${left ? `. ל-${left} לא נמצא פרט שעומד` : ''}` : 'לא נמצא חיזוק שעומד. כדאי להחליף פרופיל או סוג מחבר', !n, n > 0); return n > 0;
}
