import { GAMMA } from './ec3';

/*
 * עוגנים יצוקים עם ראש, כשל בבטון לפי EN 1992-4:2018 סעיף 7.2. יחידות: N, mm, MPa.
 * הנוסחאות והמקדמים נקראו בסקיל steel-connector-expert V4.1.3 והוצלבו מול תיעוד EN של IDEA StatiCa ומול דוגמאות שפורסמו (tests/anchor.test.ts).
 * פלדת העוגן נשארת לפי EN 1993-1-8, כמקובל לעוגן יצוק עם פלטת ראש.
 */
export type XY = [number, number];
/** היסוד סביב מרכז הקבוצה. null: המידה לא נמסרה, והבטון נחשב רחב */
export interface Block { x0: number | null; x1: number | null; y0: number | null; y1: number | null; h: number | null }
export const WIDE: Block = { x0: null, x1: null, y0: null, y1: null, h: null };
export interface Cast { d: number; /** קוטר פלטת הראש */ dh: number; hef: number; fck: number; /** בטון סדוק */ cracked: boolean }

/** שטח איחוד של מלבנים, חיתוך לפסים */
function union(l: [number, number, number, number][]): number {
  const xs = [...new Set(l.flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b); let A = 0;
  xs.slice(1).forEach((b, i) => { const a = xs[i]!; let end = -Infinity, w = 0; for (const r of l.filter((q) => q[0] <= a + 1e-9 && q[2] >= b - 1e-9).sort((p, q) => p[1] - q[1])) { w += Math.max(0, r[3] - Math.max(r[1], end)); end = Math.max(end, r[3]); } A += w * (b - a); }); return A;
}
const clip = (v: number, lo: number | null, hi: number | null) => Math.max(lo ?? -Infinity, Math.min(hi ?? Infinity, v));
const uniq = (l: number[]) => [...new Set(l.map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b), step = (l: number[]) => { const u = uniq(l); return Math.max(0, ...u.slice(1).map((v, i) => v - u[i]!)); };
/** מרחקי העוגנים הקיצוניים מכל אחת משפות היסוד */
export const edges = (p: XY[], b: Block): number[] => { const X = p.map((q) => q[0]), Y = p.map((q) => q[1]); return [b.x0 === null ? Infinity : Math.min(...X) - b.x0, b.x1 === null ? Infinity : b.x1 - Math.max(...X), b.y0 === null ? Infinity : Math.min(...Y) - b.y0, b.y1 === null ? Infinity : b.y1 - Math.max(...Y)]; };

/** עומק אפקטיבי ביסוד צר, 7.2.1.4(8): שלוש שפות או יותר קרובות מ-1.5hef */
export function narrow(hef: number, near: number[], smax: number): number { const l = near.filter((c) => c < 1.5 * hef); return l.length < 3 ? hef : Math.min(hef, Math.max(Math.max(...l) / 1.5, Math.min(smax, 3 * hef) / 3)); }
/** עקירת חרוט, ערך אופייני, 7.2.1.4. הכוח אחיד בין העוגנים */
export function cone(a: Cast, p: XY[], b: Block): { N: number; hef: number; area: number; psi: number } {
  const near = edges(p, b), h = narrow(a.hef, near, Math.max(step(p.map((q) => q[0])), step(p.map((q) => q[1])))), c = 1.5 * h, area = union(p.map(([x, y]) => [clip(x - c, b.x0, b.x1), clip(y - c, b.y0, b.y1), clip(x + c, b.x0, b.x1), clip(y + c, b.y0, b.y1)] as [number, number, number, number])) / (9 * h * h);
  // ψre: בטון עם זיון צפוף ליד פני השטח, רק מתחת לעומק 100
  const psi = Math.min(1, 0.7 + (0.3 * Math.min(...near)) / c) * (a.hef < 100 ? Math.min(1, 0.5 + a.hef / 200) : 1); return { N: (a.cracked ? 8.9 : 12.7) * Math.sqrt(a.fck) * h ** 1.5 * area * psi, hef: h, area, psi };
}
export const headArea = (d: number, dh: number) => (Math.PI / 4) * (dh * dh - d * d);
/** שליפה של עוגן אחד, 7.2.1.5 */
export const pullout = (a: Cast) => (a.cracked ? 7.5 : 10.5) * headArea(a.d, a.dh) * a.fck;
/** עובי פלטת הראש שבו כל הקוטר אפקטיבי: dh ≤ 6th + d */
export const headT = (d: number, dh: number) => Math.max(8, Math.ceil((dh - d) / 6));

/** רוחב משותף של כמה עוגנים בשורה, עם מרחק השפעה r לכל צד, חתוך בשפות. מיקומים לאורך השפה */
const strip = (l: number[], r: number, lo: number | null, hi: number | null) => union(l.map((v) => [clip(v - r, lo, hi), 0, clip(v + r, lo, hi), 1] as [number, number, number, number]));
interface Row { /** מרחק השורה מהשפה */ c1: number; /** מקום העוגנים לאורך השפה */ at: number[]; lo: number | null; hi: number | null; c2: number; c2max: number }
/** השורה הקרובה לכל אחת מהשפות שנמסרו */
function rows(p: XY[], b: Block): Row[] {
  const out: Row[] = [], put = (e: number | null, k: 0 | 1, sg: 1 | -1, lo: number | null, hi: number | null) => { if (e === null) return; const v = p.map((q) => q[k]), x = sg > 0 ? Math.max(...v) : Math.min(...v), at = uniq(p.filter((q) => Math.abs(q[k] - x) < 1).map((q) => q[1 - k]!)), s = [lo === null ? Infinity : at[0]! - lo, hi === null ? Infinity : hi - at[at.length - 1]!]; out.push({ c1: sg * (e - x), at, lo, hi, c2: Math.min(...s), c2max: Math.max(...s) }); };
  put(b.x0, 0, -1, b.y0, b.y1); put(b.x1, 0, 1, b.y0, b.y1); put(b.y0, 1, -1, b.x0, b.x1); put(b.y1, 1, 1, b.x0, b.x1); return out;
}
/** התפרצות צד מול הראש, 7.2.1.8: רק כשהשפה קרובה מ-0.5hef. n: כמה עוגנים נושאים את N */
export function blowout(a: Cast, p: XY[], b: Block): { N: number; n: number; c1: number } | null {
  const l = rows(p, b).filter((r) => r.c1 <= 0.5 * a.hef).map((r) => {
    const n = r.at.length, s2 = n > 1 ? (r.at[n - 1]! - r.at[0]!) / (n - 1) : 0, depth = 2 * r.c1 + Math.min(2 * r.c1, a.hef, b.h === null ? Infinity : Math.max(0, b.h - a.hef)), A = strip(r.at, 2 * r.c1, r.lo, r.hi) * Math.min(4 * r.c1, depth), g = s2 <= 4 * r.c1 ? Math.max(1, Math.sqrt(n) + ((1 - Math.sqrt(n)) * s2) / (4 * r.c1)) : 1;
    return { N: (a.cracked ? 8.7 : 12.2) * r.c1 * Math.sqrt(headArea(a.d, a.dh)) * Math.sqrt(a.fck) * (A / (16 * r.c1 * r.c1)) * Math.min(1, 0.7 + (0.3 * r.c2) / (2 * r.c1)) * g, n, c1: r.c1 };
  });
  return l.length ? l.reduce((m, x) => (x.N / x.n < m.N / m.n ? x : m)) : null;
}
/** התפרצות לאחור בגזירה, 7.2.2.4. k8=2 לעומק 60 ומעלה: ערך מקובל לעוגן עם ראש, ולא ממסמך ההסמכה שלו */
export const pryout = (a: Cast, Nc: number) => (a.hef < 60 ? 1 : 2) * Nc;
/** יסוד צר ודק בגזירה, 7.2.2.5: c1' */
export const c1Eff = (c1: number, c2max: number, h: number, smax: number) => (c2max < 1.5 * c1 && h < 1.5 * c1 ? Math.min(c1, Math.max(c2max / 1.5, h / 1.5, smax / 3)) : c1);
/** שבירת שפת הבטון בגזירה ניצבת לשפה, ערך אופייני, 7.2.2.5. כל הגזירה על השורה הקרובה, כי הקדחים בפלטה גדולים. null: אין שפה שנמסרה */
export function edgeShear(a: Cast, p: XY[], b: Block): { V: number; c1: number } | null {
  const l = rows(p, b).map((r) => {
    const h = b.h ?? Infinity, c = c1Eff(r.c1, r.c2max, h, step(r.at)), lf = Math.min(a.hef, a.d <= 24 ? 12 * a.d : Math.max(8 * a.d, 300)), al = 0.1 * Math.sqrt(lf / c), be = 0.1 * (a.d / c) ** 0.2;
    const V = (a.cracked ? 1.7 : 2.4) * a.d ** al * lf ** be * Math.sqrt(a.fck) * c ** 1.5 * ((strip(r.at, 1.5 * c, r.lo, r.hi) * Math.min(1.5 * c, h)) / (4.5 * c * c)) * Math.min(1, 0.7 + (0.3 * r.c2) / (1.5 * c)) * Math.max(1, Math.sqrt((1.5 * c) / h)); return { V, c1: r.c1 };
  });
  return l.length ? l.reduce((m, x) => (x.V < m.V ? x : m)) : null;
}
/** שילוב מתיחה וגזירה בבטון, 7.2.3.1: עומד מי שמקיים אחד משני התנאים */
export const together = (n: number, v: number) => (n > 1 || v > 1 ? Math.max(n, v, n ** 1.5 + v ** 1.5) : Math.min(n ** 1.5 + v ** 1.5, (n + v) / 1.2));

export interface AnchorRow { name: string; Ed: number; Rd: number; ref: string; unit: 'kN' | ''; note?: string }
/** כל מצבי הכשל בבטון למצב עומס אחד. T: מתיחה על כל הקבוצה, V: גזירה */
export function concreteRows(a: Cast, p: XY[], b: Block, T: number, V: number, /** העוגנים המתוחים, והאקסצנטריות של המתיחה ביניהם */ pull: { p: XY[]; e: number } = { p, e: 0 }): AnchorRow[] {
  const g = GAMMA.c, out: AnchorRow[] = [], n = pull.p.length, C = cone(a, pull.p, b), psiE = 1 / (1 + (2 * pull.e) / (3 * C.hef)), top = (T / n) * (pull.e ? 2 : 1), all = pull.p === p ? C : cone(a, p, b), ns: number[] = [0], vs: number[] = [0], add = (l: number[], name: string, Ed: number, Rk: number, ref: string, note?: string) => { l.push(Ed / (Rk / g)); out.push({ name, Ed, Rd: Rk / g, ref, unit: 'kN', ...(note ? { note } : {}) }); };
  if (T > 0) {
    add(ns, 'בטון: עקירת חרוט', T, C.N * psiE, 'EN 1992-4 7.2.1.4', `hef=${a.hef.toFixed(0)}${C.hef < a.hef - 0.5 ? `, ביסוד צר ${C.hef.toFixed(0)}` : ''} מ"מ, Ac/Ac0=${C.area.toFixed(2)}, ψ=${(C.psi * psiE).toFixed(2)}${pull.p !== p ? `, ${n} עוגנים מתוחים` : ''}`);
    add(ns, 'בטון: שליפת העוגן', top, pullout(a), 'EN 1992-4 7.2.1.5', `ראש בקוטר ${a.dh} מ"מ`);
    const q = blowout(a, pull.p, b); if (q) add(ns, 'בטון: התפרצות צד', top * q.n, q.N, 'EN 1992-4 7.2.1.8', `מרחק מהשפה ${q.c1.toFixed(0)} מ"מ`);
  }
  if (V > 0) {
    add(vs, 'בטון: התפרצות לאחור', V, pryout(a, all.N), 'EN 1992-4 7.2.2.4'); const e = edgeShear(a, p, b); if (e) add(vs, 'בטון: שבירת השפה', V, e.V, 'EN 1992-4 7.2.2.5', `מרחק מהשפה ${e.c1.toFixed(0)} מ"מ. כל הגזירה על השורה הקרובה, לכיוון השפה החלשה`);
  }
  if (T > 0 && V > 0) out.push({ name: 'בטון: מתיחה עם גזירה', Ed: together(Math.max(...ns), Math.max(...vs)), Rd: 1, ref: 'EN 1992-4 7.2.3.1', unit: '' });
  return out;
}
