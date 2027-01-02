import { E, epsilon, Mcr, Ncr, ncrTF, reduction, type Shape } from './lib';

/*
 * EN 1993-1-1:2005 לאלמנט אחד בצירוף אחד. יחידות: N, mm. לחיצה נמסרת כ-N חיובי.
 * נבדק מול הדוגמאות הפתורות של JRC (Design of Steel Buildings, 2015) ב-tests/member.test.ts.
 */
export type Cls = 1 | 2 | 3 | 4;
/** 5.5, טבלה 5.2. לחיצה יחד עם כפיפה בציר החזק: חלק הגוף הלחוץ לפי הכוח בפועל. כפיפה בציר החלש אינה משפרת את הסיווג. */
export function sectionClass(s: Shape, fy: number, N: number): Cls {
  const e = epsilon(fy), of = (r: number, l: number[]): Cls => (r <= l[0]! ? 1 : r <= l[1]! ? 2 : r <= l[2]! ? 3 : 4);
  if (s.kind === 'CHS') return of(s.h / s.t, [50 * e * e, 70 * e * e, 90 * e * e]);
  const web = (c: number, t: number, walls: number): Cls => {
    if (N <= 0) return of(c / t, [72 * e, 83 * e, 124 * e]);
    const a = Math.min(1, 0.5 * (1 + N / (walls * c * t * fy))), psi = Math.min(1, (2 * N) / (s.A * fy) - 1);
    return of(c / t, a > 0.5 ? [(396 * e) / (13 * a - 1), (456 * e) / (13 * a - 1), (42 * e) / (0.67 + 0.33 * psi)] : [72 * e, 83 * e, 124 * e]);
  };
  if (s.kind === 'RHS') return Math.max(web(s.h - 3 * s.t, s.t, 2), of((s.b - 3 * s.t) / s.t, [33 * e, 38 * e, 42 * e])) as Cls;
  return Math.max(web(s.h - 2 * s.tf - 2 * s.r, s.tw, 1), of((s.kind === 'U' ? s.b - s.tw - s.r : (s.b - s.tw - 2 * s.r) / 2) / s.tf, [9 * e, 10 * e, 14 * e])) as Cls;
}

export interface Station { x: number; N: number; Vy: number; Vz: number; Mx: number; My: number; Mz: number; /** מומנט באגף אחד מעיוות מלוכד, ראו torsion.ts */ Mw?: number }
export interface Gamma { M0: number; M1: number }
/**
 * חתך: סכום ליניארי לפי 6.2.1(7), שמרני לעומת נוסחאות השילוב ב-6.2.9. גזירה מעל חצי היכולת מקטינה את חוזק הכפיפה (6.2.8).
 * פיתול (6.2.7): כל המומנט המפתל נחשב כסן-ונאן ומקטין את יכולת הגזירה, והמומנט באגפים מהעיוות המלוכד מתווסף לכפיפה. אגף: חצי מהחתך בציר החלש.
 */
export function crossSection(s: Shape, fy: number, g: Gamma, q: Station, c: Cls): { bend: number; shear: number; tors: number } {
  const f = fy / g.M0, tf = f / Math.sqrt(3), el = c === 3, open = s.kind === 'I' || s.kind === 'U', tau = open ? (Math.abs(q.Mx) * s.tf) / s.It : Math.abs(q.Mx) / (2 * s.t * (s.kind === 'CHS' ? (Math.PI * (s.h - s.t) ** 2) / 4 : (s.h - s.t) * (s.b - s.t)));
  const tors = tau / tf, kT = open ? Math.sqrt(Math.max(0, 1 - tors / 1.25)) : Math.max(0, 1 - tors), vz = Math.abs(q.Vz) / (s.Avz * tf * kT), vy = Math.abs(q.Vy) / (s.Avy * tf * kT), v = Math.max(vz, vy), red = v > 0.5 ? Math.max(0, 1 - (2 * v - 1) ** 2) : 1;
  const bend = Math.abs(q.N) / (s.A * f) + (Math.abs(q.My) / ((el ? s.Wely : s.Wply) * f) + (s.u ? (Math.abs(q.Mz) / (el ? s.Welz : s.Wplz) + (q.Mw ?? 0) / flangeW(s, c)) / f : (Math.abs(q.Mz) + 2 * (q.Mw ?? 0)) / ((el ? s.Welz : s.Wplz) * f))) / red;
  return { bend, shear: v, tors };
}

/** מודול החתך של אגף אחד, לכיפוף שנוצר מהפיתול */
export const flangeW = (s: Shape, c: Cls) => (s.u ? (c === 3 ? s.u.Wfe : s.u.Wf) : (c === 3 ? s.Welz : s.Wplz) / 2);
export interface Stability { /** U: המרחק בין תמיכות שמונעות סיבוב. חסר: Lz */ Lt?: number; /** לחיצה, חיובי */ N: number; My: number; Mz: number; /** My שהוקטן ב-χLT: הגדול מבין המקרים */ MyLT: number; Ly: number; Lz: number; Cmy?: number; Cmz?: number; CmLT?: number }
export interface StabilityOut { ly: number; lz: number; Xy: number; Xz: number; n: number; kyy: number; kyz: number; kzy: number; kzz: number; e61: number; e62: number }
/** 6.3.1 ו-6.3.3 עם נספח B. ברירת המחדל Cm=1 שמרנית. MyLT הוא My/χLT. */
export function stability(s: Shape, fy: number, g: Gamma, i: Stability, c: Cls): StabilityOut {
  const el = c === 3, NRk = s.A * fy, MyRk = (el ? s.Wely : s.Wply) * fy, MzRk = (el ? s.Welz : s.Wplz) * fy, ly = Math.sqrt(NRk / Ncr(s.Iy, i.Ly)), lz = Math.sqrt(NRk / Ncr(s.Iz, i.Lz)), Xt = s.u ? reduction(Math.sqrt(NRk / ncrTF(s, i.Ly, i.Lt ?? i.Lz)), s.curve('z', fy).a) : 1, Xy = Math.min(Xt, reduction(ly, s.curve('y', fy).a)), Xz = Math.min(Xt, reduction(lz, s.curve('z', fy).a));
  const ny = i.N / ((Xy * NRk) / g.M1), nz = i.N / ((Xz * NRk) / g.M1), Cy = i.Cmy ?? 1, Cz = i.Cmz ?? 1, CL = i.CmLT ?? 1, open = s.kind === 'I' || s.kind === 'U';
  const kyy = el ? Cy * (1 + 0.6 * Math.min(ly, 1) * ny) : Cy * (1 + Math.min(Math.max(ly - 0.2, 0), 0.8) * ny);
  const kzz = el ? Cz * (1 + 0.6 * Math.min(lz, 1) * nz) : open ? Cz * (1 + Math.min(Math.max(2 * lz - 0.6, 0), 1.4) * nz) : Cz * (1 + Math.min(Math.max(lz - 0.2, 0), 0.8) * nz), kyz = el ? kzz : 0.6 * kzz;
  // טבלה B.2 לחתך פתוח שיכול להתפתל, B.1 לחתך חלול
  const kzy = !open ? (el ? 0.8 : 0.6) * kyy : el ? Math.max(1 - (0.05 * lz * nz) / (CL - 0.25), 1 - (0.05 * nz) / (CL - 0.25)) : lz < 0.4 ? Math.min(0.6 + lz, 1 - (0.1 * lz * nz) / (CL - 0.25)) : Math.max(1 - (0.1 * lz * nz) / (CL - 0.25), 1 - (0.1 * nz) / (CL - 0.25));
  const m = i.MyLT / (MyRk / g.M1), z = i.Mz / (MzRk / g.M1);
  return { ly, lz, Xy, Xz, n: Math.max(ny, nz), kyy, kyz, kzy, kzz, e61: ny + kyy * m + kyz * z, e62: nz + kzy * m + kzz * z };
}
/** 6.3.2.2, המקרה הכללי. צינור עגול או מרובע אינו רגיש לקריסה צידית. RHS נבדק, בלי קשיחות עיוות */
export function chiLT(s: Shape, fy: number, c: Cls, L: number, C1: number, C2 = 0, zg = 0): { X: number; Mcr: number; lam: number } {
  if (s.kind === 'CHS' || (s.kind === 'RHS' && s.h <= s.b)) return { X: 1, Mcr: Infinity, lam: 0 };
  const M = Mcr(s, L, C1, C2, zg), lam = Math.sqrt(((c === 3 ? s.Wely : s.Wply) * fy) / M); return { X: reduction(lam, s.curveLT().a), Mcr: M, lam };
}
export { E };
