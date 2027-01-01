/**
 * רכיבי חוזק לפי EN 1993-1-8:2005 (ובמקום שמצוין: EN 1993-1-1, EN 1993-1-5, SCI P358).
 * הועבר מסקיל steel-connector-expert V4.1.3; הערכים מושווים אליו בבדיקות (tests/strength.test.ts).
 * יחידות: N, mm, MPa. מקדמים: ערכים מומלצים ב-EN; הנספח הלאומי של ת"י 1225 לא היה זמין.
 */
import { HW, holeD } from '../connect/builder';
import type { Sec } from '../profiles/sec';
import type { Gamma } from '../basis';
import type { Steel } from '../model/types';
import { gamma } from './code';

/** המקדמים שבתוקף (ראו code.ts). נקרא מחדש בכל חישוב. */
export const GAMMA: Readonly<Gamma> = { get M0() { return gamma().M0; }, get M1() { return gamma().M1; }, get M2() { return gamma().M2; }, get M5() { return gamma().M5; }, get c() { return gamma().c; } };
const SQ3 = Math.sqrt(3), E = 210000;

export interface Mat { fy: number; fu: number; bw: number }
/**
 * EN 10025-2 טבלה 7, כמו בנספח הבריטי NA.2.4 וב-SCI P364, P398 ו-P358. נמוך מ-EN 1993-1-1 טבלה 3.1 או שווה לו.
 * fy: עד 16, 40, 63 ו-80 מ"מ. fu: הערך ל-3 עד 100 מ"מ. בפח דק מ-3 מ"מ התקן גבוה יותר (S275: 430, S355: 510), וזה לא נוצל.
 */
const STEELS: Record<Steel, { fy: [number, number, number, number]; fu: number; bw: number }> = {
  S235: { fy: [235, 225, 215, 215], fu: 360, bw: 0.8 },
  S275: { fy: [275, 265, 255, 245], fu: 410, bw: 0.85 },
  S355: { fy: [355, 345, 335, 325], fu: 470, bw: 0.9 },
};
export function steel(g: string, t: number): Mat {
  const s = STEELS[g as Steel];
  if (!s) throw new Error(`דרגת פלדה לא מוכרת: ${g}`);
  if (!(t > 0) || t > 80) throw new Error(`עובי ${t} מ"מ מחוץ לתחום הנתונים`);
  return { fy: s.fy[t <= 16 ? 0 : t <= 40 ? 1 : t <= 63 ? 2 : 3], fu: s.fu, bw: s.bw };
}
export const GRADES: Record<string, { fyb: number; fub: number }> = {
  '4.6': { fyb: 240, fub: 400 }, '5.6': { fyb: 300, fub: 500 }, '8.8': { fyb: 640, fub: 800 }, '10.9': { fyb: 900, fub: 1000 },
};
export const AS: Record<number, number> = { 12: 84.3, 16: 157, 20: 245, 24: 353, 27: 459, 30: 561 };
/** dm של ראש או אום: הקטן מבין המקורות (שמרני) */
const DM: Record<number, number> = { 12: 18.35, 16: 23.2, 20: 29.2, 24: 35, 27: 42.4, 30: 45 };

export interface ISec { h: number; b: number; tw: number; tf: number; r: number; A: number; Wply: number; Avz: number; dWeb: number }
export function iSec(s: Pick<Sec, 'h' | 'b' | 'tw' | 'tf' | 'r'>): ISec {
  const { h, b, tw, tf, r } = s, hw = h - 2 * tf, af = (1 - Math.PI / 4) * r * r, cf = (r * (10 - 3 * Math.PI)) / (12 - 3 * Math.PI);
  const A = 2 * b * tf + hw * tw + 4 * af, yf = hw / 2 - cf;
  return { h, b, tw, tf, r, A, Wply: b * tf * (h - tf) + (tw * hw ** 2) / 4 + 4 * af * yf, Avz: Math.max(A - 2 * b * tf + (tw + 2 * r) * tf, hw * tw), dWeb: h - 2 * tf - 2 * r };
}

// ── ברגים, טבלה 3.4 ──
const alphaV = (g: string) => (g === '4.6' || g === '5.6' || g === '8.8' ? 0.6 : 0.5);
/** גזירה, הברגה במישור הגזירה */
export const Fv = (d: number, g: string, planes = 1, beta = 1) => ((alphaV(g) * GRADES[g]!.fub * AS[d]!) / GAMMA.M2) * planes * beta;
export const Ft = (d: number, g: string) => (0.9 * GRADES[g]!.fub * AS[d]!) / GAMMA.M2;
export const Bp = (d: number, t: number, fu: number) => (0.6 * Math.PI * DM[d]! * t * fu) / GAMMA.M2;
export function Fb(d: number, g: string, t: number, fu: number, e1: number | null, p1: number | null, e2: number | null, p2: number | null, d0 = holeD(d)): number {
  const ad = Math.min(e1 === null ? Infinity : e1 / (3 * d0), p1 === null ? Infinity : p1 / (3 * d0) - 0.25);
  const ab = Math.max(0, Math.min(Number.isFinite(ad) ? ad : 1, GRADES[g]!.fub / fu, 1));
  const k1 = Math.max(0, Math.min(2.5, e2 === null ? 2.5 : (2.8 * e2) / d0 - 1.7, p2 === null ? 2.5 : (1.4 * p2) / d0 - 1.7));
  return (k1 * ab * fu * d * t) / GAMMA.M2;
}
/** גזירה שנותרת בבורג שנושא גם מתיחה */
export const FvWithTension = (fv: number, ft: number, ftRd: number) => Math.max(0, fv * (1 - ft / (1.4 * ftRd)));
export const longJoint = (Lj: number, d: number) => (Lj <= 15 * d ? 1 : Math.max(0.75, Math.min(1, 1 - (Lj - 15 * d) / (200 * d))));
/** לחיצת דופן בפח דק (EN 1993-1-3 טבלה 8.4) */
export function FbThin(d: number, t: number, fu: number, e1: number): number {
  const ab = Math.min(1, e1 / (3 * d)), kt = t <= 1.25 ? (0.8 * t + 1.5) / 2.5 : 1;
  return (2.5 * ab * kt * fu * d * t) / GAMMA.M2;
}

/** קבוצת ברגים אלסטית: כוח (Vx,Vy) ומומנט M סביב המרכז → כוח בכל בורג */
export function boltGroup(pts: [number, number][], Vx: number, Vy: number, M: number): { x: number; y: number; Fx: number; Fy: number; F: number }[] {
  const n = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / n, cy = pts.reduce((s, p) => s + p[1], 0) / n;
  const Ip = pts.reduce((s, p) => s + (p[0] - cx) ** 2 + (p[1] - cy) ** 2, 0);
  return pts.map(([x, y]) => {
    const k = Ip > 0 ? M / Ip : 0, Fx = Vx / n - k * (y - cy), Fy = Vy / n + k * (x - cx);
    return { x, y, Fx, Fy, F: Math.hypot(Fx, Fy) };
  });
}

// ── ריתוך, 4.5.3.3 ──
export const fvw = (m: Mat) => m.fu / SQ3 / (m.bw * GAMMA.M2);
/** גרון לריתוך כפול בחוזק מלא, לכל צד */
export const fullStrengthA = (t: number, m: Mat) => (((m.fy * t) / GAMMA.M0 / 2) * m.bw * GAMMA.M2 * Math.SQRT2) / m.fu;

// ── פלטות ──
export const shearGross = (A: number, fy: number) => (A * fy) / (SQ3 * GAMMA.M0);
export const shearNet = (Anv: number, fu: number) => (Anv * fu) / (SQ3 * GAMMA.M2);
export const tensionGross = (A: number, fy: number) => (A * fy) / GAMMA.M0;
export const tensionNet = (An: number, fu: number) => (0.9 * An * fu) / GAMMA.M2;
/** קריעת גוש, 3.10.2 */
export const blockTearing = (Ant: number, Anv: number, m: Mat, ecc: boolean) => ((ecc ? 0.5 : 1) * m.fu * Math.max(0, Ant)) / GAMMA.M2 + (m.fy * Math.max(0, Anv)) / (SQ3 * GAMMA.M0);
export const blockGroup = (n1: number, n2: number, p1: number, p2: number, e1: number, e2: number, d0: number, t: number, m: Mat, ecc: boolean) =>
  blockTearing((e2 + (n2 - 1) * p2 - (n2 - 0.5) * d0) * t, (e1 + (n1 - 1) * p1 - (n1 - 0.5) * d0) * t, m, ecc);
/** הגוף של קורה באזור הקיטום: חתך T (אגף אחד קוטם) או מלבן (שניים). SCI P358 בדיקות 4 עד 6. top, bot: עומק הקיטום */
export interface Notch { /** שטח גזירה */ Av: number; /** גובה הגוף שנותר */ h: number; W: number; V: number; /** יכולת מומנט לכוח גזירה נתון */ M: (V: number) => number; /** אורך קיטום שעד אליו היציבות המקומית אינה נבדקת */ L: number }
export function notched(s: ISec, top: number, bot: number, fy: number): Notch {
  const h = s.h - top - bot, t = s.tw, both = top > 0 && bot > 0, hw = both ? h : h - s.tf;
  const A = s.b * s.tf + hw * t, z = (s.b * s.tf * s.tf / 2 + hw * t * (s.tf + hw / 2)) / A, I = (s.b * s.tf ** 3) / 12 + s.b * s.tf * (z - s.tf / 2) ** 2 + (t * hw ** 3) / 12 + hw * t * (s.tf + hw / 2 - z) ** 2;
  const W = both ? (t * h * h) / 6 : I / Math.max(z, h - z), Av = both ? t * h : hw * t + ((t + 2 * s.r) * s.tf) / 2, V = shearGross(Av, fy);
  const k = s.h / t, [lim, c] = fy > 275 ? [48, 110000] : [54.3, 160000], deep = both ? Math.max(top, bot) > s.h / 5 : Math.max(top, bot) > s.h / 2;
  return { Av, h, W, V, M: (q) => ((W * fy) / GAMMA.M0) * (q <= V / 2 ? 1 : Math.max(0, 1 - ((2 * q) / V - 1) ** 2)), L: deep ? 0 : k <= lim ? s.h : (c * s.h) / k ** 3 };
}
/** קריעת גוש כשהכוח ניצב לטור הברגים ומושך אותו לשפה: מתיחה בין הברגים, גזירה בשני קווים. SCI P358 בדיקות 11 ו-12 */
export const blockPull = (n: number, p: number, e2: number, d0: number, t: number, m: Mat) => blockTearing((n - 1) * (p - d0) * t, 2 * t * (e2 - d0 / 2), m, false);
/** זוויתן מחובר ברגל אחת, 3.10.3 */
export function angleNet(n: number, Anet: number, t: number, d0: number, e2: number, p1: number, fu: number): number {
  if (n === 1) return (2 * (e2 - 0.5 * d0) * t * fu) / GAMMA.M2;
  const lo = n === 2 ? 0.4 : 0.5, x = Math.min(1, Math.max(0, (p1 - 2.5 * d0) / (2.5 * d0)));
  return ((lo + (0.7 - lo) * x) * Anet * fu) / GAMMA.M2;
}
/** קריסת רצועת פלטה בלחיצה (EN 1993-1-1 6.3.1, עקומה c) */
export function stripBuckling(t: number, Leff: number, b: number, fy: number): number {
  const lam = Leff / (t / Math.sqrt(12)) / (93.9 * Math.sqrt(235 / fy)), phi = 0.5 * (1 + 0.49 * (lam - 0.2) + lam * lam);
  return (Math.min(1, 1 / (phi + Math.sqrt(Math.max(phi * phi - lam * lam, 0)))) * b * t * fy) / GAMMA.M1;
}
export const whitmore = (L: number, w = 0) => w + 2 * L * Math.tan(Math.PI / 6);

// ── T-stub, 6.2.4 ──
export interface Leff { l1: number; l2: number }
const leff = (cp: number, nc: number): Leff => ({ l1: Math.min(cp, nc), l2: nc });
export function tstub(l: Leff, t: number, fy: number, m: number, e: number, ft: number, nBolts = 2): number {
  const M1 = (0.25 * l.l1 * t * t * fy) / GAMMA.M0, M2 = (0.25 * l.l2 * t * t * fy) / GAMMA.M0, n = Math.min(e, 1.25 * m), S = nBolts * ft;
  return Math.min((4 * M1) / m, (2 * M2 + n * S) / (m + n), S);
}
/** שורת ברגים רחוקה ממקשח (טבלאות 6.4, 6.6) */
export const leffRow = (m: number, e: number) => leff(2 * Math.PI * m, 4 * m + 1.25 * e);
/** שורה בחלק הבולט מעל האגף */
export const leffExt = (mx: number, ex: number, e: number, w: number, bp: number) =>
  leff(Math.min(2 * Math.PI * mx, Math.PI * mx + w, Math.PI * mx + 2 * e), Math.min(4 * mx + 1.25 * ex, e + 2 * mx + 0.625 * ex, 0.5 * bp, 0.5 * w + 2 * mx + 0.625 * ex));
/** השורה הראשונה מתחת לאגף, α=4.45 (חסם תחתון של איור 6.11) */
const ALPHA = 4.45;
export const leffFlange = (m: number) => leff(2 * Math.PI * m, ALPHA * m);
export type RowType = 'flange' | 'inner' | 'end';
export function leffGroup(types: RowType[], m: number, e: number, p: number[]): Leff {
  let cp = 0, nc = 0;
  types.forEach((t, i) => {
    if (i > 0 && i < types.length - 1) { const q = (p[i - 1]! + p[i]!) / 2; cp += 2 * q; nc += q; return; }
    const q = i === 0 ? p[0]! : p[i - 1]!;
    cp += Math.PI * m + q;
    nc += t === 'flange' ? 0.5 * q + ALPHA * m - (2 * m + 0.625 * e) : 2 * m + 0.625 * e + 0.5 * q;
  });
  return leff(cp, nc);
}

// ── רכיבי עמוד, 6.2.6 (β=1) ──
const omega = (beff: number, tw: number, Av: number) => 1 / Math.sqrt(1 + 1.3 * ((beff * tw) / Av) ** 2);
export const colWebShear = (c: ISec, fy: number) => (0.9 * fy * c.Avz) / (SQ3 * GAMMA.M0);
/** toEnd: מרחק ממרכז האגף הלוחץ עד קצה העמוד; הפיזור נעצר בקצה. proj: בליטת הפלטה מעבר לאגף; הפיזור ב-45° מוגבל אליה. beta: 0 כששני מומנטים שווים מאזנים זה את זה. */
export function colWebCompression(c: ISec, tfb: number, a: number, tp: number, fy: number, toEnd = Infinity, proj = Infinity, beta = 1): number {
  const full = tfb + 2 * Math.SQRT2 * a + 5 * (c.tf + c.r) + tp + Math.max(0, Math.min(tp, proj - Math.SQRT2 * a)), beff = full / 2 + Math.max(0, Math.min(full / 2, toEnd)), w = beta ? omega(beff, c.tw, c.Avz) : 1;
  const lp = 0.932 * Math.sqrt((beff * c.dWeb * fy) / (E * c.tw * c.tw)), rho = lp <= 0.72 ? 1 : (lp - 0.2) / lp ** 2;
  return Math.min((w * beff * c.tw * fy) / GAMMA.M0, (w * rho * beff * c.tw * fy) / GAMMA.M1);
}
export const colWebTension = (c: ISec, beff: number, fy: number, beta = 1) => ((beta ? omega(beff, c.tw, c.Avz) : 1) * beff * c.tw * fy) / GAMMA.M0;

// ── בסיס, 6.2.5 ──
export const fjd = (fck: number) => ((2 / 3) * fck) / GAMMA.c;
export function basePlateAxial(c: Pick<ISec, 'h' | 'b' | 'tw' | 'tf'>, bp: number, hp: number, tp: number, fy: number, f: number): number {
  const k = tp * Math.sqrt(fy / (3 * f * GAMMA.M0)), oh = Math.max((hp - c.h) / 2, 0), ob = Math.max((bp - c.b) / 2, 0);
  const bf = c.b + 2 * Math.min(k, ob), hi = (c.h - 2 * c.tf) / 2;
  if (k >= hi) return bf * (c.h + 2 * Math.min(k, oh)) * f;
  return (2 * bf * (c.tf + k + Math.min(k, oh)) + Math.max(c.h - 2 * c.tf - 2 * k, 0) * (c.tw + 2 * k)) * f;
}
/** אותו עיקרון לצינור: טבעת ברוחב t+2c סביב הדופן */
export function basePlateHollow(h: number, b: number, t: number, round: boolean, bp: number, hp: number, tp: number, fy: number, f: number): number {
  const k = tp * Math.sqrt(fy / (3 * f * GAMMA.M0)), co = Math.min(k, (hp - h) / 2, (bp - b) / 2), ci = Math.min(k, Math.min(h, b) / 2 - t);
  const area = (x: number, y: number) => (round ? (Math.PI * x * y) / 4 : x * y);
  return (area(h + 2 * co, b + 2 * co) - area(Math.max(0, h - 2 * t - 2 * ci), Math.max(0, b - 2 * t - 2 * ci))) * f;
}
/** גזירת עוגן, 6.2.2(7): הקטן מבין F1 (טבלה 3.4) ו-F2 (αb) */
export const anchorShear = (d: number, g: string) => Math.min(Fv(d, g), ((0.44 - 0.0003 * GRADES[g]!.fyb) * GRADES[g]!.fub * AS[d]!) / GAMMA.M2);

/**
 * עומס מרוכז על גוף קורה דרך האגף, בלי מקשחים (EN 1993-1-5 6.2 עד 6.5). end: מרחק מסוף אורך המגע לקצה הקורה.
 * ליד קצה חופשי: סוג c, kF=2+6(ss+c)/hw, ואורך אפקטיבי קצר יותר. במרחק של גובה הגוף ומעלה: סוג a, kF=6. ss אינו עולה על hw (6.3(1)).
 */
export function patchLoad(s: ISec, bearing: number, fy: number, end = Infinity): number {
  const hw = s.h - 2 * s.tf, ss = Math.min(bearing, hw), kF = Math.min(6, 2 + (6 * (ss + end)) / hw), Fcr = (0.9 * kF * E * s.tw ** 3) / hw, m1 = s.b / s.tw, le = Math.min((kF * E * s.tw ** 2) / (2 * fy * hw), ss + end);
  const run = (m2: number) => { const mid = ss + 2 * s.tf * (1 + Math.sqrt(m1 + m2)), ly = end >= hw ? mid : Math.min(mid, le + s.tf * Math.sqrt(m1 / 2 + (le / s.tf) ** 2 + m2), le + s.tf * Math.sqrt(m1 + m2)); return { ly, lam: Math.sqrt((ly * s.tw * fy) / Fcr) }; };
  let r = run(0); if (r.lam > 0.5) r = run(0.02 * (hw / s.tf) ** 2);
  return (Math.min(1, 0.5 / r.lam) * r.ly * s.tw * fy) / GAMMA.M1;
}

/** פלטה אורכית על דופן RHS, טבלה 7.13. מחוץ לתחום התוקף מוחזר null */
export function rhsFacePlate(b0: number, t0: number, fy: number, t1: number, h1: number): number | null {
  if (t1 / b0 > 0.2 || b0 / t0 > 30) return null;
  return (fy * t0 * t0 * ((2 * h1) / b0 + 4 * Math.sqrt(1 - t1 / b0))) / GAMMA.M5;
}
/** פלטה אורכית על CHS, טבלה 7.2 */
export const chsFacePlate = (d0: number, t0: number, fy: number, h1: number) => (5 * fy * t0 * t0 * (1 + (0.25 * h1) / d0)) / GAMMA.M5;

export { HW, holeD };
