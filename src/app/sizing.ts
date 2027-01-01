import { useSyncExternalStore } from 'react';
import { applySizes, type Suggestion } from '../checks/sizing';
import { getUserCatalog } from '../profiles/userCatalog';
import type { Project } from '../model/types';
import { startSize } from './altRun';
import { checksDone, runChecks } from './checks';
import { runDone, service } from './analysis';
import { collapsed } from '../connect/forces';
import { commit, get, settled, toast } from './store';

/*
 * התאמת פרופילים: הצעה, החלה, ואנליזה חוזרת. אחרי כל אנליזה רק מגדילים, עד שהכול עומד או עד ארבעה סבבים.
 * כל סבב הוא פעולה אחת שאפשר לבטל.
 */
export interface Sizing { state: 'idle' | 'looking' | 'applying'; done: number; total: number; label: string; list: Suggestion[] | null; /** הפרויקט שההצעה חושבה עליו */ for: Project | null; round: number }
let S: Sizing = { state: 'idle', done: 0, total: 0, label: '', list: null, for: null, round: 0 }, stop: (() => void) | null = null;
const subs = new Set<() => void>(), set = (n: Partial<Sizing>) => { S = { ...S, ...n }; subs.forEach((f) => f()); };
export const useSizing = (): Sizing => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => S);
export const RESERVE = 0.9;

/** רק מה שמשפיע על החישוב. כך שינוי שם או סימון אינו מוחק הצעה */
export const sameInput = (a: Project | null, b: Project): boolean => !!a && a.objects === b.objects && a.elements === b.elements && a.overrides === b.overrides && a.forces === b.forces && a.basis === b.basis && a.joints === b.joints && a.settings === b.settings && a.surfaces === b.surfaces;
export function look(target = RESERVE, up = false): Promise<Suggestion[] | null> {
  cancelSizing(); const p = get().p; set({ state: 'looking', done: 0, total: 0, label: '', list: null, for: p });
  return new Promise((ok) => {
    let list: Suggestion[] | null = null;
    const end = startSize({ p, target, up, catalog: getUserCatalog() }, (x) => { if (!x) { stop = null; set({ state: S.state === 'looking' && !S.round ? 'idle' : S.state, list }); if (!list) toast('החיפוש לא הושלם', true); ok(list); } else if ('list' in x) list = x.list; else set(x); });
    stop = () => { end(); stop = null; ok(null); };
  });
}
export function cancelSizing() { stop?.(); set({ state: 'idle', list: null, round: 0 }); }
const failing = () => { const m = get().m; return [...m.memberReports.values()].some((r) => r.status === 'fail') || m.issues.some((i) => i.code === 'SERVICE'); };
/** מחיל את מה שסומן, ומריץ אנליזה ובדיקות עד שהפרופילים עומדים */
export async function applyAndRun(picked: Suggestion[]): Promise<void> {
  if (!(await service())) { toast('מנוע החישוב אינו פועל, ולכן אי אפשר לאמת את הפרופילים', true); return; }
  let l = picked.filter((x) => x.to); if (!l.length) return; set({ state: 'applying', round: 1, list: null }); await runDone(); await checksDone(); await settled();
  for (let round = 1; l.length && round <= 4; round++) {
    set({ state: 'applying', round, list: null }); commit((p) => applySizes(p, l)); await settled(); if (get().failed) break;
    await runChecks(['analysis', 'members', 'thin', 'deflection', 'connections']); await settled(); const f = get().m.forces.state, more = f === 'partial' && collapsed(get().p.forces).size > 0; if (f !== 'complete' && !more) { set({ state: 'idle', round: 0 }); toast('הפרופילים הוחלו, והאנליזה לא הושלמה. הפירוט במסך האנליזה', true, true); return; }
    if (!more && !failing()) { set({ state: 'idle', round: 0 }); toast(round === 1 ? 'הפרופילים הוחלו, ואחרי אנליזה חדשה כולם עומדים במה שנבדק' : `אחרי ${round} סבבים כל הפרופילים עומדים במה שנבדק`, false, true); return; }
    set({ state: 'looking' }); const next = await look(RESERVE, true); if (!next) { set({ state: 'idle', round: 0 }); return; } l = next.filter((x) => x.to); set({ round });
  }
  set({ state: 'idle', round: 0, list: null }); if (failing()) toast('נשארו אלמנטים שאינם עומדים, ובסדרה שלהם אין פרופיל מתאים. כדאי לשנות מרווח, תמיכה או סוג פרופיל', true, true);
}
