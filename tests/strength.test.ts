import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as C from '../src/checks/ec3';
import { endPlateResistance } from '../src/checks/endplate';
import { Report } from '../src/checks/report';
import { derive } from '../src/connect/engine';
import { strengthen } from '../src/connect/design';
import { newProject } from '../src/model/defaults';
import { finGroup } from '../src/connect/types/fin';
import fx from './fixtures/ec3-skill.json';

/** הסקיל חישב עם EN 1993-1-1 טבלה 3.1. בהשוואה אליו בלבד מוחזרים הערכים האלה, כדי להשוות נוסחאות ולא חומר. התוכנה עצמה: EN 10025-2, ראו למטה */
const old = vi.hoisted(() => ({ on: false }));
vi.mock('../src/checks/ec3', async (load) => { const m = await load<typeof import('../src/checks/ec3')>(); return { ...m, steel: (g: string, t: number) => { const q = m.steel(g, t); const o = { S235: { fy: 235, fu: 360 }, S275: { fy: 275, fu: 430 }, S355: { fy: 355, fu: 490 } }[g]; return old.on && o && t <= 40 ? { ...q, ...o } : q; } }; });
/** ערכי הייחוס חושבו בפייתון של סקיל המחברים V4.1.3; כאן משווים אליהם את הקוד של התוכנה */
const near = (a: number, b: number, rel = 0.004) => expect(Math.abs(a - b), `${a} מול ${b}`).toBeLessThanOrEqual(Math.abs(b) * rel + 1e-3);
const F = fx as any;
const sec = (n: string) => { const [h, b, tw, tf, r] = F.sec[n].raw; return C.iSec({ h, b, tw, tf, r }); };

describe('חוזק הפלדה, EN 10025-2 טבלה 7', () => {
  it('לפי דרגה ועובי', () => {
    for (const [g, fy, fu] of [['S235', [235, 225, 215, 215], 360], ['S275', [275, 265, 255, 245], 410], ['S355', [355, 345, 335, 325], 470]] as const) [16, 40, 63, 80].forEach((t, i) => { expect(C.steel(g, t)).toMatchObject({ fy: fy[i], fu }); if (i) expect(C.steel(g, [16, 40, 63][i - 1]! + 0.1).fy).toBe(fy[i]); });
    expect(() => C.steel('S275', 81)).toThrow(); expect(() => C.steel('S460', 10)).toThrow();
  });
});
describe('EN 1993-1-8 מול הסקיל', () => {
  beforeAll(() => { old.on = true; }); afterAll(() => { old.on = false; });
  it('ברגים', () => {
    for (const [d, g, v] of F.Fv) near(C.Fv(d, g), v);
    for (const [d, g, v] of F.Ft) near(C.Ft(d, g), v);
    for (const [d, t, fu, v] of F.Bp) near(C.Bp(d, t, fu), v, 0.01);
    for (const [d, g, t, fu, e1, p1, e2, p2, v] of F.Fb) near(C.Fb(d, g, t, fu, e1, p1, e2, p2), v);
  });
  it('ריתוך, זוויתן ורצועה', () => {
    for (const [t, g, v] of F.full) near(C.fullStrengthA(t, C.steel(g, t)), v, 0.01);
    for (const [n, A, t, d0, e2, p1, fu, v] of F.angle) near(C.angleNet(n, A, t, d0, e2, p1, fu), v);
    for (const [t, L, b, fy, v] of F.strip) near(C.stripBuckling(t, L, b, fy), v, 0.01);
  });
  it('חתכים, עומס מרוכז ובסיס', () => {
    for (const [n, s] of Object.entries<any>(F.sec)) { const q = sec(n); near(q.A, s.A); near(q.Wply, s.Wply); near(q.Avz, s.Avz); near(q.dWeb, s.d_web); }
    // EN 1993-1-5 6.3(1): אורך המגע אינו עולה על hw. בסקיל המגבלה חסרה, ולכן באורך גדול יותר הערך שלנו נמוך ממנו
    for (const [n, ss, v] of F.patch) { const s = sec(n), R = C.patchLoad(s, ss, C.steel('S275', 10).fy); if (ss <= s.h - 2 * s.tf) near(R, v); else { expect(R).toBeLessThan(v); expect(R).toBe(C.patchLoad(s, s.h - 2 * s.tf, C.steel('S275', 10).fy)); } }
    for (const [b0, t0, fy, t1, h1, v] of F.rhs) near(C.rhsFacePlate(b0, t0, fy, t1, h1)!, v);
    for (const [d0, t0, fy, h1, v] of F.chs) near(C.chsFacePlate(d0, t0, fy, h1), v);
    for (const [n, bp, hp, tp, v] of F.base) near(C.basePlateAxial(sec(n), bp, hp, tp, C.steel('S275', tp).fy, C.fjd(25)), v, 0.01);
  });
  it('פלטת קצה עם מומנט', () => {
    for (const c of F.endplate) {
      const r = endPlateResistance({ beam: sec(c.beam), col: c.col ? sec(c.col) : null, steel: 'S275', rowsY: c.rows, d: c.d, grade: '8.8', tp: c.tp, bp: c.bp, gauge: c.gauge, ex: c.ex, aFlange: c.af, aWeb: c.aw, shearRows: c.ns, stiffened: c.st });
      r.rows.forEach((q, i) => near(q.F / 1e3, c.F[i], 0.01));
      near(r.Mj / 1e6, c.Mj, 0.01); near(r.V / 1e3, c.V, 0.01);
    }
  });
  it('פלטת גוף', () => {
    for (const c of F.fin) {
      const a = c.a, s = sec(a.beam), r = new Report();
      const val = (k: string) => c.r.find((x: any) => String(x[0]).startsWith(k));
      const e = 40;
      finGroup(r, { V: a.V_Ed * 1e3, N: 0, z: (a.gap ?? 10) + (a.e2_beam ?? 50), n: a.n_rows, pt: a.p1 ?? 70, e: a.e1 ?? e, eh: a.e2_plate ?? 50, d: a.d, grade: '8.8', t: a.tp, tw: s.tw, h: s.h, steel: 'S275' });
      const q = r.done();
      near(q.rows[0]!.Rd, val('bolt shear')[2]);
      near(q.rows[0]!.Ed, val('bolt shear')[1]); near(q.rows[1]!.util, val('bearing fin')[3], 0.01);
      // בתוכנה אותו מרחק קצה לפלטה ולקורה (הקטן), ולכן התוצאה בגוף הקורה שווה או מחמירה
      expect(q.rows[2]!.util).toBeGreaterThanOrEqual(val('bearing beam')[3] - 0.004);
    }
  });
});

describe('אין התעלמות שקטה מכוח', () => {
  const make = (loads: Record<string, number>, type?: string) => {
    const p = newProject(), el = (id: string, role: 'column' | 'beam' | 'rafter', profile: string, a: number[], b: number[]) => ({ id, role, profile, a: { x: a[0]!, y: a[1]!, z: a[2]! }, b: { x: b[0]!, y: b[1]!, z: b[2]! } });
    p.elements = [{ ...el('c', 'column', 'HEB260', [0, 0, 0], [0, 0, 6000]), up: { x: 1, y: 0, z: 0 } }, el('b', 'rafter', 'IPE330', [0, 0, 4000], [6000, 0, 4000])];
    const id = [...derive(p).joints.values()].find((j) => j.family === 'beamColumn')!.id; p.loads[id] = loads; if (type) p.joints[id] = { type }; return { p, id };
  };
  it('מומנט במחבר פרקי הוא כשל, גם כשהגזירה עוברת', () => {
    for (const t of ['fin', 'shearPlate', 'cleats']) { const { p, id } = make({ V: 20, M: 150 }, t), j = derive(p).joints.get(id)!; expect(j.report?.status, t).toBe('fail'); expect(derive(p).issues.some((i) => i.code === 'STRENGTH'), t).toBe(true); }
  });
  it('כוח שהבדיקה אינה מכסה מונע מסקנה', () => { const { p, id } = make({ V: 20, M: 10 }, 'weld'), j = derive(p).joints.get(id)!; expect(j.report?.status).toBe('none'); expect(j.report?.uncovered).toEqual(['מומנט M']); });
  it('כוח צירי נבדק יחד עם המומנט, גם כשהוא גדול', () => { const small = make({ V: 20, M: 40, C: 30 }, 'haunch'), big = make({ V: 20, M: 40, C: 400 }, 'haunch'); expect(derive(small.p).joints.get(small.id)!.report?.status).toBe('partial'); const r = derive(big.p).joints.get(big.id)!.report!; expect(r.uncovered).toBeUndefined(); expect(r.rows.find((x) => x.name.startsWith('לחיצה באגף'))!.Ed).toBeGreaterThan(400); });
  it('חיזוק אוטומטי לא מחליף חיבור מומנט בחיבור פרקי', () => { const { p, id } = make({ V: 120, M: 260 }, 'haunch'), r = strengthen(p, id)!; expect(r.report.status).toBe('partial'); expect(['haunch', 'endplate']).toContain(r.choice.type); });
});
