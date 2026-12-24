import { describe, expect, it } from 'vitest';
import * as C from '../src/checks/ec3';
import { endPlateResistance } from '../src/checks/endplate';
import { Report } from '../src/checks/report';
import { finGroup } from '../src/connect/types/fin';
import fx from './fixtures/ec3-skill.json';

/** ערכי הייחוס חושבו בפייתון של סקיל המחברים V4.1.3; כאן משווים אליהם את הקוד של התוכנה */
const near = (a: number, b: number, rel = 0.004) => expect(Math.abs(a - b), `${a} מול ${b}`).toBeLessThanOrEqual(Math.abs(b) * rel + 1e-3);
const F = fx as any;
const sec = (n: string) => { const [h, b, tw, tf, r] = F.sec[n].raw; return C.iSec({ h, b, tw, tf, r }); };

describe('EN 1993-1-8 מול הסקיל', () => {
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
    for (const [n, ss, v] of F.patch) near(C.patchLoad(sec(n), ss, C.steel('S275', 10).fy), v);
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
