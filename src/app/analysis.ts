import { useSyncExternalStore } from 'react';
import { buildAnalysisModel, type AnalysisModel, type Stop } from '../analysis/model';
import { crossing } from '../analysis/crossing';
import { resolve } from '../basis';
import type { Model } from '../connect/engine';
import { readReport } from '../connect/forces';
import type { AnalysisReport, Project } from '../model/types';
import { importForces, patchSurface, setBasis, setParam } from './actions';
import { goto, openJoint, select, setUi, toast } from './store';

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
/** חסימה אחת, עם מה שאפשר לעשות בה. כל תיקון הוא בחירה של המשתמש, כי הוא משנה את המבנה או את העומס */
export interface Block { text: string; list: string[]; fixes: { label: string; run: () => void }[] }
const basis = { label: 'להגדרות הרוח', run: () => setUi({ dialog: 'basis' }) };
/** בחירה מפורשת: התוצאה היא כבידה וסטיית עמודים בלבד */
const calm = { label: 'חישוב בלי רוח', run: () => { setBasis('wind', false, 'המשתמש בחר: אין עדיין רוח לבניין קומות'); toast('הרוח אינה נכללת. התוצאה היא לכבידה ולסטיית עמודים בלבד', false, true); } };
function blocksOf(p: Project, problems: string[], stops: Stop[]): Block[] {
  const by = new Map(stops.map((s) => [s.text, s])), clad = stops.filter((s) => s.kind === 'clad'), ids = clad.flatMap((s) => s.ids), bare = p.objects.filter((o) => o.params.girts === false && ids.some((i) => i.startsWith(`${o.id}/`))), front = p.objects.filter((o) => o.params.girts !== false && o.params.gable === false && ids.some((i) => i === `${o.id}/wall.F` || i === `${o.id}/wall.B`)), out: Block[] = [];
  for (const text of problems) {
    const s = by.get(text);
    if (s?.kind === 'clad') {
      if (s !== clad[0]) continue;
      out.push({ text: clad.length === 1 ? text : `ב-${clad.length} קירות יש חיפוי שהעומס שלו אינו מגיע לשלד, כי אין שם מספיק פטות`, list: clad.length === 1 ? [] : clad.map((x) => x.text.split(':')[0]!), fixes: [...(bare.length ? [{ label: 'החזרת פטות הקיר', run: () => bare.forEach((o) => setParam(o.id, 'girts', true)) }] : []), ...(front.length ? [{ label: 'החזרת עמודי החזית והפטות', run: () => front.forEach((o) => setParam(o.id, 'gable', true)) }] : []), { label: clad.length === 1 ? 'הסרת החיפוי מהקיר' : 'הסרת החיפוי מהקירות', run: () => patchSurface(ids, { on: false }) }] });
    } else if (s) out.push({ text, list: [], fixes: [{ label: s.ids.length === 1 ? 'למחבר' : 'למחבר הראשון', run: () => openJoint(s.ids[0]!) }, ...(s.ids.length > 1 ? [{ label: 'לרשימת המחברים', run: () => goto('joints') }] : [])] });
    else out.push({ text, list: [], fixes: /^אין עדיין חישוב רוח/.test(text) ? [calm, basis] : /רוח|שלג/.test(text) ? [basis] : [] });
  }
  return out;
}
/** המודל לחישוב, ומה מונע את ההרצה. כאן נאסף כל מה שידוע לפני החישוב, גם סירובים של המנוע עצמו */
export function analysisInput(p: Project, m: Model): { model: AnalysisModel | null; problems: string[]; blocks: Block[]; notes: string[] } {
  try {
    const b = buildAnalysisModel(p, m), noWind = resolve(p.basis).actions.wind && (b.model.noWind.length > 0 || !b.model.shapes.length);
    const steep = resolve(p.basis).actions.snow > 0 && b.model.shapes.some((s) => s.slope > 30), problems = [...b.problems, ...(steep ? ['שלג על גג בשיפוע מעל 30° אינו נתמך'] : []), ...(noWind ? [`אין עדיין חישוב רוח ל${b.model.noWind.length ? `: ${b.model.noWind.join(', ')}` : 'מבנה הזה'}. אפשר לסמן בהגדרות ההנדסיות שרוח לא נכללת, ולקבל אנליזה בלעדיה`] : [])];
    const X = problems.length ? [] : crossing(b.model), hit = X.length ? m.byId.get(X[0]![1]) : undefined; if (X.length) { const text = `${X.length} נקודות חיבור נופלות על אלמנט שאינו מחובר אליהן${hit ? `, למשל על ${hit.label} ${hit.profile}` : ''}. מוסיפים שם מחבר, או מזיזים אחד מהאלמנטים`; problems.push(text); return { ...b, problems, blocks: [{ text, list: [], fixes: hit ? [{ label: 'סימון האלמנט', run: () => select([hit.id]) }] : [] }] }; }
    if (!problems.length && !b.model.combos) problems.push('אי אפשר להרכיב את צירופי העומסים לשיפוע הגג הזה'); return { ...b, problems, blocks: blocksOf(p, problems, b.stops) };
  } catch (e) { return { model: null, problems: [(e as Error).message], blocks: [{ text: (e as Error).message, list: [], fixes: [] }], notes: [] }; }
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
const parseLost = (text: string): number => readReport(JSON.parse(text) as { report?: unknown })?.combos.filter((c) => !c.ok).length ?? 0;
/** תוצאה מהשירות או מקובץ. הרצה שלא הושלמה מוצגת, ואינה נקלטת. */
export function take(text: string) {
  set({ error: '', report: null });
  try { const s = importForces(text); if (s.state === 'complete') toast('כוחות האנליזה נקלטו, וכל המחברים נבדקים מולם', false, true); else { const bad = parseLost(text); toast(bad ? `${bad} צירופים לא הושלמו. הכוחות של השאר נקלטו לטיוטה בלבד` : 'הכוחות נקלטו כתוצאה חלקית, לטיוטה בלבד', true, true); } }
  catch (e) {
    let report: AnalysisReport | null = null; try { const r = readReport(JSON.parse(text) as { report?: unknown }); if (r && r.status !== 'ok') report = r; } catch { /* אין דוח קריא */ }
    set({ error: (e as Error).message, report });
  }
}
