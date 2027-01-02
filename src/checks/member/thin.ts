import { builtinRow } from '../../profiles/library';
import { sec } from '../../profiles/sec';
import type { Gamma, Station } from './ec3-member';
import { itemOf } from '../../basis';
import { E, epsilon, G, Ncr, reduction } from './lib';

/*
 * חתך אפקטיבי וחוזק חתך של פרופיל C או Z עם שפתיים, EN 1993-1-3:2006 עם EN 1993-1-5. יחידות: N, mm.
 * קמירה מקומית: רוחב אפקטיבי לפי 1993-1-5 טבלאות 4.1 ו-4.2. קמירת עיוות: השפה כקפיץ, 5.5.3.2, באיטרציה.
 * ריסון החיפוי ויציבות האגף החופשי: 10.1.4 ו-10.1.5.1. נבדק מול שלוש דוגמאות מפורסמות ב-tests/thin.test.ts.
 * לא נמצאה ספרייה מתאימה: eurocodepy כולל רק את מקדמי 1993-1-5, ומולה הם מוצלבים ב-engine/tests.
 */
export interface Geo { kind: 'C' | 'Z'; /** מידות קו האמצע, עד מפגש הקווים */ hp: number; bp: number; cp: number; t: number; /** רדיוס כיפוף פנימי */ r: number }
/** טקסט: למה הסעיפים אינם מכסים את הגאומטריה. rIn: רדיוס כיפוף פנימי ביחידות עובי, מבסיס התכן */
export function thinGeo(name: string, rIn = itemOf('bendR')!.value as number): Geo | string {
  const s = sec(name), d = s.p.dims, row = builtinRow(s.p.name), { h, b, c, t } = d as { h: number; b: number; c: number; t: number };
  if (!s.cold) return 'לא פרופיל C או Z'; if (row?.src === 'SIGMA' || row?.b2) return 'צורת החתך בקטלוג היא קירוב'; if (!c) return 'חתך בלי שפתיים עדיין אינו נכלל';
  if (h / t >= 233 || c / t > 20) return 'מידות מחוץ לתחום של EN 1993-1-3 סעיף 10.1.1';
  // 5.2, טבלה 5.1, ויחס השפה 5.2a
  if (b / t > 60 || c / t > 50 || h / t > 500) return 'מידות מחוץ לתחום של EN 1993-1-3 טבלה 5.1'; if (c / b < 0.2 || c / b > 0.6) return `יחס שפה c/b=${(c / b).toFixed(2)} מחוץ לתחום 0.2 עד 0.6`;
  return { kind: s.p.family as 'C' | 'Z', hp: h - t, bp: b - t, cp: c - t / 2, t, r: rIn * t };
}

// ───────── EN 1993-1-5, 4.4 ─────────
export const kInternal = (p: number) => (p >= 1 ? 4 : p > 0 ? 8.2 / (1.05 + p) : p > -1 ? 7.81 - 6.29 * p + 9.78 * p * p : 5.98 * (1 - Math.max(p, -3)) ** 2);
export const lamP = (b: number, t: number, fy: number, k: number, chi = 1) => (b / t / (28.4 * epsilon(fy) * Math.sqrt(k))) * Math.sqrt(chi);
export const rhoInternal = (l: number, p: number) => (l <= 0.5 + Math.sqrt(Math.max(0, 0.085 - 0.055 * p)) ? 1 : Math.min(1, (l - 0.055 * (3 + p)) / (l * l)));
export const rhoOutstand = (l: number) => (l <= 0.748 ? 1 : Math.min(1, (l - 0.188) / (l * l)));
/** שפה יחידה, 5.5.3.2(5) */
export const kLip = (r: number) => (r <= 0.35 ? 0.5 : 0.5 + 0.83 * Math.cbrt((r - 0.35) ** 2));
export const chiD = (l: number) => (l <= 0.65 ? 1 : l < 1.38 ? 1.47 - 0.723 * l : 0.66 / l);

export interface Stiff { /** רוחב ליד השפה, מוקטן */ be2: number; ce: number; X: number; K: number; As: number; Is: number; scr: number; n: number }
/** שפת קצה עם חלק האגף שלידה. be2: הרוחב האפקטיבי לפי שלב 1. kf: 0 כשהאגף השני מתוח, 1 כששניהם לחוצים */
export function stiffener(g: Geo, fy: number, k: number, psi: number, share: number, kf: number, E0 = E): Stiff {
  const kc = kLip(g.cp / g.bp), D = (E0 * g.t ** 3) / (4 * (1 - 0.09)); let X = 1, o: Stiff | null = null, first = 0;
  for (let n = 1; n <= 60; n++) {
    const be2 = share * rhoInternal(lamP(g.bp, g.t, fy, k, X), psi), ce = rhoOutstand(lamP(g.cp, g.t, fy, kc, X)) * g.cp, L = be2 + ce, As = g.t * L, a = (ce * ce) / (2 * L);
    const Is = (be2 * g.t ** 3) / 12 + (g.t * ce ** 3) / 12 + be2 * g.t * a * a + ce * g.t * (ce / 2 - a) ** 2, b1 = g.bp - (be2 * be2) / (2 * L), K = D / (b1 * b1 * g.hp + b1 ** 3 + 0.5 * b1 * b1 * g.hp * kf), scr = (2 * Math.sqrt(K * E0 * Is)) / As, x = chiD(Math.sqrt(fy / scr));
    o = { be2, ce, X: x, K, As, Is, scr, n }; if (n === 1) first = x; if (Math.abs(x - X) < 1e-4) break; X = x;
  }
  // 5.5.3.2(10): האיטרציה רשות. אם לא התכנסה נשארים בערך השמרני
  return o!.n >= 60 ? { ...o!, X: Math.min(first, o!.X) } : o!;
}

interface Seg { a: [number, number]; b: [number, number]; t: number }
export interface Props { A: number; /** מרכז הכובד: u לרוחב, v לגובה, ממרכז הגוף */ u: number; v: number; Iy: number; Iz: number; Iyz: number }
function props(l: Seg[]): Props {
  let A = 0, U = 0, V = 0, uu = 0, vv = 0, uv = 0;
  for (const s of l) { const w = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) * s.t; if (!(w > 0)) continue; const mu = (s.a[0] + s.b[0]) / 2, mv = (s.a[1] + s.b[1]) / 2, du = s.b[0] - s.a[0], dv = s.b[1] - s.a[1]; A += w; U += w * mu; V += w * mv; uu += w * (mu * mu + (du * du) / 12); vv += w * (mv * mv + (dv * dv) / 12); uv += w * (mu * mv + (du * dv) / 12); }
  const u = U / A, v = V / A; return { A, u, v, Iy: vv - A * v * v, Iz: uu - A * u * u, Iyz: uv - A * u * v };
}
export type Mode = 'gross' | 'N' | 'My';
export interface Eff extends Props { /** מודול לסיב העליון ולתחתון */ Wv: [number, number]; st: Stiff | null; web: { psi: number; rho: number } }
/** החתך האפקטיבי. My: האגף העליון לחוץ. C ו-Z סימטריים, ולכן זה נכון לשני הסימנים */
export function effective(g: Geo, fy: number, mode: Mode, E0 = E): Eff {
  const { hp, bp, cp, t } = g, H = hp / 2, s2 = g.kind === 'C' ? 1 : -1;
  let st: Stiff | null = null, web = { psi: 1, rho: 1 };
  /** אגף ושפה. side: 1 עליון. e1: רוחב ליד הגוף, e2: ליד השפה, k: יחס העובי של השפה */
  const flange = (side: 1 | -1, e1: number, e2: number, ce: number, k: number): Seg[] => { const d = side === 1 ? 1 : s2, v = side * H, u = d * bp; return e1 + e2 >= bp - 1e-9 ? [{ a: [0, v], b: [d * (bp - e2), v], t }, { a: [d * (bp - e2), v], b: [u, v], t: t * k }, { a: [u, v], b: [u, v - side * ce], t: t * k }] : [{ a: [0, v], b: [d * e1, v], t }, { a: [d * (bp - e2), v], b: [u, v], t: t * k }, { a: [u, v], b: [u, v - side * ce], t: t * k }]; };
  const full = (side: 1 | -1) => flange(side, bp / 2, bp / 2, cp, 1), whole: Seg = { a: [0, H], b: [0, -H], t };
  let segs: Seg[] = [whole, ...full(1), ...full(-1)];
  if (mode === 'N' || mode === 'My') {
    const both = mode === 'N', e1 = (rhoInternal(lamP(bp, t, fy, 4), 1) * bp) / 2; st = stiffener(g, fy, 4, 1, bp / 2, both ? 1 : 0, E0);
    const top = flange(1, e1, st.be2, st.ce, st.X), bot = both ? flange(-1, e1, st.be2, st.ce, st.X) : full(-1);
    // הגוף: ψ לפי האגף האפקטיבי והגוף המלא, 1993-1-5 4.4(3)
    const c = props([whole, ...top, ...bot]).v, zc = H - c, psi = both ? 1 : (zc - hp) / zc, rho = rhoInternal(lamP(hp, t, fy, kInternal(psi)), psi), he = both ? rho * hp : rho * Math.min(hp, zc); web = { psi, rho };
    const h1 = both ? he / 2 : 0.4 * he, h2 = both ? he / 2 : 0.6 * he + (hp - zc); segs = [...top, ...bot, ...(h1 + h2 >= hp - 1e-9 ? [whole] : [{ a: [0, H], b: [0, H - h1], t } as Seg, { a: [0, -H + h2], b: [0, -H], t } as Seg])];
  }
  const P = props(segs), dl = delta(g), Iy = P.Iy * (1 - 2 * dl), Iz = P.Iz * (1 - 2 * dl);
  return { A: P.A * (1 - dl), u: P.u, v: P.v, Iy, Iz, Iyz: P.Iyz * (1 - 2 * dl), Wv: [Iy / (H - P.v), Iy / (H + P.v)], st, web };
}
/** 5.1(4): השפעת עיגול הפינות. ארבע פינות של 90 מעלות */
export const delta = (g: Geo) => (0.43 * 4 * g.r) / (g.hp + 2 * g.bp + 2 * g.cp);

/** גזירה, 6.1.5, בלי הקשחה בסמך */
export const fbv = (l: number, fy: number) => (l <= 0.83 ? 0.58 * fy : l < 1.4 ? (0.48 * fy) / l : (0.67 * fy) / (l * l));
export const lamW = (s: number, t: number, fy: number) => 0.346 * (s / t) * Math.sqrt(fy / E);

export interface Modes { N: Eff; My: Eff; gross: Eff }
const memo = new Map<string, Modes>();
export function modes(name: string, g: Geo, fy: number): Modes { const k = `${name}|${g.r}|${fy}`; let m = memo.get(k); if (!m) { if (memo.size > 500) memo.clear(); m = { N: effective(g, fy, 'N'), My: effective(g, fy, 'My'), gross: effective(g, fy, 'gross') }; memo.set(k, m); } return m; }
export interface ThinSection { /** כוח צירי וכיפוף בציר החזק. הרכיב במישור החיפוי נישא על ידו */ bend: number; shear: number }
/** חוזק חתך בתחנה אחת: 6.1.8, 6.1.9, וגזירה עם כפיפה 6.1.10 בלי תרומת האגפים */
export function thinSection(m: Modes, g: Geo, fy: number, y: Gamma, q: Station): ThinSection {
  // γM: 10.1.4.1. γM0 רק כשהחתך כולו אפקטיבי. כאן הגדול מהשניים
  const f = fy / Math.max(y.M0, y.M1), n = q.N < 0 ? -q.N / (m.N.A * f) : q.N / (m.gross.A * f);
  const Vz = (g.hp * g.t * fbv(lamW(g.hp, g.t, fy), fy)) / y.M0, Vy = (2 * g.bp * g.t * fbv(lamW(g.bp, g.t, fy), fy)) / y.M0, shear = Math.max(Math.abs(q.Vz) / Vz, Math.abs(q.Vy) / Vy);
  return { bend: n + Math.abs(q.My) / (Math.min(...m.My.Wv) * f) + (shear > 0.5 ? (2 * shear - 1) ** 2 : 0), shear };
}

/** ניצול מכיפוף בציר החלש. המודול הוא של החתך האפקטיבי בלחיצה אחידה, שבו כל הרכיבים מוקטנים: קטן מהחתך האפקטיבי בכיפוף, לשני הסימנים */
export const weakAxis = (m: Modes, g: Geo, fy: number, y: Gamma, Mz: number): number => { const e = m.N, d = g.kind === 'C' ? Math.max(e.u + g.t / 2, g.bp - e.u + g.t / 2) : g.bp + g.t / 2 + Math.abs(e.u); return (Math.abs(Mz) * d) / (e.Iz * (fy / Math.max(y.M0, y.M1))); };

// ───────── EN 1993-1-3, 10.1: פטה שהחיפוי מחזיק את אחד האגפים שלה ─────────
const NU = 0.3;
/** עיוות מלוכד ומרכז גזירה, מהקואורדינטה הסקטוריאלית לאורך קו האמצע. Iw הוא השארית אחרי התאמה ליניארית ל-u ול-v */
export function warping(g: Geo): { Iw: number; /** מרחק מרכז הגזירה מהגוף, לצד הנגדי לאגפים */ e: number } {
  const H = g.hp / 2, s = g.kind === 'C' ? 1 : -1, p: [number, number][] = [[g.bp, H - g.cp], [g.bp, H], [0, H], [0, -H], [s * g.bp, -H], [s * g.bp, -H + g.cp]], w = [0]; p.slice(1).forEach((b, i) => w.push(w[i]! + p[i]![0] * b[1] - b[0] * p[i]![1]));
  const X = [p.map(() => 1), p.map((q) => q[0]), p.map((q) => q[1]), w], I = (a: number[], b: number[]) => p.slice(1).reduce((o, q, i) => o + g.t * Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1]) * ((a[i]! * b[i]! + a[i + 1]! * b[i + 1]!) / 3 + (a[i]! * b[i + 1]! + a[i + 1]! * b[i]!) / 6), 0);
  const A = I(X[0]!, X[0]!), c = (a: number, b: number) => I(X[a]!, X[b]!) - (I(X[a]!, X[0]!) * I(X[b]!, X[0]!)) / A, uu = c(1, 1), vv = c(2, 2), uv = c(1, 2), wu = c(3, 1), wv = c(3, 2), D = uu * vv - uv * uv, a = (wu * vv - wv * uv) / D, b = (wv * uu - wu * uv) / D;
  return { Iw: c(3, 3) - a * wu - b * wv, e: g.kind === 'C' ? Math.abs(b) : 0 };
}
/** האגף החופשי עם חמישית מהגוף, חתך מלא, סביב הציר שמקביל לגוף. 10.1.4.1 */
export function freeFlange(g: Geo): { A: number; I: number; W: number } {
  const P = props([{ a: [0, g.hp / 5], b: [0, 0], t: g.t }, { a: [0, 0], b: [g.bp, 0], t: g.t }, { a: [g.bp, 0], b: [g.bp, g.cp], t: g.t }]), d = delta(g), I = P.Iz * (1 - 2 * d); return { A: P.A * (1 - d), I, W: I / Math.max(P.u, g.bp - P.u) };
}
/** מקדם הכוח הצידי על האגף החופשי, 10.1.4.1(3) ואיור 10.3. a: מרחק הבורג מהגוף. בעילוי העומס עובר בבורג; אחרת המחמיר בין הבורג לגוף */
export function kh(g: Geo, m: Modes, a: number, uplift: boolean): number {
  const h = g.hp + g.t; if (g.kind === 'C') return (a + warping(g).e) / h;
  const k0 = Math.abs(m.gross.Iyz) / (2 * m.gross.Iy), up = Math.abs(k0 - a / h); return uplift ? up : Math.max(k0, up);
}
/** קפיץ צידי לאגף החופשי, N/mm², (10.13): עיוות הפרופיל וסיבוב החיפוי. CD: N. bmod: a במגע בגוף, 2a+b במגע בקצה האגף */
export const spring = (h: number, t: number, CD: number, bmod: number) => 1 / ((4 * (1 - NU * NU) * h * h * (h + bmod)) / (E * t ** 3) + (h * h) / CD);
/** (10.6) */
export const Rof = (K: number, la: number, I: number) => (K * la ** 4) / (Math.PI ** 4 * E * I);
/** טבלה 10.1, תקפה עד R=40. מעבר לזה נשארים בערך הגבול. פטה פשוטה; אחרת המחמיר מבין פשוטה וסמך */
export const kappa = (R: number, simple: boolean) => { const r = Math.min(R, 40), a = (1 - 0.0225 * r) / (1 + 1.013 * r); return simple ? a : Math.max(a, (1 + 0.0314 * r) / (1 + 0.396 * r)); };
/** אורך קריסה של האגף החופשי. פטה פשוטה בעילוי: (10.9) וטבלה 10.2b. אחרת: קורה על קפיצים בלחיצה אחידה, פתרון סגור שחוסם כל צורת מומנט */
export function lfz(R: number, la: number, simple: boolean): number {
  if (simple) return 0.694 * la * (1 + 5.45 * Math.min(R, 200) ** 1.27) ** -0.168;
  const n = Math.max(1, Math.floor(R ** 0.25)); return la / Math.sqrt(Math.min(n * n + R / (n * n), (n + 1) ** 2 + R / (n + 1) ** 2));
}
/** 10.1.4.2(1): 6.3.2.3 של EN 1993-1-1, עקומה b, תמירות התחלה 0.4, β=0.75 */
export const chiFz = (l: number) => { const F = 0.5 * (1 + 0.34 * (l - 0.4) + 0.75 * l * l); return l <= 0.4 ? 1 : Math.min(1, 1 / (l * l), 1 / (F + Math.sqrt(F * F - 0.75 * l * l))); };
/** קשיחות הגזירה הנדרשת מהחיפוי כדי שהאגף ייחשב מוחזק לצד, N, (10.1a) */
export const shearNeed = (g: Geo, m: Modes, It: number, L: number) => { const h = g.hp + g.t, k = (Math.PI / L) ** 2; return ((E * warping(g).Iw * k + G * It + (E * m.gross.Iz * k * h * h) / 4) * 70) / (h * h); };
/** קריסה בציר החזק עם כפיפה, 6.2.2 ו-6.2.5(2). עקומה c, המחמירה בטבלה 6.3. החזקה 0.8 מחמירה תמיד מסכום ליניארי */
export function strongAxis(m: Modes, fy: number, y: Gamma, N: number, M: number, L: number): { util: number; X: number } {
  const l = Math.sqrt((m.N.A * fy) / Ncr(m.gross.Iy, L)), X = reduction(l, 0.49), f = fy / Math.max(y.M0, y.M1); return { util: (N / (X * m.N.A * f)) ** 0.8 + (M / (Math.min(...m.My.Wv) * f)) ** 0.8, X };
}
export interface Held { R: number; K: number; l: number; X: number; kh: number; Mfz: number; util: number }
/** האגף החופשי, (10.3b) ו-(10.7). Mf: מומנט שלוחץ אותו. C: לחיצה, תמיד עם אורך הקריסה של לחיצה אחידה, 10.1.4.2(5). q: עומס, N/mm */
export function freeCheck(g: Geo, m: Modes, fy: number, y: Gamma, i: { Mf: number; C: number; q: number; la: number; simple: boolean; CD: number; a: number }): Held {
  const F = freeFlange(g), K = spring(g.hp + g.t, g.t, i.CD, 2 * i.a + g.bp), R = Rof(K, i.la, F.I), X = (l: number) => chiFz(l / Math.sqrt(F.I / F.A) / (Math.PI * Math.sqrt(E / fy))), l = lfz(R, i.la, i.simple), k = kh(g, m, i.a, i.simple), Mfz = i.Mf > 0 ? (kappa(R, i.simple) * k * i.q * i.la ** 2) / 8 : 0;
  return { R, K, l, X: X(l), kh: k, Mfz, util: (i.Mf / m.My.Wv[0] / X(l) + i.C / m.N.A / X(lfz(R, i.la, false)) + Mfz / F.W) / (fy / Math.max(y.M0, y.M1)) };
}
