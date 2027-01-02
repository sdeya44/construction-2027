import { describe, expect, it } from 'vitest';
import { adviceOf, finish, reasonsOf, type Env, type Phase } from '../src/checks/finish';
import type { Suggestion } from '../src/checks/sizing';
import type { Model } from '../src/connect/engine';
import type { ConnChoice, Project } from '../src/model/types';
import { proj } from './results';

/*
 * הלולאה מול מבנה מדומה: k הוא הקשיחות שהאנליזה ראתה. כאן נבדקים הסדר, העצירה והחזרה, בלי מנועי חישוב.
 * אותה לולאה עם שני המנועים נבדקת ב-tests/sweep/finish.test.ts.
 */
interface Fake { size: number; need: number; /** מחברים שנכשלים, ומה שיוצא כשמחזקים */ weak: string[]; cure?: (id: string) => boolean; /** חיזוק שמשנה קשיחות */ stiff?: string[]; clash?: string[]; dead?: boolean; drift?: boolean; fail?: string; /** המחברים עומדים רק מפרופיל זה */ host?: number; /** צירופים שלא הושלמו, כל עוד השלד חלש או תמיד */ part?: 'weak' | 'always' }
function world(f: Fake) {
  const log: Phase[] = [], st = { size: f.size, ran: -1, joints: {} as Record<string, ConnChoice>, stop: false, key: 0, seen: -1 };
  const model = (): Model => {
    const fresh = st.seen === st.key, bad = fresh && st.size < f.need, js = f.weak.map((id) => { const c = st.joints[id]; return [id, { id, type: { key: 'fin' }, problems: c && f.clash?.includes(id) ? ['מתנגש'] : [], site: { sec: { id: `m.${id}` }, main: { id: 'col' } }, report: fresh ? { status: c ? 'partial' : 'fail' } : null }] as const; });
    return { forcesValid: fresh, forces: { state: !fresh ? 'stale' : f.part === 'always' || (f.part && bad) ? 'partial' : 'complete', reasons: f.part ? ['חסרים צירופים'] : [] }, byId: new Map([['col', { role: 'column' }], ['raf', { role: 'rafter' }]]), joints: new Map(js), issues: [], memberReports: new Map(bad ? [['col', { id: 'col', status: 'fail' }]] : []) } as unknown as Model;
  };
  let p = { objects: [], elements: [], joints: st.joints, forces: {} } as unknown as Project;
  const env: Env = {
    now: () => ({ p, m: model() }), stopped: () => st.stop, say: (x) => { log.push(x); },
    put: async (g) => { const q = g({ ...p, elements: [{ id: 'col', profile: String(st.size) }] } as unknown as Project), n = Number(q.elements[0]!.profile); if (n !== st.size) { st.size = n; st.key++; } const was = JSON.stringify(st.joints); st.joints = q.joints; if (JSON.stringify(q.joints) !== was && f.stiff?.some((id) => q.joints[id] !== p.joints[id])) st.key++; p = { ...p, joints: q.joints }; return true; },
    run: async () => { if (f.fail) return f.fail; st.seen = st.key; return ''; },
    sizes: async () => [{ id: 'g', label: 'עמוד', profile: String(st.size), to: f.dead && !f.drift ? null : String(st.size + 1), state: 'fail', why: f.drift ? 'היסט ראש העמוד' : 'חתך', at: { elems: ['col'] }, members: ['col'] }, ...(f.dead ? [{ id: 'r', label: 'קורה', profile: 'x', to: null, state: 'fail', why: 'חתך', at: { elems: ['raf'] }, members: ['raf'] }] : [])] as unknown as Suggestion[],
    hosts: async () => f.host && st.size < f.host ? [{ id: 'g', label: 'קורה', profile: String(st.size), to: String(f.host), state: 'ok', why: 'מחבר', at: { elems: ['col'] }, members: ['col'] }] as unknown as Suggestion[] : [],
    joints: async (ids) => ({ joints: Object.fromEntries(ids.filter((id) => (!f.host || st.size >= f.host) && (f.cure?.(id) ?? true)).map((id) => [id, { type: 'fin', params: { t: 20 } }])) }),
  };
  return { env, log, st, now: () => p };
}
const all = { members: true, joints: true };
describe('לולאת ההשלמה', () => {
  it('קודם השלד, אנליזה אחרי כל שינוי בו, ורק אז המחברים', async () => {
    const w = world({ size: 1, need: 3, weak: ['a', 'b'] }), r = await finish(w.env, all);
    expect(w.log).toEqual(['analysis', 'members', 'analysis', 'members', 'analysis', 'joints']); expect(r).toMatchObject({ ok: true, runs: 3, members: [{ label: 'עמוד', from: '1', to: '3' }], joints: ['a', 'b'] });
  });
  it('חיזוק שמשנה קשיחות מריץ אנליזה, וחיזוק אחר לא', async () => {
    expect((await finish(world({ size: 3, need: 3, weak: ['a'] }).env, all)).runs).toBe(1); expect((await finish(world({ size: 3, need: 3, weak: ['a'], stiff: ['a'] }).env, all)).runs).toBe(2);
  });
  it('אין פרט או פרופיל שעומד: נעצרת, ומדווחת מה נשאר', async () => {
    const r = await finish(world({ size: 3, need: 3, weak: ['a', 'b'], cure: (id) => id === 'a' }).env, all); expect(r.ok).toBe(false); expect(r.why).toBe(''); expect(r.left.joints).toEqual(['b']);
    const q = await finish(world({ size: 1, need: 3, weak: [], dead: true }).env, all); expect(q.ok).toBe(false); expect(q.left.members).toEqual(['col']); expect(q.runs).toBe(1); expect(q.frame).toEqual(['עמוד 1', 'קורה x']);
  });
  it('עמוד אינו גדל בגלל היסט כשלקורה אין פתרון', async () => { const w = world({ size: 1, need: 3, weak: [], dead: true, drift: true }); await finish(w.env, all); expect(w.st.size).toBe(1); });
  it('פרט שנפגש עם השכן חוזר למה שהיה', async () => { const w = world({ size: 3, need: 3, weak: ['a', 'b'], clash: ['b'] }), r = await finish(w.env, all); expect(Object.keys(w.now().joints)).toEqual(['a']); expect(r.joints).toEqual(['a']); expect(r.left.joints).toEqual(['b']); });
  it('מספר האנליזות מוגבל, וכשל באנליזה עוצר עם הסיבה', async () => {
    const r = await finish(world({ size: 1, need: 99, weak: [] }).env, { ...all, runs: 4 }); expect(r).toMatchObject({ ok: false, runs: 4 }); expect(r.why).toContain('4'); expect((await finish(world({ size: 1, need: 3, weak: [], fail: 'המנוע כבוי' }).env, all)).why).toBe('המנוע כבוי');
  });
  it('צירופים שלא הושלמו: השלד גדל וממשיכים, והמחברים מחכים לתוצאה שלמה', async () => {
    expect(await finish(world({ size: 1, need: 3, weak: ['a'], part: 'weak' }).env, all)).toMatchObject({ ok: true, runs: 3, joints: ['a'] }); expect(await finish(world({ size: 3, need: 3, weak: ['a'], part: 'always' }).env, all)).toMatchObject({ ok: false, why: 'חסרים צירופים', joints: [] });
  });
  it('מחבר בלי פרט שעומד: הקורה גדלה, אנליזה, ואז החיזוק', async () => { expect(await finish(world({ size: 3, need: 3, weak: ['a'], host: 5 }).env, all)).toMatchObject({ ok: true, runs: 2, members: [{ label: 'קורה', from: '3', to: '5' }], joints: ['a'] }); });
  it('עצירה של המשתמש', async () => { const w = world({ size: 1, need: 3, weak: [] }), run = w.env.run; w.env.run = async () => { w.st.stop = true; return run(); }; expect((await finish(w.env, all)).why).toBe('הופסק'); });
});
describe('עצה כשאין פרופיל', () => {
  const bad = { members: ['S1/F0.RL0'], service: 0, joints: [], clash: 0, open: 0 };
  it('תמיכות שבוטלו מוצעות, עם ערכי ברירת המחדל', () => { const a = adviceOf(proj('shed'), bad); expect(a[0]!.set).toMatchObject({ fly: 2, lines: 2, hang: true, girtTop: true }); });
  it('כשהכול עומד, או כשהתמיכות קיימות, אין עצה', () => { const p = proj('shed'); expect(adviceOf(p, { ...bad, members: [] })).toEqual([]); const full = { ...p, objects: p.objects.map((o) => ({ ...o, params: { ...o.params, fly: 2, lines: 2, hang: true, girtTop: true } })) }; expect(adviceOf(full, bad)).toEqual([]); });
});
it('הסיבות מקובצות לפי סוג ובדיקה קובעת, מהחמורה לקלה', () => {
  const j = (id: string, util: number, governing: string) => [id, { id, type: { name: 'בסיס' }, site: { sec: { id: `e${id}` } }, report: { status: 'fail', maxUtil: util, governing } }] as const;
  const m = { byId: new Map([['x', { profile: 'IPE200' }]]), memberReports: new Map([['x', { rows: [{ name: 'קריסה' }], util: 1.1 }]]), joints: new Map([j('1', 1.2, 'בטון'), j('2', 1.4, 'בטון, U20'), j('3', 1.3, 'עוגן')]) } as unknown as Model;
  expect(reasonsOf({ forces: null } as unknown as Project, m, { members: ['x'], service: 0, joints: ['1', '2', '3'], clash: 0, open: 0 })).toEqual([{ label: 'בסיס', why: 'בטון', util: 1.4, n: 2, elems: ['e1', 'e2'] }, { label: 'בסיס', why: 'עוגן', util: 1.3, n: 1, elems: ['e3'] }, { label: 'IPE200', why: 'קריסה', util: 1.1, n: 1, elems: ['x'] }]);
});
