import { describe, expect, it } from 'vitest';
import { blowout, c1Eff, cone, concreteRows, edges, edgeShear, headT, narrow, pryout, pullout, together, WIDE, type Block, type Cast, type XY } from '../src/checks/anchor';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import { computeBom } from '../src/fab/bom';
import { computeFabrication } from '../src/fab/marks';
import { candidatesFor, strengthen } from '../src/connect/design';
import type { ConnParams, JointLoads, Project } from '../src/model/types';
import { withValues } from './results';
import skill from './fixtures/anchor-skill.json';

const one: XY[] = [[0, 0]], a = (f: Partial<Cast> = {}): Cast => ({ d: 22, dh: 60, hef: 200, fck: 30, cracked: false, ...f }), kN = (x: number) => x / 1e3;

describe('מול דוגמאות שפורסמו', () => {
  it('חרוט של עוגן בודד: InFaSo Design Manual II, hef=200, C30/37, לא סדוק: 196.8 kN', () => { expect(kN(cone(a(), one, WIDE).N)).toBeCloseTo(196.8, 0); });
  it('יסוד צר: CEN/TS 1992-4-2 איור 6, שפות 110, 100, 120, 80 ומרווח 210: hef=80', () => { expect(narrow(200, [110, 100, 120, 80], 210)).toBeCloseTo(80, 6); });
  it('יסוד צר ודק בגזירה: CEN/TS 1992-4-2 6.3.5.2.8: c1=200, h=120, c2=150: 100 מ"מ', () => { expect(c1Eff(200, 150, 120, 100)).toBeCloseTo(100, 6); });
  // המאמר מדפיס את הכוח המקביל לשפה, 2.0 × הניצב. M12, hef=70, C25/30 לא סדוק, h=300
  it.each([[60, 19.8], [80, 29.0], [100, 39.0], [150, 67.5], [200, 100.2]])('שבירת שפה: preprints 202609.2638, c1=%s: %s kN', (c1, twice) => { const v = edgeShear({ d: 12, dh: 30, hef: 70, fck: 25, cracked: false }, one, { ...WIDE, x1: c1, h: 300 })!; expect((2 * kN(v.V)) / twice).toBeCloseTo(1, 2); });
});
describe('מול הסקיל', () => {
  it.each(skill.map((s, i) => [i, s] as const))('מקרה %s', (_i, s) => {
    const A: Cast = { d: s.d, dh: s.dh, hef: s.hef, fck: s.fck, cracked: s.cracked }, p = s.pos as XY[], X = p.map((q) => q[0]), Y = p.map((q) => q[1]), b: Block = { x0: Math.min(...X) - s.c, x1: Math.max(...X) + s.c, y0: Math.min(...Y) - s.c, y1: Math.max(...Y) + s.c, h: s.h };
    // הסקיל אינו מתקן hef ליסוד צר ולא c1 ליסוד דק, ולכן ההשוואה היא רק במקום שהתיקון אינו פועל
    if (s.c >= 1.5 * s.hef) expect(cone(A, p, b).N / 1.5 / s.cone).toBeCloseTo(1, 6); else expect(cone(A, p, b).N / 1.5).toBeGreaterThanOrEqual(s.cone * 0.999);
    expect((pullout(A) * p.length) / 1.5 / s.pullout).toBeCloseTo(1, 6); const V = edgeShear(A, p, { ...WIDE, x1: b.x1, y0: b.y0, y1: b.y1, h: s.h })!.V / 1.5 / s.edge; if (s.h < 1.5 * s.c) { expect(V).toBeGreaterThan(1); expect(V).toBeLessThan(1.05); } else expect(V).toBeCloseTo(1, 6);
    const q = blowout(A, p, { ...WIDE, x1: b.x1, y0: b.y0, y1: b.y1 }); if (s.blowout === null) expect(q).toBeNull(); else expect(q!.N / 1.5 / s.blowout).toBeCloseTo(1, 6);
  });
});
describe('הגיון', () => {
  const p: XY[] = [[-150, -80], [-150, 80], [150, -80], [150, 80]], wide: Block = { x0: -600, x1: 600, y0: -500, y1: 500, h: 800 };
  it('שפה קרובה, בטון חלש ובטון סדוק מקטינים. עומק מגדיל', () => { const N = (f: Partial<Cast>, b: Block) => cone(a(f), p, b).N, n = N({}, WIDE); expect(N({}, wide)).toBeLessThanOrEqual(n); expect(N({}, { ...wide, x1: 250 })).toBeLessThan(N({}, wide)); expect(N({ cracked: true }, WIDE) / n).toBeCloseTo(8.9 / 12.7, 9); expect(N({ fck: 20 }, WIDE)).toBeLessThan(n); expect(N({ hef: 300 }, WIDE)).toBeGreaterThan(n); });
  it('עוגנים רחוקים: פי ארבעה מעוגן אחד. צמודים: פחות', () => { const far: XY[] = p.map(([x, y]) => [x * 10, y * 10]), n1 = cone(a(), one, WIDE).N; expect(cone(a(), far, WIDE).N).toBeCloseTo(4 * n1, 3); expect(cone(a(), p, WIDE).N).toBeLessThan(2.5 * n1); });
  it('שילוב', () => { expect(together(0.6, 0.6)).toBeCloseTo(0.6 ** 1.5 * 2, 9); expect(together(0.9, 0.2)).toBeCloseTo(1.1 / 1.2, 9); expect(together(1.2, 0)).toBeGreaterThan(1); });
  it('בלי מתיחה ובלי גזירה אין שורות; מידה חסרה אינה מייצרת בדיקת שפה', () => { expect(concreteRows(a(), p, WIDE, 0, 0)).toEqual([]); expect(concreteRows(a(), p, WIDE, 1e4, 1e4).some((r) => r.name.includes('השפה'))).toBe(false); expect(concreteRows(a(), p, wide, 1e4, 1e4).some((r) => r.name.includes('השפה'))).toBe(true); expect(edges(p, WIDE)).toEqual([Infinity, Infinity, Infinity, Infinity]); expect(pryout(a({ hef: 50 }), 10)).toBe(10); });
  it('פלטת הראש עבה מספיק: dh ≤ 6t+d', () => { for (const [d, dh] of [[16, 50], [24, 75], [30, 120]] as const) expect(6 * headT(d, dh) + d).toBeGreaterThanOrEqual(dh); });
});
describe('בסיס עמוד', () => {
  const id = 'E0:a', base = (params: ConnParams = {}, loads: JointLoads = { C: 0, V: 20, T: 60 }): Project => { const p = newProject(); p.basis = withValues(p.basis, { footL: 0, footW: 0, footH: 0 }); p.elements = [{ id: 'E0', role: 'column', profile: 'IPE500', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 5000 } }]; p.loads[id] = loads; p.joints[id] = { type: 'base4', params }; return p; }, J = (p: Project) => derive(p).joints.get(id)!, names = (p: Project) => J(p).report!.rows.map((r) => r.name);
  const foot = { fL: 1200, fW: 900, fH: 700 };
  it('בלי מידות יסוד: נבדק בבטון רחב, והחוסר נרשם', () => { const r = J(base()).report!; expect(names(base())).toContain('בטון: עקירת חרוט'); expect(names(base()).join()).not.toContain('השפה'); expect(r.open.join()).toMatch(/מידות היסוד לא נמסרו \(אורך, רוחב, גובה\)/); expect(r.status).toBe('partial'); });
  it('עם מידות: גם שבירת שפה, ובלי הערת החוסר', () => { const r = J(base(foot)).report!; expect(names(base(foot))).toContain('בטון: שבירת השפה'); expect(r.open.join()).not.toMatch(/לא נמסרו/); expect(r.open.join()).toMatch(/splitting/); });
  it('יסוד קטן מהפלטה, עוגן ארוך מהיסוד וראש קרוב לשפה: כשל', () => { for (const [f, t] of [[{ fL: 500, fW: 900, fH: 700 }, 'חורגת'], [{ ...foot, fH: 250 }, 'ארוך'], [{ fL: 750, fW: 260, fH: 700 }, 'קרוב']] as const) { const r = J(base(f)).report!; expect(r.status, t).toBe('fail'); expect(r.governing).toContain(t); } });
  it('עקירה גדולה נכשלת בחרוט, וחיזוק אוטומטי מעמיק את העוגן', () => { const p = base({}, { C: 0, V: 20, T: 260 }), r = J(p).report!; expect(r.status).toBe('fail'); expect(r.governing).toContain('בטון'); const s = strengthen(p, id)!; expect(s.report.status).toBe('partial'); expect(Number(s.choice.params!.emb)).toBeGreaterThan(Number(J(p).params.emb)); });
  it('חיזוק והשוואה שמחליפים את סוג הבסיס שומרים על מידות היסוד', () => {
    const p = base({ fL: 800, fW: 600, fH: 700 }, { C: 0, V: 55, T: 60 }); expect(J(p).report!.status).toBe('fail'); const s = strengthen(p, id); if (s) for (const [q, v] of [['fL', 800], ['fW', 600], ['fH', 700]] as const) expect(s.choice.params?.[q], `${s.choice.type} ${q}`).toBe(v);
    for (const c of candidatesFor(p, J(p), [])) if (c.kind === 'type') expect(c.choice.params?.fL, c.key).toBe(800);
  });
  it('סימון זיון ביסוד מוריד את החרוט והשפה מהבדיקה, ורושם אותם כפתוחים. שליפה עדיין נבדקת', () => { const p = base({ ...foot, rebar: true }); expect(names(p).join()).not.toMatch(/חרוט|השפה/); expect(names(p)).toContain('בטון: שליפת העוגן'); expect(J(p).report!.open.join()).toMatch(/באחריות מתכנן היסוד/); });
  it('לחיצה בלבד: אין שורות מתיחה בבטון', () => { expect(names(base(foot, { C: 200, V: 0, T: 0 })).join()).not.toContain('בטון: '); });
  it('מידות מההגדרות ההנדסיות חלות על כל הבסיסים, ומידה של צומת גוברת', () => { const p = base(), q = { ...p, basis: withValues(p.basis, { footL: 1200, footW: 900, footH: 700 }) }; expect(names(q)).toEqual(names(base(foot))); expect(J(q).report!.maxUtil).toBeCloseTo(J(base(foot)).report!.maxUtil, 9); const own = base({ ...foot, fW: 600 }); expect(J({ ...own, basis: q.basis }).report!.maxUtil).toBeCloseTo(J(own).report!.maxUtil, 9); });
  it('לעוגן יש ראש בגוף, ברשימת הברגים ובאורך', () => { const p = base(), m = derive(p), j = m.connections.find((c) => c.id === id)!, b = j.bolts[0]!; expect(b.head).toEqual({ dh: 75, t: 9 }); expect(m.members.filter((x) => x.id.endsWith('.H')).length).toBe(j.bolts.length); expect(JSON.stringify(computeBom(m, computeFabrication(p, m)))).toContain('פלטת ראש ⌀75×9'); });
});
