import { useSyncExternalStore } from 'react';
import { defer, needs, record, RUNS, undefer, type RunId } from '../checks/centre';
import type { CheckId } from '../checks/coverage';
import { strengthen } from '../connect/design';
import type { ConnChoice, IssueFix } from '../model/types';
import { applyFix } from './actions';
import { analysisInput, runAnalysis, service } from './analysis';
import { activeChecks, annotate, commit, get, setUi, settled, subscribe, toast } from './store';

/* הפעלת הבדיקות שהמשתמש בחר. בדיקה נרשמת רק אחרי שהסתיימה, ומה שלא יכול היה לרוץ נשאר "טרם נבדק" עם הסיבה. */
let blocked: Partial<Record<CheckId, string>> = {}, running = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
let snap = { blocked, running }; const set = (b: typeof blocked, r: boolean) => { blocked = b; running = r; snap = { blocked, running }; tell(); };
export const useCheckRun = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

const mark = (ids: RunId[]) => annotate((p) => ({ ...p, checks: record(p, get().m, get().env, ids, new Date().toISOString()) }));
export async function runChecks(picked: CheckId[]): Promise<void> {
  if (running) return; await settled(); let s = get(); if (s.failed) return;
  const all = [...needs(picked, s.p, s.m), ...picked], why: typeof blocked = {}; set({}, true);
  try {
    if (all.includes('geometry')) mark(['geometry']);
    if (all.includes('analysis')) {
      const i = analysisInput(s.p, s.m), no = i.problems.length ? i.problems.join('. ') : !(await service()) ? 'מנוע החישוב אינו פועל. פותחים את התוכנה דרך הקובץ start בתיקייה engine' : '';
      if (no) why.analysis = no; else { const e = await runAnalysis(i.model!); await settled(); if (e) why.analysis = e; }
    }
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

/** חיזוק של כל המחברים שנכשלו, בפעולה אחת שאפשר לבטל. מחבר שלא נמצא לו פרט שעומד נשאר כפי שהיה */
export async function strengthenAll(): Promise<void> {
  const p0 = get().p, ids = [...get().m.joints.values()].filter((j) => j.report?.status === 'fail').map((j) => j.id), got: Record<string, ConnChoice> = {};
  for (const [i, id] of ids.entries()) {
    setUi({ toast: { text: `מחזק מחבר ${i + 1} מתוך ${ids.length}…` } }); await new Promise((r) => setTimeout(r));
    if (get().p !== p0) { toast('הפרויקט השתנה, והחיזוק הופסק', true); return; }
    const r = strengthen(p0, id); if (r) got[id] = r.choice;
  }
  const n = Object.keys(got).length, left = ids.length - n; if (n) keepChecks(() => commit((p) => ({ ...p, joints: { ...p.joints, ...got } })));
  toast(n ? `${n} מחברים חוזקו ועומדים במה שנבדק${left ? `. ל-${left} לא נמצא פרט שעומד` : ''}` : 'לא נמצא חיזוק שעומד. כדאי להחליף פרופיל או סוג מחבר', !n, n > 0);
}
