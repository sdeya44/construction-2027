import type { Member } from '../../model/types';
import { designProps } from '../../profiles/design';
import { signedArea } from '../../profiles/section';
import { sec } from '../../profiles/sec';
import type { Gamma } from './ec3-member';
import { epsilon, Ncr, reduction } from './lib';

/*
 * מוט התמיכה לאגף הפנימי: הזוויתן עצמו, והכוח שהאגף הנתמך מפעיל עליו. N, mm.
 *
 * הכוח: 2.5% מכוח הלחיצה באגף, EN 1993-1-1 6.3.5.2(3)B, במישור האגף וניצב לגוף, בלי שילוב עם עומסים אחרים.
 * הסעיף נכתב לפרק פלסטי. כאן הוא מוחל גם על תמיכה אלסטית, כי 5.3.3 נותן כוח למערכת קשירה שלמה ולא לתמיכה בודדת.
 */
export const SHARE = 0.025;
/** זוויתן לחוץ עם בורג יחיד בכל קצה: אורך מלא ואקסצנטריות, EN 1993-1-1 BB.1.2(2). null: חתך מחלקה 4. tp: עובי האוזן */
export function angleStrut(profile: string, fy: number, g: Gamma, L: number, N: number, tp: number): { util: number; X: number; lam: number; s: number } | null {
  const S = sec(profile), P = S.p.props, D = designProps(profile), e = epsilon(fy), o = S.p.outline.outer;
  // 5.2, טבלה 5.2 גיליון 3
  if (Math.max(S.h, S.b) / S.tw > 15 * e || (S.h + S.b) / (2 * S.tw) > 11.5 * e) return null;
  const I1 = (P.Iy + P.Iz) / 2, Iv = I1 - Math.hypot((P.Iy - P.Iz) / 2, D.Iyz), lam = Math.sqrt((P.area * fy) / Ncr(Iv, L)), X = reduction(lam, 0.34), A2 = 6 * signedArea(o), c = (k: 'u' | 'v') => o.reduce((q, a, i) => { const b = o[(i + 1) % o.length]!; return q + (a[k] + b[k]) * (a.u * b.v - b.u * a.v); }, 0) / A2, cu = c('u'), cv = c('v');
  // הכוח פועל באמצע עובי האוזן, מאחורי הגב, ובאמצע הרגל. הבורג בציר התיבה של החתך
  const My = N * Math.abs(cv), Mz = N * (cu + S.b / 2 + tp / 2), d = P.Iy * P.Iz - D.Iyz ** 2;
  const s = Math.max(...o.flatMap((q) => [1, -1].map((k) => { const y = q.v - cv, z = q.u - cu, a = k * My, b = Mz; return Math.abs(((a * P.Iz - b * D.Iyz) * y + (b * P.Iy - a * D.Iyz) * z) / d); })));
  const n = N / ((X * P.area * fy) / g.M1), k = 1 + 0.6 * Math.min(lam, 1) * n; return { util: n + (k * s) / (fy / g.M1), X, lam, s };
}
/** הכוח לאורך המוט, מכוח התמיכה שניצב לגוף הנושא. cos: בין המוט לפטה */
export const braceForce = (Nf: number, cos: number) => (SHARE * Nf) / Math.max(0.1, cos);
export const flyCos = (ex: Member['start'], purlin: Member['start']) => Math.abs(ex.x * purlin.x + ex.y * purlin.y + ex.z * purlin.z);
