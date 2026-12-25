import * as C from './ec3';
import type { EndPlateInput } from './endplate';

/*
 * קשיחות סיבובית התחלתית של פלטת קצה מוברגת, EN 1993-1-8 6.3. יחידות: N, mm.
 * נבדק מול הדוגמה הפתורה של SCIA (HEB140/IPE220, 11.60 MNm/rad) ב-tests/stiffness.test.ts.
 * תקף למומנט עד 2/3 מההתנגדות (6.3.1(5)). מעליו הקשיחות יורדת.
 */
const E = 210000;
export interface Stiffness { /** N·mm/rad */ S: number; z: number; parts: { name: string; k: number }[]; /** קשיחות הקרקע שכבר נכללה, N·mm/rad */ soil?: number }

export function endPlateStiffness(i: EndPlateInput): Stiffness {
  const { beam: b, col: c, tp, gauge, bp, d } = i, lever = b.h - b.tf, e = (bp - gauge) / 2, w = 0.8 * Math.SQRT2, ecc = c ? (c.b - gauge) / 2 : 0, mc = c ? (gauge - c.tw) / 2 - 0.8 * c.r : 0, H = C.HW[d]!;
  // אורך הבורג: השכבות, דיסקית בכל צד, וחצי מגובה הראש והאום (טבלה 6.11)
  const Lb = tp + (c ? c.tf : tp) + 2 * H.w + (H.k + H.m) / 2, k10 = (1.6 * C.AS[d]!) / Lb, ys = i.rowsY, first = ys.findIndex((y) => y <= lever);
  /** האורך האפקטיבי של שורה: הקטן מבין השורה לבדה וחלקה בקבוצה */
  const share = (l: number[], n: number, m: number, ex: number, flange: boolean): number => {
    const one = flange ? C.leffFlange(m).l1 : C.leffRow(m, ex).l1; if (l.length < 2) return one;
    const up = n > 0 ? l[n - 1]! - l[n]! : 0, dn = n < l.length - 1 ? l[n]! - l[n + 1]! : 0; if (up && dn) return Math.min(one, (up + dn) / 2);
    const p = up || dn; return Math.min(one, Math.PI * m + p, flange ? 0.5 * p + 4.45 * m - (2 * m + 0.625 * ex) : 2 * m + 0.625 * ex + 0.5 * p);
  };
  const below = ys.filter((y) => y <= lever), k = ys.map((y, n) => {
    const ext = y > lever, m = ext ? y - lever - b.tf / 2 - w * i.aFlange : (gauge - b.tw) / 2 - w * i.aWeb, l5 = ext ? C.leffExt(m, i.ex, e, gauge, bp).l1 : share(below, below.indexOf(y), m, e, n === first), k5 = m > 0 ? (0.9 * l5 * tp ** 3) / m ** 3 : 0;
    if (!c) return 1 / (2 / k5 + 1 / k10);
    const l4 = share(ys, n, mc, ecc, false), k4 = mc > 0 ? (0.9 * l4 * c.tf ** 3) / mc ** 3 : 0, k3 = (0.7 * l4 * c.tw) / c.dWeb; return 1 / (1 / k3 + 1 / k4 + 1 / k5 + 1 / k10);
  });
  const a = ys.reduce((s, y, n) => s + k[n]! * y, 0), q = ys.reduce((s, y, n) => s + k[n]! * y * y, 0), z = a ? q / a : lever, keq = a / z, parts = [{ name: 'שורות הברגים, הפלטה ואגף העמוד', k: keq }];
  if (c) {
    if (i.beta !== 0) parts.push({ name: 'גזירת גוף העמוד, k1', k: (0.38 * c.Avz) / z });
    if (!i.stiffened) { const full = b.tf + 2 * Math.SQRT2 * i.aFlange + 5 * (c.tf + c.r) + tp + Math.max(0, Math.min(tp, (i.proj ?? Infinity) - Math.SQRT2 * i.aFlange)), beff = full / 2 + Math.max(0, Math.min(full / 2, i.toEnd ?? Infinity)); parts.push({ name: 'לחיצת גוף העמוד, k2', k: (0.7 * beff * c.tw) / c.dWeb }); }
  }
  return { S: keq > 0 ? (E * z * z) / parts.reduce((s, x) => s + 1 / x.k, 0) : 0, z, parts };
}
/** 5.2.2.5: קשיח כש-Sj ≥ kb·E·Ib/Lb. 25 למסגרת שההיסט שלה אינו מוגבל בקשירה. פרקי עד 0.5 */
export const classify = (S: number, Ib: number, Lb: number, kb = 25): 'rigid' | 'semi' | 'pinned' => (S >= (kb * E * Ib) / Lb ? 'rigid' : S <= (0.5 * E * Ib) / Lb ? 'pinned' : 'semi');
