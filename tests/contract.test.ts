import { resolve } from '../src/basis';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { plan } from '../src/analysis/contract';
import { buildAnalysisModel } from '../src/analysis/model';
import * as A from '../src/app/actions';
import { parseProject } from '../src/app/files';
import { get, load, releaseRefusals } from '../src/app/store';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { GENERATORS } from '../src/structures';
import { proj, resultsFor } from './results';

const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); };
const code = () => releaseRefusals(get(), 'production').filter((r) => r.code === 'RELEASE_BLOCKED').length;
type R = ReturnType<typeof resultsFor>;

/** ששת המקרים מביקורת e91c4c9. לפני התיקון כולם נקלטו כתקפים. */
describe('תוצאות חסרות או זרות', () => {
  const p = proj('shed'); let full: R;
  beforeAll(() => { full = resultsFor(p); });
  const put = async (f: (r: R) => void) => { load(p); const r = structuredClone(full); f(r); const s = A.importForces(JSON.stringify(r)); await idle(); return s; };
  it('קובץ מלא: כל קצה בכל צירוף', async () => { const s = await put(() => {}); expect(s).toMatchObject({ state: 'complete', reasons: [], rows: 313 * 88 + 200 * 40, need: 313 * 88 + 200 * 40 }); expect(get().m.forces.state).toBe('complete'); });
  it.each<[string, (r: R) => void, RegExp]>([
    ['צירוף אחד לכל המודל', (r) => { r.ends = r.ends.filter((e) => e.combo === 'U1X+'); }, /חסרים 127 מתוך 128 צירופי הרס/],
    ['כל הצירופים חוץ מאחד', (r) => { r.ends = r.ends.filter((e) => e.combo !== 'U36'); }, /חסרים 1 מתוך 128/],
    ['מחבר אחד בלבד', (r) => { r.ends = r.ends.filter((e) => e.joint === 'S1/F0.C0:a'); }, /חסרים כוחות ל-312 מתוך 313 קצוות, ב-240 מחברים/],
    ['אלמנט אחד משני האלמנטים בסמך', (r) => { const two = r.ends.find((e) => r.ends.some((x) => x.joint === e.joint && x.member !== e.member))!; r.ends = r.ends.filter((e) => e.joint !== two.joint || e.member !== two.member); }, /חסרים כוחות ל-1 מתוך 313/],
    ['צירוף שנמחק גם מהשורות וגם מהדוח', (r) => { r.ends = r.ends.filter((e) => e.combo !== 'U36'); r.report!.combos = r.report!.combos.filter((c) => c.id !== 'U36'); }, /בדוח ההרצה חסרים 1 מתוך 169/],
    ['צירוף שירות חסר בדוח', (r) => { r.report!.combos = r.report!.combos.filter((c) => c.id !== 'S19'); }, /בדוח ההרצה חסרים 1/],
    ['בלי דוח', (r) => { delete r.report; }, /אין בקובץ דוח/],
    ['בלי חתימת נתוני החישוב', (r) => { delete r.inputKey; delete r.loadsKey; }, /אין חתימה/],
  ])('%s: נקלט כחלקי וחוסם שחרור', async (_n, f, why) => {
    const s = await put(f); expect(s.state).toBe('partial'); expect(s.reasons.join('\n')).toMatch(why); expect(get().m.issues.find((i) => i.code === 'FORCES_PARTIAL')?.severity).toBe('error'); expect(code()).toBe(1);
    // המצב נשמר גם אחרי שמירה ופתיחה, ואינו תלוי בהודעה מהקליטה
    expect(derive(parseProject(JSON.stringify(get().p))).forces.state).toBe('partial');
  });
  it.each<[string, (r: R) => void, RegExp]>([
    ['אלמנט שאינו קיים', (r) => { const q = r.ends[0]!, { joint, member } = q; for (const e of r.ends) if (e.joint === joint && e.member === member) e.member = 'אין'; }, /אלמנטים שאינם בצומת/],
    ['אלמנט קיים בצומת הלא נכון', (r) => { const q = r.ends[0]!, { joint, member } = q; for (const e of r.ends) if (e.joint === joint && e.member === member) e.member = 'S1/F2.C0'; }, /אלמנטים שאינם בצומת/],
    ['צומת שאינו קיים', (r) => { const { joint } = r.ends[0]!; for (const e of r.ends) if (e.joint === joint) e.joint = 'אין'; }, /1 צמתים שאינם במודל/],
    ['צירוף שאינו נדרש', (r) => { for (const e of r.ends) if (e.combo === 'U36') e.combo = 'U99'; }, /U99/],
    ['נתוני חישוב אחרים', (r) => { r.inputKey = 'i1-x'; }, /מנתוני חישוב אחרים/],
  ])('%s: נדחה', async (_n, f, why) => { await expect(put(f)).rejects.toThrow(why); expect(get().p.forces).toBeNull(); });
  it('שינוי עומסים או מודל מוציא משימוש, גם כשחתימת העומסים חסרה', async () => {
    await put(() => {}); A.setBasis('vb', 39); await idle(); expect(get().m.forces.state).toBe('stale'); expect(get().m.forcesValid).toBe(false); expect(code()).toBe(1);
    await put((r) => { delete r.loadsKey; }); expect(get().m.forces.state).toBe('complete'); A.setBasis('vb', 39); await idle(); expect(get().m.forces.state).toBe('stale');
    A.setBasis('vb', 30); await idle(); expect(get().m.forces.state).toBe('complete'); A.setSource(['vb', 'dead'], 'ת"י 414'); await idle(); expect(get().m.forces.state).toBe('complete');
    A.setParam('S1', 'height', 7000); await idle(); expect(get().m.forces.state).toBe('stale');
  });
  it('רשומה פגומה או זרה בתוך פרויקט שמור אינה בשימוש', async () => {
    await put(() => {}); const j = Object.keys(get().p.forces!.joints)[0]!;
    for (const f of [(q: Project) => { (q.forces!.joints[j]![0] as { N: unknown }).N = null; }, (q: Project) => { q.forces!.joints[j]!.push(q.forces!.joints[j]![0]!); }, (q: Project) => { q.forces!.joints.אין = q.forces!.joints[j]!; }]) { const q = JSON.parse(JSON.stringify(get().p)) as Project; f(q); const m = derive(parseProject(JSON.stringify(q))); expect(m.forces.state).toBe('invalid'); expect(m.forcesValid).toBe(false); }
  });
});

describe('רשימת הצירופים הנדרשת', () => {
  const { actions: base, factors: F } = resolve(newProject().basis), M = buildAnalysisModel(proj('shed'), derive(proj('shed'))).model;
  it('נקבעת מהעומסים ומהגג, וזהה לזו של המנוע (engine/tests/plans.json)', () => {
    const list = [2, 4.99, 5, 5.71, 15, 30].flatMap((slope) => [{ wind: true, live: 0.5, snow: 0 }, { wind: true, live: 0, snow: 0 }, { wind: true, live: 0.5, snow: 0.4 }, { wind: true, live: 0, snow: 0.4 }, { wind: false, live: 0.5, snow: 0.4 }, { wind: false, live: 0, snow: 0 }].map((actions) => ({ slope, actions, roof: 'shed', combos: plan({ ...base, ...actions }, F, [{ ...M.shapes[0]!, slope }], [], true) })));
    // גג פתוח: אותם צירופים, עם מצבי 7.3 והלחץ המקומי לפטות. המודלים עצמם נוצרים ב-openwind.test.ts
    for (const roof of ['open', 'open-mono']) for (const slope of [2, 5.71, 30]) for (const actions of [{ wind: true, live: 0.5, snow: 0 }, { wind: true, live: 0.5, snow: 0.4 }]) list.push({ slope, actions, roof, combos: plan({ ...base, ...actions }, F, [{ ...(JSON.parse(readFileSync(`engine/tests/${roof}.json`, 'utf8')) as typeof M).shapes[0]!, slope }], [], true) });
    const f = 'engine/tests/plans.json'; if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(list)); expect(JSON.parse(JSON.stringify(list))).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
  it('בלי אזורי רוח אין רשימה', () => { expect(plan(base, F, [], [])).toBeNull(); expect(plan(base, F, M.shapes, ['x'])).toBeNull(); expect(plan({ ...base, wind: false }, F, [], [])).not.toBeNull(); });
  it('הקצוות הנדרשים הם האלמנטים שבצומת, בכל המחוללים שיש להם מודל', () => {
    let n = 0; for (const g of GENERATORS) { const p = proj(g.key), m = derive(p), b = buildAnalysisModel(p, m); if (b.problems.length) continue; n++; for (const e of b.model.ends) { const s = m.joints.get(e.joint)!.site; expect([s.sec.id, s.sec2?.id]).toContain(e.member); } expect(new Set(b.model.ends.map((e) => `${e.joint}|${e.member}`)).size).toBe(b.model.ends.length); } expect(n).toBeGreaterThan(0);
  });
});
