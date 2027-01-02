import * as C from '../ec3';
import { epsilon, E, reduction, type Shape } from './lib';
import type { Gamma, Station } from './ec3-member';

/*
 * קטע הברך של קורת גג: גוף משולש ואגף משופע מתחת לקורה. יחידות: N, mm, MPa.
 * הקורה עצמה נבדקת (members.ts) לאורך הברך במומנט שקול, ומקצה הברך במומנט המלא. ראו eased. כאן נבדקים גם החלקים שהברך מוסיפה, וקצה הברך.
 * - מאמץ אלסטי בחתך המורכב, בחמישה חתכים. האגף התחתון של הקורה אינו נספר, כמו ב-Steel Buildings in Europe חלק 4, נספח D.
 * - קריסה לצד של האגף הלחוץ: מוט שקול, אגף הברך ושליש מהגוף הלחוץ. SCI P397, נספח D, 11.2.1.
 * - כוח ניצב בקצה: רכיב הכוח באגף הברך בחתך המורכב, עם האגף התחתון של הקורה. New Steel Construction, אפריל 2023.
 */
export interface Haunch {
  /** מקצה האלמנט ועד תחילת הברך ועד סופה, לאורך הקורה */ x0: number; x1: number;
  /** לעומק, בניצב לקורה, ליד העמוד */ h: number; b: number; tf: number; tw: number;
  /** גרון הריתוך של הגוף, ושל קצה האגף */ aW: number; aT: number;
  /** הזווית בין אגף הברך לאגף הקורה */ alpha: number; /** הצד של הברך במערכת הקורה */ side: 1 | -1; /** מקשחים בקורה בקצה הברך */ stiff: boolean;
}
export interface Compound { A: number; I: number; /** ממרכז הקורה אל המרכז המשותף, כלפי הברך */ z: number; /** מהמרכז המשותף: פני אגף הברך, ואמצע עוביו */ out: number; mid: number; /** חלק הברך: שטח ומומנט סטטי */ Ah: number; Sh: number; Af: number }
type Rafter = Pick<Shape, 'h' | 'b' | 'tw' | 'tf' | 'A' | 'Iy'>;
/** d: עומק הברך בחתך, עד פני האגף שלה. inner: האגף התחתון של הקורה נספר */
export function compound(s: Rafter, q: Pick<Haunch, 'b' | 'tf' | 'tw'>, d: number, inner: boolean): Compound {
  const D = Math.max(d, q.tf), web = D - q.tf, parts: [number, number, number][] = inner ? [[s.A, 0, s.Iy]] : [[s.b * s.tf, -(s.h - s.tf) / 2, (s.b * s.tf ** 3) / 12], [s.tw * (s.h - s.tf), s.tf / 2, (s.tw * (s.h - s.tf) ** 3) / 12]];
  const f: [number, number, number] = [q.b * q.tf, s.h / 2 + D - q.tf / 2, (q.b * q.tf ** 3) / 12], w: [number, number, number] = [q.tw * web, s.h / 2 + web / 2, (q.tw * web ** 3) / 12]; parts.push(f, w);
  const A = parts.reduce((a, x) => a + x[0], 0), z = parts.reduce((a, x) => a + x[0] * x[1], 0) / A, I = parts.reduce((a, x) => a + x[2] + x[0] * (x[1] - z) ** 2, 0);
  return { A, I, z, out: s.h / 2 + D - z, mid: f[1] - z, Ah: f[0] + w[0], Sh: f[0] * (f[1] - z) + w[0] * (w[1] - z), Af: f[0] };
}
/** N: לחיצה חיובית. M: חיובי כשאגף הברך לחוץ. שניהם סביב ציר הקורה. המאמץ חיובי בלחיצה */
export const stressAt = (c: Compound, N: number, M: number, y: number) => N / c.A + ((M - N * c.z) * y) / c.I;

/** 4.10(2): הרוחב של אגף לא מוקשח שמקבל כוח מפלטה שמרותכת לרוחבו */
export const beffFlange = (s: Pick<Shape, 'b' | 'tw' | 'tf' | 'r'>, tp: number, fyf: number, fyp: number) => Math.min(s.b, s.tw + 2 * s.r + 7 * Math.min(1, (s.tf / tp) * (fyf / fyp)) * s.tf);
/** 4.10(3). מעל 1: נדרשים מקשחים, בלי קשר לגודל הכוח */
export const tipRule = (s: Pick<Shape, 'b' | 'tw' | 'tf' | 'r'>, bp: number, tp: number, f: C.Mat, p: C.Mat) => ((p.fy / p.fu) * bp) / beffFlange(s, tp, f.fy, p.fy);
/** גוף הקורה מול הכוח הניצב, 6.2.6.2 ו-6.2.6.7(3). אורך הנשיאה: עובי אגף הברך במקביל לקורה. sc: מאמץ הלחיצה לאורך הגוף */
export function tipWeb(s: Pick<Shape, 'h' | 'b' | 'tw' | 'tf' | 'r'>, tf: number, a: number, alpha: number, fy: number, sc: number): number {
  const w = C.iSec(s), beff = tf / Math.sin(alpha) + 2 * Math.SQRT2 * a + 5 * (s.tf + s.r), kwc = sc <= 0.7 * fy ? 1 : Math.max(0, 1.7 - sc / fy), om = 1 / Math.sqrt(1 + 1.3 * ((beff * s.tw) / w.Avz) ** 2), lp = 0.932 * Math.sqrt((beff * w.dWeb * fy) / (E * s.tw ** 2)), rho = lp <= 0.72 ? 1 : (lp - 0.2) / lp ** 2;
  return (om * kwc * beff * s.tw * fy) / C.GAMMA.M0 * Math.min(1, (rho * C.GAMMA.M0) / C.GAMMA.M1);
}
/** קריסה לצד של האגף הלחוץ. d: עומק הברך בשליש האורך. L: בין תמיכות האגף. s1: המאמץ המרבי */
export function teeBuckling(s: Rafter, q: Pick<Haunch, 'b' | 'tf' | 'tw'>, d: number, L: number, s1: number, fy: number, g: Gamma): { N: number; Rd: number; i: number; X: number } {
  const web = (s.h + d - s.tf - q.tf) / 6, A = q.b * q.tf + web * q.tw, I = (q.tf * q.b ** 3 + web * q.tw ** 3) / 12, i = Math.sqrt(I / A), lam = L / i / (Math.PI * Math.sqrt(E / fy)), X = reduction(lam, 0.49); return { N: s1 * A, Rd: (X * A * fy) / g.M1, i, X };
}
const lerp = (st: Station[], x: number, k: 'N' | 'My' | 'Vz') => { let i = st.findIndex((p) => p.x >= x); if (i < 0) return st[st.length - 1]![k]; if (!i) return st[0]![k]; const a = st[i - 1]!, b = st[i]!, d = b.x - a.x; return d < 1e-6 ? b[k] : a[k] + ((b[k] - a[k]) * (x - a.x)) / d; };
const mix = (st: Station[], x: number): Station => { const i = st.findIndex((p) => p.x >= x); if (i < 0) return { ...st[st.length - 1]!, x }; if (!i) return { ...st[0]!, x }; const a = st[i - 1]!, b = st[i]!, t = b.x - a.x < 1e-6 ? 1 : (x - a.x) / (b.x - a.x), q = { x } as Station; for (const k of ['N', 'Vy', 'Vz', 'Mx', 'My', 'Mz'] as const) q[k] = a[k] + (b[k] - a[k]) * t; if (a.Mw || b.Mw) q.Mw = (a.Mw ?? 0) + ((b.Mw ?? 0) - (a.Mw ?? 0)) * t; return q; };
/**
 * תחנות הקורה, כשהמומנט לאורך הברך מוחלף במומנט שקול: זה שמביא את הקורה לבדה לאותו ניצול כמו המאמץ האלסטי הגבוה בחתך המורכב, בפן העליון או באגף הברך.
 * הוא אינו עולה על המומנט בפועל, כי הברך אינה מחלישה את הקורה. הכוח הצירי, הגזירה והמומנט בציר החלש נשארים כולם על הקורה לבדה.
 * מציר העמוד עד תחילת הברך אין קורה, ולכן נלקח המומנט בתחילת הברך. בקצה הברך נוספת תחנה עם המומנט המלא.
 * st: x מהקצה שבו הברך. W: מודול החתך של הקורה לפי המחלקה. fy: של הקורה. fyh: של הברך
 */
export function eased(s: Shape, q: Haunch, st: Station[], W: number, fy: number, fyh: number): Station[] {
  if (!st.length || q.x1 <= q.x0) return st; const cos2 = Math.cos(q.alpha) ** 2, at = (p: Station): Station => {
    const c = compound(s, q, (q.h * (q.x1 - p.x)) / (q.x1 - q.x0), false), N = -p.N, M = -q.side * p.My, m = (M - N * c.z) / c.I, u = Math.max((Math.abs(m) * c.out) / cos2 / fyh, (Math.abs(m) * (s.h / 2 + c.z)) / fy); return { ...p, My: Math.sign(p.My) * Math.min(Math.abs(p.My), u * W * fy) };
  };
  const first = at(mix(st, q.x0)); return [...st.filter((p) => p.x < q.x0 - 1e-6).map((p) => ({ ...p, My: first.My })), first, ...st.filter((p) => p.x > q.x0 + 1e-6 && p.x < q.x1 - 1e-6).map(at), mix(st, q.x1), ...st.filter((p) => p.x > q.x1 + 1e-6)];
}
/**
 * תחנות עמוד, כשבין תחתית הברך לציר הקורה (from עד to, x לאורך העמוד) המומנט אינו עולה על זה שבתחתית הברך. SCI P397 10.1, Steel Buildings in Europe חלק 4 נספח D.
 * בגובה הזה העמוד הוא חלק מהמחבר, ונבדק שם: גזירת הגוף, לחיצה ומתיחה (EN 1993-1-8 6.2.6).
 */
export function belowKnee(st: Station[], from: number, to: number): Station[] {
  const a = Math.min(from, to), b = Math.max(from, to); if (!st.length || b - a < 1) return st; const edge = mix(st, from), cap = Math.abs(edge.My);
  const l = st.filter((p) => Math.abs(p.x - from) > 1e-6).map((p) => (p.x > a - 1e-6 && p.x < b + 1e-6 ? { ...p, My: Math.sign(p.My) * Math.min(Math.abs(p.My), cap) } : p)); return [...l, edge].sort((p, q) => p.x - q.x);
}
export interface HaunchRow { key: string; name: string; ref: string; util: number; detail: string }
/** כל בדיקות הברך בצירוף אחד. st: תחנות הקורה, x מהקצה שבו הברך. L: אורך הקריסה של האגף */
export function haunchRows(s: Shape, q: Haunch, st: Station[], L: number, grade: string, g: Gamma): HaunchRow[] {
  if (!st.length) return []; const m = C.steel(grade, Math.max(q.tf, q.tw)), mr = C.steel(grade, Math.max(s.tf, s.tw)), cos2 = Math.cos(q.alpha) ** 2, out: HaunchRow[] = [], kN = (x: number) => (x / 1e3).toFixed(0), put = (key: string, name: string, ref: string, util: number, detail: string) => { if (util > 1e-6) out.push({ key, name, ref, util, detail }); };
  const P = [0, 0.25, 0.5, 0.75, 1].map((t) => { const x = q.x0 + t * (q.x1 - q.x0), N = -lerp(st, x, 'N'), M = -q.side * lerp(st, x, 'My'), d = q.h * (1 - t), c = compound(s, q, d, false), full = compound(s, q, d, true); return { x, d, N, M, c, full, sig: stressAt(c, N, M, c.out), force: (N * full.Ah) / full.A + ((M - N * full.z) * full.Sh) / full.I }; });
  const top = P.reduce((a, b) => (Math.abs(b.sig) > Math.abs(a.sig) ? b : a)), at = (p: (typeof P)[0]) => `x=${(p.x / 1e3).toFixed(2)} m, עומק הברך ${p.d.toFixed(0)}, N=${kN(-p.N)} kN, M=${(p.M / 1e6).toFixed(1)} kNm`;
  put('hs', 'ברך: מאמץ באגף', 'EN 1993-1-1 6.2.1(5)', Math.abs(top.sig) / cos2 / (m.fy / g.M0), `${(Math.abs(top.sig) / cos2).toFixed(0)} MPa ב${top.sig > 0 ? 'לחיצה' : 'מתיחה'}. ${at(top)}`);
  const press = Math.max(0, ...P.map((p) => p.sig));
  if (press > 0) {
    const t = teeBuckling(s, q, (q.h * 2) / 3, L, press / cos2, m.fy, g); put('hb', 'ברך: קריסה לצד של האגף הלחוץ', 'EN 1993-1-1 6.3.1, מוט שקול לפי SCI P397', t.N / t.Rd, `N=${kN(t.N)} kN מול ${kN(t.Rd)}, L=${(L / 1e3).toFixed(2)} m, i=${t.i.toFixed(0)}, χ=${t.X.toFixed(2)}`);
    // טבלה 5.2, גוף הברך בין האגף שלה לקורה. ε לפי המאמץ בפועל, 5.5.2(9)
    for (const p of P) { const w = p.d - q.tf, s1 = stressAt(p.c, p.N, p.M, p.c.out - q.tf), s0 = stressAt(p.c, p.N, p.M, p.c.out - p.d), hi = Math.max(s1, s0); if (w < 1 || hi <= 0) continue; const psi = Math.min(s1, s0) / hi, e = epsilon(Math.min(m.fy, Math.max(hi, 0.25 * m.fy))), lim = psi > -1 ? (42 * e) / (0.67 + 0.33 * psi) : 62 * e * (1 - psi) * Math.sqrt(-psi); put('hw', 'ברך: יציבות מקומית של הגוף', 'EN 1993-1-1 טבלה 5.2, 5.5.2(9)', w / q.tw / lim, `c/t=${(w / q.tw).toFixed(1)} מול ${lim.toFixed(1)}, מאמץ ${hi.toFixed(0)} MPa, ψ=${psi.toFixed(2)}`); }
  }
  // קצה הברך
  const e = P[4]!, F = stressAt(e.full, e.N, e.M, e.full.mid) * e.full.Af, T = Math.abs(F) * Math.tan(q.alpha), sc = Math.max(0, e.N / s.A + (e.M * (s.h / 2 - s.tf - s.r)) / s.Iy);
  put('ht', 'ברך: ריתוך קצה האגף לקורה', 'EN 1993-1-8 4.5.3.3', Math.abs(F) / Math.cos(q.alpha) / (q.b * q.aT * C.fvw(mr)), `F=${kN(Math.abs(F))} kN, גרון ${q.aT.toFixed(0)} לכל רוחב האגף`);
  if (!q.stiff) {
    const web = tipWeb(s, q.tf, q.aT, q.alpha, mr.fy, sc), pull = Math.min(web, (beffFlange(s, q.tf, mr.fy, m.fy) * q.tf * mr.fy) / g.M0), Rd = F >= 0 ? web : pull;
    put('hp', 'ברך: כוח ניצב לקורה בקצה', F >= 0 ? 'EN 1993-1-8 6.2.6.2, 6.2.6.7(3)' : 'EN 1993-1-8 6.2.6.3, 4.10', T / Rd, `${kN(T)} kN מול ${kN(Rd)}, מכוח של ${kN(Math.abs(F))} kN באגף הברך ב${F >= 0 ? 'לחיצה' : 'מתיחה'}, בזווית ${((q.alpha * 180) / Math.PI).toFixed(1)}°`);
  }
  // גזירה לאורך הקורה: ההפרש בכוח של חלקי הברך בין חתכים, ובכל חתך VS/I
  const fl = Math.max(...P.slice(1).map((p, i) => Math.abs(p.force - P[i]!.force) / (p.x - P[i]!.x)), ...P.map((p) => Math.abs((lerp(st, p.x, 'Vz') * p.full.Sh) / p.full.I))), Rq = Math.min(2 * q.aW * C.fvw(mr), (q.tw * m.fy) / Math.sqrt(3) / g.M0); put('hq', 'ברך: ריתוך הגוף לקורה', 'EN 1993-1-8 4.5.3.3', fl / Rq, `${fl.toFixed(0)} N/mm מול ${Rq.toFixed(0)}`);
  return out;
}
