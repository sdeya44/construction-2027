import { useSyncExternalStore } from 'react';
import { defer, needs, record, RUNS, undefer, type RunId } from '../checks/centre';
import type { CheckId } from '../checks/coverage';
import type { IssueFix } from '../model/types';
import { applyFix } from './actions';
import { computeStale } from './connector';
import { analysisInput, runAnalysis, service } from './analysis';
import { activeChecks, annotate, get, settled, subscribe, toast } from './store';

/* הפעלת הבדיקות שהמשתמש בחר. בדיקה נרשמת רק אחרי שהסתיימה, ומה שלא יכול היה לרוץ נשאר "טרם נבדק" עם הסיבה. */
let blocked: Partial<Record<CheckId, string>> = {}, running = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
let snap = { blocked, running }; const set = (b: typeof blocked, r: boolean) => { blocked = b; running = r; snap = { blocked, running }; tell(); };
export async function checksDone(): Promise<void> { while (running) await new Promise((r) => setTimeout(r, 100)); }
export const useCheckRun = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

const mark = (ids: RunId[]) => annotate((p) => ({ ...p, checks: record(p, get().m, get().env, ids, new Date().toISOString()) }));
/** למה בדיקה לא רצה בהפעלה האחרונה. ריק: רצה */
export const blockedBy = (id: CheckId): string => blocked[id] ?? '';
export const markRuns = mark;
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
