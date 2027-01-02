import { describe, expect, it } from 'vitest';
import { valueOf } from '../src/basis';
import { accept, gapOf, sheetFor, spacing, type Plan } from '../src/checks/advice';
import { otherFamilies, otherSeries } from '../src/checks/family';
import { FELL, type Suggestion } from '../src/checks/sizing';
import { derive } from '../src/connect/engine';
import type { Project } from '../src/model/types';
import { caseProject } from './sweep/cases';

const p = caseProject({ name: '', params: {} }), o = p.objects[0]!, m = derive(p);
const short = (key: string, near: number) => ({ id: `S1.${key}`, label: key, at: { obj: 'S1', key }, near, util: 3, state: 'fail', to: null }) as unknown as Suggestion;
describe('מרווח פטות', () => {
  it('נמדד מהמבנה, ולא מהערך שנקבע', () => { const g = gapOf(p, o, 'purlin'); expect(g).toBeLessThan(1500); expect(g).toBeGreaterThan(1300); expect(gapOf(p, { ...o, rot: 30, origin: { x: 5000, y: 0, z: 0 } }, 'purlin')).toBeCloseTo(g, 3); });
  it('קטן לפי הפרופיל הטוב ביותר שנוסה, והמרווח בפועל באמת יורד', () => {
    const x = spacing(p, m, [short('girt', 1.22), short('purlin', 1.01)])!, q = x.apply(p, '', ''); expect(x.rows.map((r) => r.from)).toEqual(['1500', '1500']);
    expect(gapOf(q, q.objects[0]!, 'girt')).toBeLessThanOrEqual((gapOf(p, o, 'girt') * 0.95) / 1.22); expect(gapOf(q, q.objects[0]!, 'purlin')).toBeLessThanOrEqual((gapOf(p, o, 'purlin') * 0.95) / 1.02); expect(derive(q).issues.filter((i) => i.code === 'CLASH')).toEqual([]);
  });
  it('לא מוצע מרווח קטן מ-800', () => { expect(spacing(p, m, [short('girt', 2)])).toBeNull(); expect(spacing(p, m, [short('girt', 1.6)])!.rows[0]!.to).toMatch(/^(8|9)\d\d$/); });
  it('קבוצה שאינה פטה אינה מקבלת הצעת מרווח', () => expect(spacing(p, m, [short('post', 1.3)])).toBeNull());
});
describe('אישור', () => {
  const plan = (id: string): Plan => ({ id, title: '', why: '', rows: [], apply: (x) => ({ ...x, name: id }) as Project }), before = { ...p, joints: {} }, now = { ...p, joints: { a: { type: 'fin' } } } as Project;
  it('יסוד שומר את המחברים שחוזקו, ומרווח מחזיר אותם', () => { expect(accept([plan('foot')], before, now, '', '').joints).toEqual(now.joints); expect(accept([plan('spacing'), plan('foot')], before, now, '', '').joints).toEqual({}); expect(valueOf(before.basis, 'footL')).toBe(1000); expect(accept([plan('series.S1.purlin')], before, now, '', '').joints).toEqual({}); });
});
describe('קשיחות החיפוי', () => {
  const mm = (S: number, need: number, own = false) => ({ byId: new Map([['a', { role: 'girt' }]]), memberReports: new Map([['a', { id: 'a', sheet: { S, need, own } }]]) }) as unknown as Parameters<typeof sheetFor>[0], s = { t: 0.6, zinc: 0.04 };
  it('מספיקה: הפח אינו משתנה', () => expect(sheetFor(mm(3000, 2000), 'girt', 0.8, s)).toBe(0.6));
  it('חסרה: עובי לפי t בחזקת 1.5, וב-t החדש הקשיחות באמת מספיקה', () => { const t = sheetFor(mm(3000, 2900), 'girt', 0.7, s)!; expect(t).toBe(0.8); expect(3000 * 0.7 * ((t - 0.04) / 0.56) ** 1.5).toBeGreaterThan(2900); expect(3000 * 0.7 * ((t - 0.1 - 0.04) / 0.56) ** 1.5).toBeLessThan(2900 * 1.02); });
  it('קשיחות שנמסרה ביד, או חוסר שפח של 1 מ"מ אינו סוגר: אין הצעה', () => { expect(sheetFor(mm(3000, 2900, true), 'girt', 0.7, s)).toBeNull(); expect(sheetFor(mm(3000, 2900), 'girt', 0.3, s)).toBeNull(); });
  it('פטה שנכשלה אך החיפוי אינו יכול להחזיק אותה במרווח קטן: אין הצעת מרווח', () => { const id = [...m.byId.values()].find((e) => e.role === 'girt')!.id, bad = { ...m, memberReports: new Map([[id, { id, sheet: { S: 1, need: 1, own: true } }]]) } as unknown as typeof m; expect(spacing(p, bad, [short('girt', 1.22)])).toBeNull(); });
});
describe('סדרת פרופילים אחרת', () => {
  const g = (key: string, profile: string) => ({ ...short(key, 1.2), profile }) as Suggestion;
  it('עמוד וקורה מתחלפים רק בין I ל-H. פטה גם בצינור', () => { expect(otherFamilies(p, g('column', 'IPE550'))).toEqual(['HEA', 'HEB', 'HEM']); expect(otherFamilies(p, g('rafter', 'HEA400'))).toEqual(['IPE', 'HEB', 'HEM']); expect(otherFamilies(p, g('purlin', 'Z300x80x25x3'))).toContain('RHS'); expect(otherFamilies(p, { ...g('x', 'IPE200'), at: { elems: ['a'] } })).toEqual([]); });
  it('בלי כוחות בתוקף, או כשהאנליזה קרסה, אין הצעה', () => { const run = (x: Suggestion, mm = m) => { const i = otherSeries(p, mm, x); let r = i.next(); while (!r.done) r = i.next(); return r.value; }; expect(run(g('column', 'IPE550'))).toBeNull(); expect(run({ ...g('column', 'IPE550'), why: FELL }, { ...m, forcesValid: true })).toBeNull(); });
});
