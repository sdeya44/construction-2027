import type { Design } from '../basis';
import { cross, dot, len, scale, sub, type Vec3 } from '../core/vec';
import type { SurfaceSetting } from '../model/types';
import type { Surface } from '../structures';
import type { Axis } from './model';
import { areaOf2, clip, type P2 } from '../structures/cover';

/*
 * איך הרוח רואה את המבנה: סגור, סגור עם פתחים, או גג פתוח. נקבע מהחיפוי ומהפתחים שבמודל.
 * EN 1991-1-4 7.2.9(2): פתחים של יותר מ-30% בשני צדדים לפחות, ואז חלים 7.3 ו-7.4 ולא מקדמי מבנה סגור.
 * קיר בלי חיפוי ופתח חופשי פתוחים תמיד. שער, דלת וחלון פתוחים או סגורים לפי החלטת המתכנן, 7.2.9(3).
 */
const OPEN = 0.3;
/** פתח בקיר. from, to: קצותיו לאורך הקיר, במערכת המבנה. area: מ"מ רבוע. door: יכול גם להיות סגור */
export interface WallOpening { side: string; area: number; door: boolean; from: Axis; to: Axis }
export interface Openings { /** חדירות הרקע, חלק משטח הפאה */ leak: number; /** שטחי הפאות, כולל הגג */ faces: Record<string, number>; list: WallOpening[] }
/** קיר מחופה מתחת לגג פתוח */
export interface FreeWall { side: string; from: Axis; to: Axis; h: number }
export type Enclosure = { kind: 'closed'; open?: Openings; note?: string } | { kind: 'open'; walls: FreeWall[] } | { kind: 'none'; why: string };

export const sideOf = (s: Surface) => s.id.split('/').pop()!.replace(/^\w+\./, '');
const areaOf = (q: Vec3[]) => len(q.slice(1, -1).reduce((a, p, i) => { const c = cross(sub(p, q[0]!), sub(q[i + 2]!, q[0]!)); return { x: a.x + c.x, y: a.y + c.y, z: a.z + c.z }; }, { x: 0, y: 0, z: 0 })) / 2;

export function enclosure(all: Surface[], set: (id: string) => SurfaceSetting, D: Design['open'], loc: (q: Vec3) => Axis): Enclosure {
  const on = (s: Surface) => (set(s.id).on ?? true) && !s.off, walls = all.filter((s) => s.kind === 'wall'), faces: Record<string, number> = {}, list: WallOpening[] = [];
  if (all.some((s) => s.kind === 'roof' && !on(s))) return { kind: 'none', why: 'הגג אינו מחופה כולו' };
  for (const s of all) { const k = s.kind === 'roof' ? 'roof' : sideOf(s); faces[k] = (faces[k] ?? 0) + areaOf(s.q); }
  for (const s of walls) {
    const [a, b] = [s.q[0]!, s.q[1]!], ex = scale(sub(b, a), 1 / len(sub(b, a))), at = (x: number) => loc({ x: a.x + ex.x * x, y: a.y + ex.y * x, z: a.z }), side = sideOf(s);
    if (!on(s)) { list.push({ side, area: faces[side]!, door: false, from: loc(a), to: loc(b) }); continue; }
    // מיקום הפתח נמדד מהקצה השמאלי של המצולע, כמו במעטפת
    const x0 = Math.min(...s.q.map((q) => dot(sub(q, a), ex)));
    // חלקים בלי חיפוי: פתח חופשי
    if (s.bare) { const X = s.q.map((q): P2 => [dot(sub(q, a), ex), q.z - a.z]), us = X.map((q) => q[0]), u0 = Math.min(...us), u1 = Math.max(...us); for (const r of s.bare) { const x0 = Math.max(u0, r.x0), x1 = Math.min(u1, r.x1), q = clip(clip(clip(clip(X, 0, x0, false), 0, x1, true), 1, r.z0, false), 1, r.z1, true), A = q.length > 2 ? areaOf2(q) : 0; if (A > 1e4) list.push({ side, area: A, door: false, from: at(x0), to: at(x1) }); } }
    for (const o of [...(set(s.id).openings ?? []), ...(s.openings ?? [])]) list.push({ side, area: o.w * o.h, door: o.kind !== 'opening', from: at(x0 + o.x), to: at(x0 + o.x + o.w) });
  }
  const wide = (l: WallOpening[]) => walls.filter((s) => l.filter((o) => o.side === sideOf(s)).reduce((a, o) => a + o.area, 0) > OPEN * faces[sideOf(s)]!).length, fixed = list.filter((o) => !o.door), doors = list.length > fixed.length;
  if (wide(fixed) > 1 && walls.some((s) => on(s) && s.bare)) return { kind: 'none', why: 'פתוח ביותר מ-30% בשני צדדים, וחלק מהקירות סגורים רק בחלקם. הרוח במצב הזה עדיין אינה נתמכת' };
  if (!walls.length || wide(fixed) > 1) return { kind: 'open', walls: walls.filter(on).map((s) => ({ side: sideOf(s), from: loc(s.q[0]!), to: loc(s.q[1]!), h: Math.max(...s.q.map((q) => loc(q)[2])) })) };
  if (doors && D.doors === 'undecided') return { kind: 'none', why: 'יש שערים, דלתות או חלונות. קובעים אם הם נחשבים סגורים בסערה: הגדרות הנדסיות, רוח ושלג' };
  if (doors && D.doors === 'open' && wide(list) > 1) return { kind: 'none', why: 'שערים פתוחים בשני צדדים, מעל 30% מכל צד. נדרש חישוב של שני מצבים, סגור ופתוח, והוא עדיין אינו נתמך' };
  const l = D.doors === 'open' ? list : fixed;
  return { kind: 'closed', ...(l.length ? { open: { leak: D.leak, faces, list: l } } : {}), ...(doors && D.doors === 'closed' ? { note: 'שערים, דלתות וחלונות נחשבים סגורים בסערה, לפי החלטת המתכנן. המצב הפתוח הוא מצב תאונתי (EN 1991-1-4 7.2.9(3)) ולא חושב' } : {}) };
}
