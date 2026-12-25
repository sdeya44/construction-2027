import * as C from './ec3';
import type { Stiffness } from './stiffness';

/*
 * פלטת בסיס עם מומנט, EN 1993-1-8 6.2.8 (חלוקת הכוחות) ו-6.3 (קשיחות, טבלאות 6.11 ו-6.12). יחידות: N, mm.
 * נבדק מול הדוגמה הפתורה 9.2 ב-Design of Steel-to-Concrete Joints, Design Manual II (INFASO): 110.2 kNm, 21981 kNm/rad.
 */
const E = 210000;
export interface Split { /** מתיחה בשורת העוגנים המתוחה */ T: number; /** לחיצה מתחת לאגף הלחוץ */ C: number; /** שתי השורות מתוחות, או שני האגפים לחוצים */ both: '' | 't' | 'c' }
/** N: לחיצה חיובית. zT: מהציר לעוגנים. zC: מהציר לאגף */
export function split(N: number, M: number, zT: number, zC: number): Split {
  const m = Math.abs(M); if (N > 0 && m <= N * zC) return { T: 0, C: N / 2 + m / (2 * zC), both: 'c' };
  if (N < 0 && zT > 0 && m <= -N * zT) return { T: -N / 2 + m / (2 * zT), C: 0, both: 't' };
  const T = Math.max(0, (m - N * zC) / (zT + zC)); return { T, C: T + N, both: '' };
}
export interface BaseGeo { h: number; b: number; tf: number; /** פלטה */ t: number; L: number; W: number; fy: number; fjd: number; fck: number; /** עוגנים בשורה אחת */ n: number; d: number; As?: number; zT: number; /** אורך אפקטיבי ומרחק הברגים מהריתוך */ leff: number; m: number; /** אורך ההתארכות של העוגן */ Lb: number }
/** בליטה אפקטיבית, 6.2.5(4) */
export const cantilever = (t: number, fy: number, f: number) => t * Math.sqrt(fy / (3 * f * C.GAMMA.M0));
/** שטח T-stub מתחת לאגף אחד, 6.2.5 */
export function flangeArea(g: Pick<BaseGeo, 'h' | 'b' | 'tf' | 't' | 'L' | 'W' | 'fy' | 'fjd'>): { beff: number; leff: number } {
  const c = cantilever(g.t, g.fy, g.fjd); return { beff: g.tf + Math.min(c, (g.h - 2 * g.tf) / 2) + Math.min(c, Math.max(0, (g.L - g.h) / 2)), leff: g.b + 2 * Math.min(c, Math.max(0, (g.W - g.b) / 2)) };
}
/** EN 1992-1-1 טבלה 3.1, MPa */
export const Ecm = (fck: number) => 22000 * ((fck + 8) / 10) ** 0.3;
/** טבלה 6.12. e: אקסצנטריות M/N ללחיצה, Infinity למומנט בלי כוח צירי */
export function assemble(kT: number, kC: number, zT: number, zC: number, e: number): number {
  const z = zT + zC, ek = (kC * zC - kT * zT) / (kC + kT), S = (E * z * z) / (1 / kT + 1 / kC); return Number.isFinite(e) ? (S * e) / (e + ek) : S;
}
/** רכיבים: עוגנים k16 ופלטה k15 בלי כוח חיטוט, בטון k13. הקשיחות הגדולה מבין מומנט נקי ולחיצה בשני האגפים: חסם עליון, כדי שהמומנט בבסיס לא יוערך בחסר */
export function baseStiffness(g: BaseGeo): Stiffness {
  const A = flangeArea(g), zC = (g.h - g.tf) / 2, k13 = (Ecm(g.fck) * Math.sqrt(A.beff * A.leff)) / (1.275 * E), k15 = (0.425 * g.leff * g.t ** 3) / g.m ** 3, k16 = (2 * (g.As ?? C.AS[g.d]!) * (g.n / 2)) / g.Lb, kT = 1 / (1 / k15 + 1 / k16);
  const S = Math.max(assemble(kT, k13, g.zT, zC, Infinity), (E * (2 * zC) ** 2) / (2 / k13));
  return { S, z: g.zT + zC, parts: [{ name: 'עוגנים במתיחה, k16', k: k16 }, { name: 'פלטת הבסיס בכיפוף, k15', k: k15 }, { name: 'בטון בלחיצה, k13', k: k13 }] };
}
