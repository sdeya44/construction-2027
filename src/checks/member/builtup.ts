import type { Twin } from '../../model/types';
import { crossSection, stability, chiLT, type Cls, type Gamma, type Station } from './ec3-member';
import { E, Ncr, reduction, type Shape } from './lib';

/*
 * EN 1993-1-1 6.4: שני פרופילי U גב אל גב, מחוברים בפסי קישור. יחידות: N, mm. לחיצה חיובית.
 * y: הציר החזק של כל פרופיל, במישור המסבך. z: מחוץ למישור, שם הפסים עובדים.
 * הפס הוא פלטה אחת בין הגופים, ולכן יש מישור פסים אחד, n=1.
 * נבדק מול SX017a של Access Steel ב-tests/builtup.test.ts.
 */
/** מספר השדות לאורך L */
export const modules = (L: number, a: number) => Math.max(1, Math.ceil(L / a - 1e-3));
export interface Pair { h0: number; A: number; Iy: number; I1: number; /** החתך כולו, לכיפוף בציר החזק ולקריסה צידית */ all: Shape }
export function pairOf(s: Shape, t: Pick<Twin, 'gap'>): Pair {
  const h0 = t.gap + 2 * s.u!.ys, I1 = 0.5 * h0 * h0 * s.A + 2 * s.Iz, { u: _, ...r } = s;
  return { h0, A: 2 * s.A, Iy: 2 * s.Iy, I1, all: { ...r, kind: 'I', A: 2 * s.A, Iy: 2 * s.Iy, Iz: 0.5 * h0 * h0 * s.A, It: 2 * s.It, Iw: 2 * s.Iw, Wply: 2 * s.Wply, Wely: 2 * s.Wely, Wplz: s.A * h0, Welz: (s.A * h0 * h0) / (h0 + 2 * (s.b - s.u!.ys)), Avy: 2 * s.Avy, Avz: 2 * s.Avz } };
}
/** טבלה 6.8 */
export const mu = (lam: number) => (lam >= 150 ? 0 : lam <= 75 ? 1 : 2 - lam / 75);
/** (6.74) */
export const ieff = (s: Shape, p: Pair, L: number) => 0.5 * p.h0 * p.h0 * s.A + 2 * mu(L / Math.sqrt(p.I1 / p.A)) * s.Iz;
/** (6.73). Ib: אינרציה של פס אחד במישור שלו */
export const battenStiffness = (s: Shape, h0: number, a: number, Ib: number, n = 1) => Math.min((24 * E * s.Iz) / (a * a * (1 + ((2 * s.Iz) / (n * Ib)) * (h0 / a))), (2 * Math.PI ** 2 * E * s.Iz) / (a * a));

export interface Battened { Ieff: number; Ncr: number; Sv: number; /** מומנט במוט השלם, מסדר שני */ M: number; V: number; /** כוח בפרופיל אחד */ Nch: number; Mch: number; /** בפס */ Vb: number; Mb: number }
/** N: לחיצה. M: מומנט מהאנליזה בציר החלש. Vy: גזירה מהאנליזה. own: Ncr מחושב מחוץ לכאן, שכבר כולל את קשיחות הגזירה */
export function battened(s: Shape, t: Twin, i: { N: number; M: number; Vy: number; L: number; a: number }, own?: number): Battened {
  const p = pairOf(s, t), I = ieff(s, p, i.L), Sv = battenStiffness(s, p.h0, i.a, (t.t * t.l ** 3) / 12), N0 = own ?? Ncr(I, i.L), k = 1 - i.N / N0 - (own ? 0 : i.N / Sv), M = k > 0 ? ((i.N * i.L) / 500 + i.M) / k : Infinity, V = (Math.PI * M) / i.L + i.Vy;
  return { Ieff: I, Ncr: N0, Sv, M, V, Nch: i.N / 2 + (M * p.h0 * s.A) / (2 * I), Mch: (V * i.a) / 4, Vb: (V * i.a) / p.h0, Mb: (V * i.a) / 2 };
}
/** יכולת הפס: גזירה וכיפוף במישור שלו */
export const battenRd = (t: Pick<Twin, 'l' | 't'>, fy: number, M0: number) => ({ V: (t.l * t.t * fy) / (Math.sqrt(3) * M0), M: (t.t * t.l * t.l * fy) / (4 * M0) });
/** גרון ריתוך הפס לגוף, משני צדי הפס לכל אורכו */
export const battenThroat = (b: Battened, l: number, fvw: number) => Math.hypot(b.Vb / (2 * l), (3 * b.Mb) / (l * l)) / fvw;

export interface PairChecks { b: Battened; y: number; z: number; LT: number; Xy: number; Xch: number; batten: number; throat: number }
export function pairStability(s: Shape, t: Twin, fy: number, g: Gamma, i: { N: number; My: number; Mz: number; Vy: number; Ly: number; Lz: number; LT: number; C1: number; a: number }, c: Cls, fvw: number): PairChecks {
  const p = pairOf(s, t), b = battened(s, t, { N: i.N, M: i.Mz, Vy: i.Vy, L: i.Lz, a: i.a }), x = chiLT(p.all, fy, c, i.LT, i.C1), W = (c === 3 ? p.all.Wely : p.all.Wply) * fy / g.M1;
  const y = stability(p.all, fy, g, { N: i.N, My: i.My, Mz: i.Mz, MyLT: i.My / x.X, Ly: i.Ly, Lz: Math.min(i.Ly, i.Lz) }, c), R = battenRd(t, fy, g.M0);
  // פרופיל אחד בין שני פסים: הכוח מהמוט השלם, והמומנט המקומי מהגזירה
  const q = Number.isFinite(b.M) ? stability(s, fy, g, { N: b.Nch, My: i.My / 2, Mz: b.Mch, MyLT: i.My / 2 / x.X, Ly: i.Ly, Lz: i.a }, c) : null;
  return { b, y: q ? y.e61 : Infinity, z: q ? q.e62 : Infinity, LT: i.My / x.X / W, Xy: reduction(Math.sqrt((p.A * fy) / Ncr(p.Iy, i.Ly)), 0.49), Xch: q?.Xz ?? 0, batten: Math.max(b.Vb / R.V, b.Mb / R.M), throat: q ? battenThroat(b, t.l, fvw) : 0 };
}
/** חתך אחד: כל פרופיל נושא חצי, ועוד זוג כוחות מהמומנט בציר החלש */
export function pairSection(s: Shape, t: Twin, fy: number, g: Gamma, x: Station, a: number, c: Cls) {
  const h0 = pairOf(s, t).h0, N = Math.abs(x.N) / 2 + Math.abs(x.Mz) / h0; return crossSection(s, fy, g, { ...x, N, My: x.My / 2, Mz: (x.Vy * a) / 4, Vy: x.Vy / 2, Vz: x.Vz / 2, Mx: x.Mx / 2, Mw: 0 }, c);
}
