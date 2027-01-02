import { describe, expect, it } from 'vitest';
import { culprit } from '../src/checks/finish';
import { trouble } from '../src/checks/sizing';
import { derive } from '../src/connect/engine';
import type { Project } from '../src/model/types';
import { caseProject } from './sweep/cases';

/** סככה במפתח 24: אלכסון קשירה בגג, L60x8 על אגף Z300x80x25x3 */
const base = caseProject({ name: '', params: { span: 24000, column: 'IPE600', rafter: 'IPE500', purlin: 'Z300x80x25x3', hangP: 'L60x8' } }), A = 'S1/HRL0.1.2.DD:a', B = 'S1/HRL0.1.2.DD:b';
const withBolts = (params: object, tip?: number, ids = [A, B]): Project => ({ ...base, objects: base.objects.map((o) => ({ ...o, params: { ...o.params, ...(tip ? { hangTip: tip } : {}) } })), joints: Object.fromEntries(ids.map((id) => [id, { type: 'hangBolt', params: { d: 12, e: 20, ...params } }])), loads: { [A]: { T: 44.9 } } }) as Project;
const rows = (p: Project) => new Map(derive(p).joints.get(A)!.report!.rows.map((r) => [r.name, r]));
describe('שני ברגים באלכסון קשירה', () => {
  it('בורג אחד: כמו קודם, גם בפרט שנשמר בלי מספר ברגים', () => { const r = rows(withBolts({})); expect(r.get('גזירת הבורג')!.Rd).toBeCloseTo(32.37, 1); expect(r.get('לחץ דופן באגף הפטה')!.Rd).toBeCloseTo(29.52, 1); });
  it('שני ברגים: לפי חישוב ידני', () => {
    const r = rows(withBolts({ rows: 2, p: 40 }, 70)), f = r.get('לחץ דופן באגף הפטה')!; expect(r.get('גזירת הברגים')!.Rd).toBeCloseTo((2 * 0.6 * 800 * 84.3) / 1.25 / 1000, 0);
    // הבורג הראשון 50 מ"מ מהשפה, השני קרוב אליה ב-40·sin. αb = e/3d, עד 1
    const free = Number(/ו-(\d+)/.exec(f.note!)![1]); expect(free).toBeGreaterThanOrEqual(20); expect(free).toBeLessThan(30); expect(f.Rd).toBeGreaterThan((2.5 * 410 * 12 * 3 * (1 + (free - 0.5) / 36)) / 1.25 / 1000 - 0.01); expect(f.Rd).toBeLessThan((2.5 * 410 * 12 * 3 * (1 + (free + 0.5) / 36)) / 1.25 / 1000 + 0.01);
    // זוויתן: הבורג הפנימי חזק בלחץ דופן יותר מבגזירה, ולכן לפי 3.7 הקבוצה היא פעמיים החלש. α בקצה 20/39, k1=2.5
    expect(r.get('לחץ דופן בזוויתן')!.Rd).toBeCloseTo((2 * 2.5 * 410 * 12 * 8 * (20 / 39)) / 1.25 / 1000, 1); expect(r.size).toBe(5);
  });
  it('אין מקום על האגף: שגיאה, ולא בורג באוויר', () => expect(derive(withBolts({ d: 16, e: 30, rows: 2, p: 55 })).joints.get(A)!.error).toContain('אין מקום'));
  it('הזוויתן המוארך פוגע בשכן שלו, והבעיה נתפסת ומיוחסת לקצה הנכון. הרחקה של 20 מ"מ פותרת', () => {
    const m = derive(withBolts({ rows: 2, p: 40 })), l = [...trouble(m)]; expect(l).toEqual(['S1/HRL0.1.2.1|S1/HRL0.1.2.DD']); expect(culprit(m, l[0]!, [A, B])).toEqual([A]); expect(culprit(m, l[0]!, [B, A])).toEqual([A]);
    expect([...trouble(derive(withBolts({ rows: 2, p: 40 }, 70)))]).toEqual([]);
  });
  it('מרחק ברירת המחדל: הגאומטריה זהה לקובץ בלי הפרמטר', () => { const { hangTip: _, ...old } = base.objects[0]!.params as Record<string, never>; expect(derive({ ...base, objects: [{ ...base.objects[0]!, params: old }] }).elems).toEqual(derive(base).elems); });
});
