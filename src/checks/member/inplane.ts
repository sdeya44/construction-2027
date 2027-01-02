/*
 * אורך הקריסה של קורת גג דו-שיפועית במישור המסגרת, בין שני עמודים.
 *
 * SCI P397 7.4.4 והדוגמה שבנספח D, וגם Steel Buildings in Europe חלק 4, נספח D, 7.10: מהעמוד לרכס. P397 מגביל זאת למסגרת רגילה, שבה הברכיים קשיחות.
 * הרכס אינו תמיכה. קצוות קשיחים הם אלה שמקצרים את האורך לחצי, ולכן הוא נבדק כאן ולא מונח:
 * כל הקורה, מעמוד לעמוד, היא מוט ישר על קפיצים סיבוביים בשני קצותיו. הקפיץ: המחבר והעמוד בטור. נלקח הארוך מבין שני האורכים.
 * הסטייה לצד של המסגרת אינה כאן: היא באנליזה, מסדר שני ועם סטיית העמודים. לכן ראש העמוד נחשב מוחזק לצד.
 */
/** מקדם האורך של מוט לחוץ שקצותיו אינם זזים לצד. r = k·L/EI בכל קצה. 0: פרק, ואז 1. אינסוף: ריתום, ואז 0.5 */
export function heldFactor(r1: number, r2: number): number {
  const big = (r: number) => Math.min(Math.max(r, 0), 1e6), a = big(r1), b = big(r2);
  // משוואת היציבות של מוט בין קפיצים, כפולה בגורם שמסיר את הקטבים
  const f = (p: number) => { const s = Math.sin(p), c = Math.cos(p), d = 2 - 2 * c - p * s, S = p * (s - p * c), C = p * (p - s); /* (S/d+a)(S/d+b) − (C/d)² = 0. S²−C² מתחלק ב-d */ return (S * S - C * C) / d + (a + b) * S + a * b * d; };
  let lo = Math.PI, hi = 2 * Math.PI - 1e-7; if (a + b < 1e-9) return 1; if (f(lo + 1e-9) * f(hi) > 0) return 1; const up = f(lo + 1e-9) > 0;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0 === up) lo = m; else hi = m; } return Math.PI / lo;
}
/** קצה הקורה: קשיחות המחבר והעמוד, Nmm/rad, והלחיצה בעמוד חלקי עומס אוילר שלו */
export interface KneeEnd { sj: number; c: number; n: number }
/** העמוד: קצה רחוק פרקי, 3EI/h, ומתחלק בין הקורות שמחוברות אליו */
export const kneeEnd = (sj: number, EIc: number, h: number, share: number, Nc = 0): KneeEnd => ({ sj, c: (3 * EIc) / h / Math.max(1, share), n: (Math.max(0, Nc) * h * h) / (Math.PI ** 2 * EIc) });
/**
 * legs: האורך מכל עמוד אל הרכס. N: הלחיצה בקורה.
 * הלחיצה בעמוד גדלה יחד עם זו שבקורה ומרככת אותו, בקירוב בגורם 1 − N/Ncr. לכן מחפשים את מכפיל העומס שבו הקורה קורסת.
 */
export function ridgeLength(legs: readonly [number, number], EI: number, ends: readonly [KneeEnd, KneeEnd], N = 0): { L: number; K: number } {
  const T = legs[0] + legs[1], K = (x: number) => { const [a, b] = ends.map((e) => { const c = e.c * Math.max(0, 1 - x * e.n); return ((Number.isFinite(e.sj) ? (e.sj * c) / (e.sj + c || 1) : c) * T) / EI; }) as [number, number]; return heldFactor(a, b); }, cap = (k: number) => (Math.PI ** 2 * EI) / (k * T) ** 2;
  let k = K(0); if (N > 0) { let lo = 0, hi = cap(0.5) / N; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (m * N < cap(K(m))) lo = m; else hi = m; } k = Math.min(1, Math.sqrt(cap(1) / (lo * N))); }
  return { L: Math.min(T, Math.max(legs[0], legs[1], k * T)), K: k };
}
