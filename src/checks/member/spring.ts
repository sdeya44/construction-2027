import { E } from './lib';

/*
 * קשיחות של תמיכה לאגף, במקום הנחה שהיא קשיחה לגמרי. סטטיקה וקריסה אלסטית בלבד, בלי מקדם תקני.
 */
/**
 * מוט תמיכה מהאגף אל פטה: כוח F באגף מאוזן בזוג כוחות בפטה, V=F·H/c, במרחק c מהתושבת. הפטה מתכופפת בין התושבת לקצה השני שלה, כפרק בשני הקצוות.
 * δ = V·c²·(L−c)²/(3·E·I·L), והתזוזה באגף היא δ·H/c. בטור עם ההתקצרות של המוט. N/mm.
 */
export function flyStiffness(q: { /** קשיחות הכיפוף של הפטה */ I: number; /** מהתושבת לסמך הבא */ L: number; c: number; H: number; A: number; Ls: number }): number {
  const { I, L, c, H, A, Ls } = q; if (!(c > 1 && c < L && H > 1)) return 0;
  const p = (3 * E * I * L) / (H * H * (L - c) ** 2), s = ((E * A) / Ls) * (c / Ls) ** 2; return 1 / (1 / p + 1 / s);
}
/** פתרון מערכת סימטרית חיובית בחילוץ, במקום */
function solve(K: number[][], b: number[]): number[] {
  const n = b.length, A = K.map((r, i) => [...r, b[i]!]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const f = A[j]![i]! / A[i]![i]!; if (f) for (let k = i; k <= n; k++) A[j]![k]! -= f * A[i]![k]!; }
  const x = Array<number>(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = A[i]![n]!; for (let k = i + 1; k < n; k++) s -= A[i]![k]! * x[k]!; x[i] = s / A[i]![i]!; } return x;
}
/** כוח הקריסה של אגף לחוץ אחיד באורך L, פרקי בקצותיו, על קפיצים. k=Infinity: תמיכה קשיחה */
export function flangeLoad(EI: number, L: number, springs: { s: number; k: number }[]): number {
  const cuts = [0, ...springs.map((x) => x.s).sort((a, b) => a - b), L], xs: number[] = [0]; for (let i = 1; i < cuts.length; i++) for (let j = 1; j <= 4; j++) xs.push(cuts[i - 1]! + ((cuts[i]! - cuts[i - 1]!) * j) / 4);
  const n = xs.length, K = Array.from({ length: 2 * n }, () => Array<number>(2 * n).fill(0)), G = K.map((r) => [...r]);
  for (let e = 0; e < n - 1; e++) {
    const l = xs[e + 1]! - xs[e]!, a = EI / l ** 3, b = 1 / (30 * l), d = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    const k = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]], g = [[36, 3 * l, -36, 3 * l], [3 * l, 4 * l * l, -3 * l, -l * l], [-36, -3 * l, 36, -3 * l], [3 * l, -l * l, -3 * l, 4 * l * l]];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { K[d[i]!]![d[j]!]! += a * k[i]![j]!; G[d[i]!]![d[j]!]! += b * g[i]![j]!; }
  }
  const hold = new Set([0, 2 * (n - 1)]); for (const q of springs) { const i = 2 * xs.findIndex((x) => Math.abs(x - q.s) < 1e-6); if (q.k === Infinity) hold.add(i); else K[i]![i]! += q.k; }
  const free = K.map((_, i) => i).filter((i) => !hold.has(i)), k = free.map((i) => free.map((j) => K[i]![j]!)), g = free.map((i) => free.map((j) => G[i]![j]!));
  let v = free.map((_, i) => 1 + 0.37 * ((i * 7919) % 13)), lam = 0;
  for (let it = 0; it < 400; it++) { const w = solve(k, g.map((r) => r.reduce((a, x, j) => a + x * v[j]!, 0))), m = w.reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0), old = lam; lam = m; v = w.map((x) => x / m); if (Math.abs(lam - old) < 1e-9 * Math.abs(lam)) break; }
  return 1 / Math.abs(lam);
}
/** בכמה להאריך את המרחק בין התמיכות כדי לקבל את עומס הקריסה האמיתי. 1: התמיכות קשיחות מספיק */
export function softness(EI: number, L: number, springs: { s: number; k: number }[]): number {
  if (!springs.length) return 1; return Math.max(1, Math.sqrt(flangeLoad(EI, L, springs.map((x) => ({ ...x, k: Infinity }))) / flangeLoad(EI, L, springs)));
}
