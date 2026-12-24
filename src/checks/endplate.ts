import { bearingCap, type ISecPair } from './endplate-types';
import * as C from './ec3';

export interface EndPlateInput extends ISecPair {
  /** מרחקי שורות המתיחה ממרכז הלחיצה, מהרחוקה לקרובה */
  rowsY: number[];
  d: number; grade: string; tp: number; bp: number; gauge: number;
  /** מרחק השורה הבולטת משפת הפלטה */
  ex: number;
  aFlange: number; aWeb: number;
  /** שורות גזירה נוספות */
  shearRows: number;
  stiffened: boolean;
  /** מרחק ממרכז האגף הלוחץ עד קצה העמוד */
  toEnd?: number;
  /** בליטת הפלטה מעבר לאגף הלוחץ */
  proj?: number;
  /** פרמטר ההעברה (טבלה 5.4): 1 לקורה מצד אחד, 0 לשתי קורות עם מומנטים שווים ומנוגדים */
  beta?: 0 | 1;
  /** גבול כניעה לפי עובי, כשהוא שונה מברירת המחדל (למשל EN 10025-2) */
  fy?: (t: number) => number;
}
/** bolt: גזירה שנותרת לבורג בכל שורה נמתחת. free: לבורג בלי מתיחה. */
export interface EndPlateResult { bolt: number[]; free: number; Mj: number; V: number; rows: { y: number; F: number }[]; cap: number; capName: string }

/** התנגדות מומנט של פלטת קצה: שורות בודדות, קבוצות שורות ומגבלות לחיצה וגזירה (6.2.7.2) */
export function endPlateResistance(i: EndPlateInput): EndPlateResult {
  const { beam: b, col: c, tp, gauge, bp, d, grade } = i, mat = (t: number): C.Mat => { const m = C.steel(i.steel, t); return i.fy ? { ...m, fy: i.fy(t) } : m; }, beta = i.beta ?? 1, mp = mat(tp), mb = mat(b.tf);
  const mc = c ? mat(c.tf) : mp, FtB = C.Ft(d, grade);
  const FtE = Math.min(FtB, C.Bp(d, c ? Math.min(tp, c.tf) : tp, Math.min(mp.fu, mc.fu)));
  const lever = b.h - b.tf, e = (bp - gauge) / 2, k = 0.8 * Math.SQRT2;
  const ecc = c ? (c.b - gauge) / 2 : 0, mcf = c ? (gauge - c.tw) / 2 - 0.8 * c.r : 0;
  const firstBelow = i.rowsY.findIndex((y) => y <= lever);
  const rows = i.rowsY.map((y, n) => {
    const ext = y > lever;
    let m: number, L: C.Leff, ee = e;
    if (ext) { m = y - lever - b.tf / 2 - k * i.aFlange; L = C.leffExt(m, i.ex, e, gauge, bp); ee = Math.min(e, i.ex); }
    else { m = (gauge - b.tw) / 2 - k * i.aWeb; L = n === firstBelow ? C.leffFlange(m) : C.leffRow(m, e); }
    let F = m > 0 ? C.tstub(L, tp, mp.fy, m, ee, FtE) : 0;
    if (!ext) F = Math.min(F, (L.l1 * b.tw * mb.fy) / C.GAMMA.M0);
    if (c) {
      const Lc = C.leffRow(mcf, ecc);
      F = Math.min(F, mcf > 0 && ecc > 0 ? C.tstub(Lc, c.tf, mc.fy, mcf, ecc, FtE) : 0, i.stiffened ? Infinity : C.colWebTension(c, Lc.l1, mc.fy, beta));
    }
    return { y, F, ext, m };
  });
  const limit = (chain: number[], cap: (idx: number[]) => number) => chain.forEach((r, q) => {
    for (let s = 0; s < q; s++) { const grp = chain.slice(s, q + 1); rows[r]!.F = Math.max(0, Math.min(rows[r]!.F, cap(grp) - grp.slice(0, -1).reduce((a, j) => a + rows[j]!.F, 0))); }
  });
  const pitches = (idx: number[]) => idx.slice(1).map((j, q) => rows[idx[q]!]!.y - rows[j]!.y);
  const types = (n: number, first: C.RowType): C.RowType[] => [first, ...Array.from({ length: n - 2 }, (): C.RowType => 'inner'), 'end'];
  if (c) limit(rows.map((_, n) => n), (idx) => {
    const L = C.leffGroup(types(idx.length, 'end'), mcf, ecc, pitches(idx));
    return Math.min(C.tstub(L, c.tf, mc.fy, mcf, ecc, FtE, 2 * idx.length), i.stiffened ? Infinity : C.colWebTension(c, L.l1, mc.fy, beta));
  });
  const below = rows.map((_, n) => n).filter((n) => !rows[n]!.ext);
  if (below.length > 1) limit(below, (idx) => {
    const m = rows[idx[0]!]!.m, L = C.leffGroup(types(idx.length, idx[0] === below[0] ? 'flange' : 'end'), m, e, pitches(idx));
    return Math.min(C.tstub(L, tp, mp.fy, m, e, FtE, 2 * idx.length), (L.l1 * b.tw * mb.fy) / C.GAMMA.M0);
  });
  const caps: [string, number][] = [['לחיצת אגף הקורה', (b.Wply * mb.fy) / C.GAMMA.M0 / (b.h - b.tf)]];
  if (c) caps.push(['לחיצת גוף העמוד', i.stiffened ? Infinity : C.colWebCompression(c, b.tf, i.aFlange, tp, mc.fy, i.toEnd, i.proj, beta)], ['גזירת פנל העמוד', beta ? C.colWebShear(c, mc.fy) : Infinity]);
  const [capName, cap] = caps.reduce((a, x) => (x[1] < a[1] ? x : a));
  let tot = 0;
  for (const r of rows) { r.F = Math.max(0, Math.min(r.F, cap - tot)); tot += r.F; }
  const hot = rows.findIndex((r) => r.F > 1.9 * FtB);
  if (hot >= 0) for (const r of rows.slice(hot + 1)) r.F = Math.min(r.F, (rows[hot]!.F * r.y) / rows[hot]!.y);
  const Mj = rows.reduce((s, r) => s + r.F * r.y, 0);
  const fvB = C.Fv(d, grade), fb = bearingCap(i, mp, mc, rows.map((r) => r.y));
  const free = Math.min(fvB, fb), bolt = rows.map((r) => Math.min(fb, C.FvWithTension(fvB, r.F / 2, FtB)));
  const V = 2 * i.shearRows * free + bolt.reduce((s, x) => s + 2 * x, 0);
  return { bolt, free, Mj, V, rows: rows.map(({ y, F }) => ({ y, F })), cap, capName };
}
