import { useSyncExternalStore } from 'react';
import { buildAnalysisModel, type AnalysisModel } from '../analysis/model';
import { resolve } from '../basis';
import type { Model } from '../connect/engine';
import { readReport } from '../connect/forces';
import type { AnalysisReport, Project } from '../model/types';
import { importForces } from './actions';
import { toast } from './store';

/*
 * החיבור לשירות האנליזה המקומי. השירות מגיש את הדף עצמו, ולכן הכתובות יחסיות.
 * ההרצה נמשכת גם כשעוברים ללשונית אחרת.
 */
export interface Versions { OpenSees: string; PyNite: string; eurocodepy: string }
export interface Run { service: Versions | null | 'checking'; state: 'idle' | 'running'; done: number; total: number; error: string; /** דוח של הרצה שלא נקלטה */ report: AnalysisReport | null }
let R: Run = { service: 'checking', state: 'idle', done: 0, total: 0, error: '', report: null };
const subs = new Set<() => void>(), set = (n: Partial<Run>) => { R = { ...R, ...n }; subs.forEach((f) => f()); };
export const useRun = (): Run => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => R);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call(path: string, body?: unknown): Promise<Response> {
  let r: Response;
  try { r = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('אין קשר לשירות האנליזה. ייתכן שהחלון שלו נסגר'); }
  if (!r.ok) throw new Error(await r.json().then((x: { error?: string }) => x.error, () => undefined) ?? `שירות האנליזה החזיר שגיאה ${r.status}`);
  return r;
}
/** המודל לחישוב, ומה מונע את ההרצה */
export function analysisInput(p: Project, m: Model): { model: AnalysisModel | null; problems: string[]; notes: string[] } {
  try {
    const b = buildAnalysisModel(p, m), noWind = resolve(p.basis).actions.wind && (b.model.noWind.length > 0 || !b.model.shapes.length);
    return { ...b, problems: [...b.problems, ...(noWind ? [`אין עדיין חישוב רוח ל${b.model.noWind.length ? `: ${b.model.noWind.join(', ')}` : 'מבנה הזה'}. אפשר לסמן בהגדרות ההנדסיות שרוח לא נכללת, ולקבל אנליזה בלעדיה`] : [])] };
  } catch (e) { return { model: null, problems: [(e as Error).message], notes: [] }; }
}
/** האם השירות פועל עכשיו */
export const service = async (): Promise<boolean> => { await probe(); return !!R.service && R.service !== 'checking'; };
export async function probe() {
  if (!location.protocol.startsWith('http')) { set({ service: null }); return; }
  try { const x = await (await call('/api/health')).json() as { service?: string; versions?: Versions }; set({ service: x.service === 'k27-analysis/1' && x.versions ? x.versions : null }); } catch { set({ service: null }); }
}
/** מחזיר הסבר אם ההרצה לא נקלטה במלואה */
export async function runAnalysis(model: AnalysisModel): Promise<string> {
  if (R.state === 'running') return 'אנליזה אחרת כבר רצה'; set({ state: 'running', done: 0, total: 0, error: '', report: null });
  try {
    const { id } = await (await call('/api/run', model)).json() as { id: number };
    for (;;) {
      await wait(400); const j = await (await call('/api/job')).json() as { id: number; state: string; done: number; total: number; error: string };
      if (j.id !== id) throw new Error('הרצה אחרת החליפה את ההרצה הזו'); set({ done: j.done, total: j.total });
      if (j.state === 'error') throw new Error(j.error); if (j.state === 'cancelled') { set({ state: 'idle' }); toast('האנליזה הופסקה'); return 'האנליזה הופסקה'; }
      if (j.state === 'done') break;
    }
    take(await (await call('/api/result')).text());
  } catch (e) { set({ error: (e as Error).message }); }
  set({ state: 'idle' }); return R.error;
}
/** עוצר הרצה פעילה ומחכה שתסתיים, לפני שמשנים את המודל מתחתיה */
export async function runDone(): Promise<void> { if (R.state === 'running') cancelRun(); while (R.state === 'running') await wait(100); }
export const cancelRun = () => void call('/api/cancel', {}).catch((e: Error) => set({ error: e.message }));
/** תוצאה מהשירות או מקובץ. הרצה שלא הושלמה מוצגת, ואינה נקלטת. */
export function take(text: string) {
  set({ error: '', report: null });
  try { const s = importForces(text); if (s.state === 'complete') toast('כוחות האנליזה נקלטו, וכל המחברים נבדקים מולם', false, true); else toast('הכוחות נקלטו כתוצאה חלקית, לטיוטה בלבד', true, true); }
  catch (e) {
    let report: AnalysisReport | null = null; try { const r = readReport(JSON.parse(text) as { report?: unknown }); if (r && r.status !== 'ok') report = r; } catch { /* אין דוח קריא */ }
    set({ error: (e as Error).message, report });
  }
}
