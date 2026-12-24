import { builtinRow } from '../../profiles/library';
import { sec } from '../../profiles/sec';
import type { Gamma, Station } from './ec3-member';
import { E, epsilon } from './lib';

/*
 * חתך אפקטיבי וחוזק חתך של פרופיל C או Z עם שפתיים, EN 1993-1-3:2006 עם EN 1993-1-5. יחידות: N, mm.
 * קמירה מקומית: רוחב אפקטיבי לפי 1993-1-5 טבלאות 4.1 ו-4.2. קמירת עיוות: השפה כקפיץ, 5.5.3.2, באיטרציה.
 * נבדק מול שתי דוגמאות מפורסמות ב-tests/thin.test.ts. יציבות האלמנט אינה מחושבת כאן.
 * לא נמצאה ספרייה מתאימה: eurocodepy כולל רק את מקדמי 1993-1-5, ומולה הם מוצלבים ב-engine/tests.
 */
export interface Geo { kind: 'C' | 'Z'; /** מידות קו האמצע, עד מפגש הקווים */ hp: number; bp: number; cp: number; t: number; /** רדיוס כיפוף פנימי */ r: number }
/** בקטלוג אין רדיוס כיפוף. **הנחת תוכנה**: 1.5t. משפיע על השטח ועל האינרציה בלבד, דרך δ */
export const R_IN = 1.5;
/** null עם סיבה: גאומטריה שהסעיפים אינם מכסים */
export function thinGeo(name: string): Geo | string {
  const s = sec(name), d = s.p.dims, row = builtinRow(s.p.name), { h, b, c, t } = d as { h: number; b: number; c: number; t: number };
  if (!s.cold) return 'לא פרופיל C או Z'; if (row?.src === 'SIGMA' || row?.b2) return 'צורת החתך בקטלוג היא קירוב'; if (!c) return 'חתך בלי שפתיים עדיין אינו נכלל';
  // 5.2, טבלה 5.1, ויחס השפה 5.2a
  if (b / t > 60 || c / t > 50 || h / t > 500) return 'מידות מחוץ לתחום של EN 1993-1-3 טבלה 5.1'; if (c / b < 0.2 || c / b > 0.6) return `יחס שפה c/b=${(c / b).toFixed(2)} מחוץ לתחום 0.2 עד 0.6`;
  return { kind: s.p.family as 'C' | 'Z', hp: h - t, bp: b - t, cp: c - t / 2, t, r: R_IN * t };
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
/** מה לוחץ את החתך. web, lip: כפיפה בציר החלש שלוחצת את הגוף או את השפתיים */
export type Mode = 'gross' | 'N' | 'My' | 'web' | 'lip';
export interface Eff extends Props { /** מודול בכל אחד מהסיבים הקיצוניים; 0 כשאינו רלוונטי */ Wv: [number, number]; Wu: [number, number]; st: Stiff | null; web: { psi: number; rho: number } }
const at = (a: number, b: number, k: number) => a + (b - a) * k;
/** החתך האפקטיבי. My: האגף העליון לחוץ. C ו-Z סימטריים, ולכן זה נכון לשני הסימנים */
export function effective(g: Geo, fy: number, mode: Mode, E0 = E): Eff {
  // ב-Z הגוף על הציר החלש: בשני הסימנים נלחצת שפה אחת
  if (g.kind === 'Z' && mode === 'web') mode = 'lip';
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
  } else if (mode !== 'gross') {
    // ציר חלש. ב-Z הגוף על הציר, אגף אחד נלחץ בשפה והשני נמתח
    let c = props(segs).u;
    for (let i = 0; i < 40; i++) {
      const lipUp = mode === 'lip', x = lipUp ? bp - c : c, far = lipUp ? -c : c - bp, psi = Math.max(-3, far / x), k = kInternal(psi), be = rhoInternal(lamP(bp, t, fy, k), psi) * (psi < 0 ? bp / (1 - psi) : bp), top: Seg[] = [], twin = g.kind === 'C';
      if (lipUp) {
        const share = psi < 0 ? 0.4 * (bp / (1 - psi)) : (2 / (5 - psi)) * bp; st = stiffener(g, fy, k, psi, share, twin ? 1 : 0, E0); const e1 = be - (psi < 0 ? 0.4 * be : (2 / (5 - psi)) * be) + (psi < 0 ? bp - bp / (1 - psi) : 0);
        top.push(...flange(1, e1, st.be2, st.ce, st.X), ...(twin ? flange(-1, e1, st.be2, st.ce, st.X) : full(-1))); segs = [whole, ...top];
      } else {
        const e1 = psi < 0 ? 0.4 * be : (2 / (5 - psi)) * be, e2 = be - e1 + (psi < 0 ? bp - bp / (1 - psi) : 0), wr = twin ? rhoInternal(lamP(hp, t, fy, 4), 1) : 1; web = { psi: 1, rho: wr };
        segs = [...(wr < 1 ? [{ a: [0, H], b: [0, H - (wr * hp) / 2], t } as Seg, { a: [0, -H + (wr * hp) / 2], b: [0, -H], t } as Seg] : [whole]), ...flange(1, e1, e2, cp, 1), ...(twin ? flange(-1, e1, e2, cp, 1) : full(-1))];
      }
      const n = props(segs).u; if (Math.abs(n - c) < 1e-3) { c = n; break; } c = at(c, n, 0.7);
    }
  }
  const P = props(segs), dl = delta(g), Iy = P.Iy * (1 - 2 * dl), Iz = P.Iz * (1 - 2 * dl), u0 = g.kind === 'C' ? 0 : -bp;
  return { A: P.A * (1 - dl), u: P.u, v: P.v, Iy, Iz, Iyz: P.Iyz * (1 - 2 * dl), Wv: [Iy / (H - P.v), Iy / (H + P.v)], Wu: [Iz / (P.u - u0), Iz / (bp - P.u)], st, web };
}
/** 5.1(4): השפעת עיגול הפינות. ארבע פינות של 90 מעלות */
export const delta = (g: Geo) => (0.43 * 4 * g.r) / (g.hp + 2 * g.bp + 2 * g.cp);

/** גזירה, 6.1.5, בלי הקשחה בסמך */
export const fbv = (l: number, fy: number) => (l <= 0.83 ? 0.58 * fy : l < 1.4 ? (0.48 * fy) / l : (0.67 * fy) / (l * l));
export const lamW = (s: number, t: number, fy: number) => 0.346 * (s / t) * Math.sqrt(fy / E);

const memo = new Map<string, { N: Eff; My: Eff; web: Eff; lip: Eff; gross: Eff }>();
export function modes(name: string, g: Geo, fy: number) { const k = `${name}|${fy}`; let m = memo.get(k); if (!m) { if (memo.size > 500) memo.clear(); m = { N: effective(g, fy, 'N'), My: effective(g, fy, 'My'), web: effective(g, fy, 'web'), lip: effective(g, fy, 'lip'), gross: effective(g, fy, 'gross') }; memo.set(k, m); } return m; }
export interface ThinSection { /** החיפוי מונע תזוזה לצד ונושא את הכוח במישורו: כוח צירי וכיפוף בציר החזק */ held: number; /** בלי ריסון: גם הציר החלש, וב-Z כיפוף בצירים הראשיים */ free: number; shear: number }
/**
 * חוזק חתך בתחנה אחת, בשני גבולות. ריסון החיפוי אינו במודל, ולכן המציאות ביניהם.
 * held: 6.1.8 ו-6.1.9 בלי הציר החלש. free ב-C: אותו סכום עם הציר החלש ועם המומנט מהיסט מרכז הכובד.
 * free ב-Z: הכיפוף אינו סביב ציר הגוף. המאמצים לפי שלושת האינרציות, על החתך האפקטיבי בלחיצה אחידה, שהוא הקטן ביותר.
 */
export function thinSection(name: string, g: Geo, fy: number, y: Gamma, q: Station): ThinSection {
  const m = modes(name, g, fy), f = fy / y.M0, My = Math.abs(q.My), Mz = Math.abs(q.Mz), C = Math.max(0, -q.N), wz = q.Mz >= 0 ? m.lip : m.web, Wy = Math.min(...m.My.Wv), Wz = Math.min(...wz.Wu);
  const n = C ? C / (m.N.A * f) : Math.max(0, q.N) / (m.gross.A * f), held = n + My / (Wy * f);
  let free = held + (Mz + C * Math.abs(m.N.u - m.gross.u)) / (Wz * f);
  if (g.kind === 'Z') { const P = m.N, D = P.Iy * P.Iz - P.Iyz ** 2, H = g.hp / 2, pts = [[g.bp, H - g.cp], [g.bp, H], [0, H], [0, -H], [-g.bp, -H], [-g.bp, -H + g.cp]] as const, s = Math.max(...[1, -1].flatMap((k) => pts.map(([u, v]) => Math.abs((My * (P.Iz * (v - P.v) - P.Iyz * (u - P.u)) + k * Mz * (P.Iy * (u - P.u) - P.Iyz * (v - P.v))) / D)))); free = Math.max(free, (C / P.A + Math.max(0, q.N) / m.gross.A + s) / f); }
  const Vz = (g.hp * g.t * fbv(lamW(g.hp, g.t, fy), fy)) / y.M0, Vy = (2 * g.bp * g.t * fbv(lamW(g.bp, g.t, fy), fy)) / y.M0, shear = Math.max(Math.abs(q.Vz) / Vz, Math.abs(q.Vy) / Vy), plus = shear > 0.5 ? (2 * shear - 1) ** 2 : 0; // 6.1.10, בלי תרומת האגפים
  return { held: held + plus, free: free + plus, shear };
}
