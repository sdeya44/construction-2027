import { E, G, type Shape } from './lib';
import type { Station } from './ec3-member';

/*
 * פיתול של חתך I או H: סן-ונאן יחד עם עיוות מלוכד (EN 1993-1-1 6.2.7). יחידות: N, mm.
 * E·Iw·θ'' − G·It·θ = −T(x), כאשר θ=φ'. הקצוות חופשיים לעיוות: θ'=0. כך המומנט באגפים בין הקצוות גדול יותר, כמו ב-SCI P385.
 * המומנט בכל אגף: Mw = E·Iw·φ''/(h−tf). הסיבוב יחסית לקו שבין הקצוות מוסיף מומנט בציר החלש, φ·My.
 * נבדק מול SCI P385, דוגמה 1, ב-tests/torsion.test.ts.
 */
export interface Warp { /** מומנט באגף אחד */ M: number; /** סיבוב */ phi: number }
const N = 120;
/** st: תחנות לאורך האלמנט, x עולה. מוחזר ערך לכל תחנה */
export function warping(s: Shape, st: { x: number; Mx: number }[]): Warp[] {
  const zero = st.map(() => ({ M: 0, phi: 0 })), x0 = st[0]?.x ?? 0, L = (st[st.length - 1]?.x ?? 0) - x0; if ((s.kind !== 'I' && s.kind !== 'U') || !s.Iw || L < 1) return zero;
  // אלמנטים ליניאריים. בכל אלמנט המומנט המפתל נלקח כממוצע מדויק של הקו בין התחנות, כדי שקפיצה בנקודת עומס לא תיטשטש
  const d = L / N, k = (E * s.Iw) / d, m = (G * s.It * d) / 6, a = new Float64Array(N + 1), f = new Float64Array(N + 1), c = m - k, P = prefix(st);
  let prev = P(x0); for (let e = 0; e < N; e++) { const q = P(x0 + (e + 1) * d), F = (q - prev) / 2; f[e]! += F; f[e + 1]! += F; prev = q; a[e]! += k + 2 * m; a[e + 1]! += k + 2 * m; }
  for (let i = 1; i <= N; i++) { const w = c / a[i - 1]!; a[i]! -= w * c; f[i]! -= w * f[i - 1]!; } const t = new Float64Array(N + 1); t[N] = f[N]! / a[N]!; for (let i = N - 1; i >= 0; i--) t[i] = (f[i]! - c * t[i + 1]!) / a[i]!;
  // B(x) = ∫(G·It·θ − T)dx, מאיזון. חלק יותר מגזירה של θ
  const B = new Float64Array(N + 1), ph = new Float64Array(N + 1); for (let i = 1; i <= N; i++) { const avg = ((t[i - 1]! + t[i]!) / 2) * d; ph[i] = ph[i - 1]! + avg; B[i] = B[i - 1]! + G * s.It * avg - (P(x0 + i * d) - P(x0 + (i - 1) * d)); }
  const at = (v: Float64Array, x: number) => { const r = Math.min(N - 1e-9, Math.max(0, (x - x0) / d)), i = Math.floor(r); return v[i]! + (v[i + 1]! - v[i]!) * (r - i); };
  return st.map((p) => ({ M: at(B, p.x) / (s.h - s.tf), phi: at(ph, p.x) - (ph[N]! * (p.x - x0)) / L }));
}
/** ∫Mx מתחילת האלמנט */
function prefix(st: { x: number; Mx: number }[]): (x: number) => number {
  const I = [0]; for (let i = 1; i < st.length; i++) I.push(I[i - 1]! + ((st[i]!.Mx + st[i - 1]!.Mx) / 2) * (st[i]!.x - st[i - 1]!.x)); let j = 1;
  return (x) => { while (j < st.length - 1 && st[j]!.x < x) j++; while (j > 1 && st[j - 1]!.x > x) j--; const a = st[j - 1]!, b = st[j]!, h = b.x - a.x, u = Math.min(h, Math.max(0, x - a.x)); return h < 1e-9 ? I[j]! : I[j - 1]! + u * (a.Mx + ((b.Mx - a.Mx) * u) / (2 * h)); };
}
/** מתחת לניצול הזה בפיתול אין משמעות לעיוות המלוכד */
const SMALL = 0.002;
/** תחנות עם המומנט באגפים ועם φ·My בציר החלש. Mw מוחלט */
export function twisted(s: Shape, fy: number, st: Station[]): Station[] {
  // U: הכוחות באנליזה פועלים בציר השרטוט, ומרכז הגזירה בצד השני של הגוף. הכיוון תלוי בהצבה, ולכן נבדקים שניהם
  if (s.u) { const e = s.u.ea, two = [1, -1].map((k) => bent(s, fy, st.map((p) => ({ ...p, Mx: p.Mx + k * e * p.Vz })))); return two[0]!.map((a, i) => { const b = two[1]![i]!, big = (x: number, y: number) => (Math.abs(x) >= Math.abs(y) ? x : y); return { ...a, Mx: big(a.Mx, b.Mx), Mz: big(a.Mz, b.Mz), ...(a.Mw !== undefined || b.Mw !== undefined ? { Mw: Math.max(a.Mw ?? 0, b.Mw ?? 0) } : {}) }; }); }
  return bent(s, fy, st);
}
function bent(s: Shape, fy: number, st: Station[]): Station[] {
  if ((s.kind !== 'I' && s.kind !== 'U') || !st.some((p) => (Math.abs(p.Mx) * s.tf) / s.It > (SMALL * fy) / Math.sqrt(3))) return st;
  return warping(s, st).map((w, i) => { const p = st[i]!, more = Math.abs(w.phi * p.My); return { ...p, Mw: Math.abs(w.M), Mz: p.Mz + (p.Mz < 0 ? -more : more) }; });
}
/** EN 1993-6 נספח A: התוספת של הפיתול לבדיקת הקריסה. My/Mcr קרוב ל-1: אין יציבות */
export function torsionTerm(Mw: number, MwRd: number, Mz: number, MzRd: number, My: number, Mcr: number): number {
  if (!Mw) return 0; const b = Mw / MwRd, r = My / Mcr; return r >= 1 ? Infinity : ((0.7 - 0.2 * Math.min(1, b)) * Math.max(0, 1 - Mz / MzRd) * b) / (1 - r);
}
