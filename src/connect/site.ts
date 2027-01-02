import { add, cross, dot, len, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import { localFrame, type LocalFrame } from '../geometry/frame';
import { webCenterU } from '../profiles/library';
import { sec as secOf, type Sec } from '../profiles/sec';
import type { Family, Member } from '../model/types';

export type EndKey = 'a' | 'b';

/** צומת שזוהה: מי מתחבר למי, איפה ובאיזה כיוון. לא תלוי במבנה שיצר את האלמנטים. */
export interface Site {
  id: string;
  family: Family;
  /** האלמנט שמתחבר */
  sec: Member;
  end: EndKey;
  /** האלמנט הנושא */
  main?: Member;
  /** קצה הנושא, כשהחיבור הוא קצה לקצה */
  mainEnd?: EndKey;
  /** יחידה שנייה של פטה מפוצלת מעל אותו סמך */
  sec2?: Member;
  /** אלכסון שמגיע לפינה: האלמנט השני של הפינה, ניצב לנושא. פלטה פינתית מרותכת לשניהם */
  mate?: Member;
  /** נקודת הצומת על ציר הנושא */
  p: Vec3;
  /** מרחק הנקודה מתחילת הנושא */
  t: number;
  /** כיוון מהצומת אל תוך האלמנט המתחבר */
  dir: Vec3;
}

export interface Face { N: Vec3; off: number; kind: 'flange' | 'web' | 'side' | 'round'; /** מהציר עד קצה האגף באותו כיוון */ tip: number }

/** פאת הנושא שאליה מגיע האלמנט */
export function faceOf(m: Member, dir: Vec3): Face {
  const s = secOf(m.profile), f = localFrame(m);
  if (s.round) { const n = norm(sub(dir, scale(f.ex, dot(dir, f.ex)))); return { N: n, off: s.h / 2, kind: 'round', tip: s.h / 2 }; }
  const dv = dot(dir, f.v), du = dot(dir, f.u);
  if (Math.abs(dv) >= Math.abs(du)) return { N: scale(f.v, Math.sign(dv) || 1), off: s.h / 2, kind: 'flange', tip: s.h / 2 };
  const sg = Math.sign(du) || 1, N = scale(f.u, sg);
  // מיתר כפול: מכל צד מגיעים לגוף של הפרופיל שבאותו צד, בין האגפים שלו
  if (m.twin) return { N, off: m.twin.gap / 2 + s.tw, kind: 'web', tip: m.twin.gap / 2 + s.b };
  if (s.isI) return { N, off: s.tw / 2, kind: 'web', tip: s.b / 2 };
  if (s.open) { const wc = webCenterU(m.profile); return sg > 0 ? { N, off: wc + s.tw / 2, kind: 'web', tip: s.b / 2 } : { N, off: s.b / 2, kind: 'web', tip: s.b / 2 }; }
  return { N, off: s.b / 2, kind: 'side', tip: s.b / 2 };
}

/** חצי המידה של חתך בכיוון נתון (תיבה חוסמת) */
export function halfExtent(m: Member, d: Vec3): number {
  const s = secOf(m.profile), f = localFrame(m);
  return s.round ? s.h / 2 : (Math.abs(dot(d, f.v)) * s.h + Math.abs(dot(d, f.u)) * (m.twin ? m.twin.gap + 2 * s.b : s.b)) / 2;
}

export interface Axes { X: Vec3; Y: Vec3; Z: Vec3 }
/** מערכת צירים של מחבר על פאה: X החוצה מהפאה, Y לאורך הגובה של האלמנט המתחבר, Z לרוחב */
export function faceAxes(N: Vec3, height: Vec3, alt: Vec3): Axes {
  let y = sub(height, scale(N, dot(height, N)));
  if (len(y) < 0.1) y = sub(alt, scale(N, dot(alt, N)));
  let Y = norm(y);
  if (Y.z < -0.01) Y = scale(Y, -1);
  return { X: N, Y, Z: cross(N, Y) };
}

export interface MemberView { m: Member; s: Sec; f: LocalFrame }
export const view = (m: Member): MemberView => ({ m, s: secOf(m.profile), f: localFrame(m) });

export const endPoint = (m: Member, e: EndKey): Vec3 => (e === 'a' ? m.start : m.end);
export const deg = (a: number, b: number) => (Math.atan2(a, b) * 180) / Math.PI;
export const angleBetween = (a: Vec3, b: Vec3): number => (Math.acos(Math.min(1, Math.abs(dot(a, b)))) * 180) / Math.PI;
export const along = (o: Vec3, ...parts: [Vec3, number][]): Vec3 => parts.reduce((p, [d, k]) => add(p, scale(d, k)), o);
export const UP = v3(0, 0, 1);
