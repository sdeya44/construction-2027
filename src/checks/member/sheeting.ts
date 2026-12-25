import type { Sheet } from '../../basis';

/*
 * קשיחות החיפוי מפח טרפזי, כשלא נמסרו ערכים מהיצרן. EN 1993-1-3:2006. יחידות: N, mm.
 * S: (10.1b). CD: (10.14), (10.16), (10.17) וטבלה 10.3. הנוסחאות נקראו מהתקן.
 */
const E = 210000;
/** קשיחות גזירה ששייכת לפטה אחת. broof: אורך הגג בכיוון הגלים. s: מרווח הפטות. בורג בכל גל שני: 0.2S */
export const shearS = (q: Sheet, broof: number, s: number) => ((1000 * Math.sqrt((q.t - q.zinc) ** 3) * (50 + 10 * Math.cbrt(broof)) * s) / q.h) * (q.every === 1 ? 1 : 0.2);
/** טבלה 10.3, שורות העילוי: פח שמוברג בתחתית הגל, דיסקית 16. Nm/m. בראש הגל אין ערך בטבלה */
const C100 = { 1: 2600, 2: 1700 } as const;
/** (10.17) בעילוי, Nm/m לרדיאן. ba: רוחב אגף הפטה. null: הטבלה אינה מכסה את ההברגה הזו */
export function connection(q: Sheet, ba: number): number | null {
  if (q.at !== 'trough' || ba > 200) return null;
  const kba = ba < 125 ? (ba / 100) ** 2 : 1.25 * (ba / 100), t = Math.min(q.t, 1), kt = (t / 0.75) ** (t < 0.75 ? 1.5 : 1.1), kbR = q.pitch <= 185 ? 1 : 185 / q.pitch;
  return C100[q.every] * kba * kt * kbR;
}
/** (10.16), Nm/m: k=2, הערך הקטן באיור 10.7. האינרציה מהדפנות בלבד, בלי האגפים: חסם תחתון */
export const flexural = (q: Sheet, s: number) => (2 * E * ((2 * q.h ** 3 * (q.t - q.zinc)) / 12 / q.pitch)) / s;
export function rotational(q: Sheet, ba: number, s: number): number | null { const a = connection(q, ba); return a === null ? null : 1 / (1 / a + 1 / flexural(q, s)); }
