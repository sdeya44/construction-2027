import { useSyncExternalStore } from 'react';
import { RUNS } from '../checks/centre';
import { accept, plans, type Plan } from '../checks/advice';
import { hostSizes } from '../checks/host';
import { applySizes, type Suggestion } from '../checks/sizing';
import { finish, weakJoints, type Env, type Options, type Outcome, type Phase } from '../checks/finish';
import { strengthenMany } from '../connect/design';
import { isStudio } from '../connect/studio';
import type { Project } from '../model/types';
import { cancelRun, runDone, service } from './analysis';
import { blockedTypes, getCuration } from './catalog-curation';
import { checksDone, markRuns, runChecks, blockedBy } from './checks';
import { compute, sizeGroup } from './connector';
import { cancelSizing, look, RESERVE, sameInput } from './sizing';
import { commit, get, settled, toast } from './store';

/* השלמת התכן במסך: מצב, עצירה, סיכום וחזרה. הלולאה עצמה ב-checks/finish.ts */
export interface Work { on: boolean; phase: Phase | null; run: number; text: string; done: number; total: number; result: Outcome | null; /** הפרויקט לפני ואחרי, כדי שאפשר יהיה לחזור בפעולה אחת */ before: Project | null; after: Project | null; /** שינויים שמחכים לאישור */ plans: Plan[] }
let W: Work = { on: false, phase: null, run: 0, text: '', done: 0, total: 0, result: null, before: null, after: null, plans: [] }, halt = false;
const subs = new Set<() => void>(), set = (n: Partial<Work>) => { W = { ...W, ...n }; subs.forEach((f) => f()); };
export const useFinish = (): Work => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => W);
export const finishing = () => W.on;
export function stopFinish() { if (!W.on) return; halt = true; set({ text: 'עוצר' }); if (W.phase === 'analysis') cancelRun(); if (W.phase === 'members') cancelSizing(); }
/** חזרה למה שהיה לפני ההשלמה, כפעולה אחת שגם אותה אפשר לבטל */
export function revertFinish() { const b = W.before; if (!b) return; commit(() => b); set({ result: null, before: null, after: null }); toast('הפרויקט חזר למצב שלפני ההשלמה'); }
export const dismissFinish = () => set({ result: null, before: null, after: null });

const tick = () => new Promise((r) => setTimeout(r));
function env(): Env {
  let seen = get().p; const mine = () => sameInput(seen, get().p);
  return {
    now: () => { const s = get(); return { p: s.p, m: s.m }; }, stopped: () => halt, say: (phase, run, text) => set({ phase, run, text, done: 0, total: 0 }),
    put: async (f) => { if (!mine()) return false; commit(f); await settled(); seen = get().p; return !get().failed; },
    run: async () => { if (!mine()) return 'הפרויקט השתנה בזמן העבודה'; if (!(await service())) return 'מנוע החישוב אינו פועל. מפעילים את KAYAN 2027 מהסמל בשולחן העבודה'; await runChecks([...RUNS]); await settled(); seen = get().p; return blockedBy('analysis'); },
    sizes: async () => (await look(RESERVE, true)),
    hosts: async (ids) => { const { p, m } = get(), g = hostSizes(p, m, ids, blockedTypes(getCuration())); let r = g.next(); while (!r.done) { await tick(); if (halt) return null; r = g.next(); } return r.value; },
    joints: async (ids) => {
      const { p, m } = get(), studio = ids.filter((id) => isStudio(m.joints.get(id)?.type?.key)), own = ids.filter((id) => !studio.includes(id)); set({ total: ids.length });
      const sized = await sizeGroup(p, studio), g = strengthenMany(p, m, own, blockedTypes(getCuration())); let r = g.next();
      while (!r.done) { set({ done: studio.length + r.value }); await tick(); if (halt) return null; r = g.next(); }
      return { joints: { ...sized.joints, ...r.value }, details: sized.details };
    },
  };
}
/** מריץ עד שכל מה שנבדק עומד, או עד שאין מה לשפר. מחזיר null אם הלולאה כבר רצה */
export async function runFinish(o: Options): Promise<Outcome | null> {
  if (W.on) return null; halt = false; const before = get().p; set({ on: true, phase: null, run: 0, text: 'מתחיל', done: 0, total: 0, result: null, before: null, after: null, plans: [] });
  try {
    await checksDone(); await settled(); const r = await finish(env(), o), { p, m } = get();
    const studio = r.joints.filter((id) => isStudio(m.joints.get(id)?.type?.key)); if (studio.length) { await compute(studio); await settled(); }
    if (m.forcesValid && !get().failed) markRuns([...RUNS]); const touched = r.members.length + r.joints.length > 0; set({ result: r, before: touched ? before : null, after: p });
    if (!r.ok && o.members && o.joints && !halt) { set({ phase: 'joints', text: 'מחפש פתרון למה שנשאר', done: 0, total: 0 }); const g = plans(p, m, r); let x = g.next(); while (!x.done) { await tick(); if (halt) break; x = g.next(); } if (x.done && sameInput(p, get().p)) set({ plans: x.value }); }
    return r;
  } catch (e) { toast(`ההשלמה נעצרה: ${(e as Error).message}`, true); return null; } finally { set({ on: false, phase: null }); }
}
/** מחיל את השינויים שאושרו ומשלים שוב. החזרה היא תמיד למצב שלפני ההשלמה הראשונה */
export async function acceptPlans(l: Plan[]): Promise<void> {
  const now = get().p, first = W.before ?? now; if (W.on || !l.length || !W.after || !sameInput(W.after, now)) return;
  commit(() => accept(l, first, now, new Date().toISOString(), now.meta.designer || now.meta.drawnBy)); await settled(); if (get().failed) return; if (await runFinish({ members: true, joints: true })) set({ before: first });
}
/** מחיל את הפרופילים שסומנו, ומגדיל עוד אם האנליזה החדשה דורשת. המחברים אינם משתנים */
export async function applySizing(picked: Suggestion[]): Promise<void> {
  if (W.on || !picked.some((x) => x.to)) return; if (!(await service())) { toast('מנוע החישוב אינו פועל, ולכן אי אפשר לאמת את הפרופילים', true); return; }
  await runDone(); await checksDone(); await settled(); const before = get().p; commit((p) => applySizes(p, picked)); await settled(); if (get().failed) return;
  const r = await runFinish({ members: true, joints: false, runs: 5 }); if (!r) return; set({ before, after: get().p }); const l = r.left;
  if (r.why) toast(`הפרופילים הוחלו, והאנליזה לא הושלמה. ${r.why}`, true, true); else if (l.members.length + l.service) toast('נשארו אלמנטים שאינם עומדים, ובסדרה שלהם אין פרופיל מתאים. כדאי לשנות מרווח, תמיכה או סוג פרופיל', true, true);
  else toast(r.runs === 1 ? 'הפרופילים הוחלו, ואחרי אנליזה חדשה כולם עומדים במה שנבדק' : `אחרי ${r.runs} סבבים כל הפרופילים עומדים במה שנבדק`, false, true);
}
/** חיזוק כל המחברים שנכשלו. כשהקשיחות של ברך או בסיס משתנה האנליזה רצה שוב */
export async function strengthenAll(): Promise<void> {
  if (!weakJoints(get().m).length) return; const r = await runFinish({ members: false, joints: true, runs: 4 }); if (!r) return; const n = r.joints.length, left = r.left.joints.length;
  toast(r.why ? `${n ? `${n} מחברים חוזקו. ` : ''}${r.why}` : n ? `${n} מחברים חוזקו ועומדים במה שנבדק${left ? `. ל-${left} לא נמצא פרט שעומד` : ''}` : 'לא נמצא חיזוק שעומד. כדאי להחליף פרופיל או סוג מחבר', !n || !!r.why, n > 0);
}
