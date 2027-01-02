import { cross, dot, len, scale, type Vec3 } from '../core/vec';
import { itemOf } from '../basis/catalog';
import type { Member } from '../model/types';
import { localFrame } from './frame';
import { overlaps } from './kernel';
import { memberSolid } from './solid';

/** ברירת המחדל לחדירה שנחשבת סבולת של המודל ואינה מדווחת, מ"מ */
export const CLASH_TOL = itemOf('clash')!.value as number;
export interface Clash { a: string; b: string; /** רוחב החומר המשותף בכיוון הצר שלו, מ"מ */ depth: number; /** מ"מ מעוקב */ volume: number }

/** תיבה בצירי האלמנט: מרכז, צירים וחצאי מידות */
interface Box { c: Vec3; x: Vec3[]; h: number[] }
const boxes = new WeakMap<Member, Box>();
function box(m: Member): Box {
  let b = boxes.get(m); if (b) return b;
  const f = localFrame(m), x = [f.ex, f.u, f.v], t = memberSolid(m, []).tris, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const a = x[k]!, d = t[i]! * a.x + t[i + 1]! * a.y + t[i + 2]! * a.z; if (d < lo[k]!) lo[k] = d; if (d > hi[k]!) hi[k] = d; }
  const mid = x.map((_, k) => (lo[k]! + hi[k]!) / 2); b = { c: { x: 0, y: 0, z: 0 }, x, h: x.map((_, k) => (hi[k]! - lo[k]!) / 2) };
  for (const k of [0, 1, 2]) { const q = scale(x[k]!, mid[k]!); b.c = { x: b.c.x + q.x, y: b.c.y + q.y, z: b.c.z + q.z }; }
  boxes.set(m, b); return b;
}
/** יש כיוון שבו התיבות נפרדות או חופפות פחות מהסבולת, ולכן גם הגופים. חוסך את החיתוך עצמו ברוב הזוגות. */
function apart(a: Member, b: Member, tol: number): boolean {
  const A = box(a), B = box(b), d = { x: B.c.x - A.c.x, y: B.c.y - A.c.y, z: B.c.z - A.c.z }, r = (Q: Box, n: Vec3) => Q.h.reduce((s, h, i) => s + h * Math.abs(dot(Q.x[i]!, n)), 0), far = (n: Vec3) => r(A, n) + r(B, n) - Math.abs(dot(d, n)) <= tol;
  if (A.x.some(far) || B.x.some(far)) return true;
  for (const p of A.x) for (const q of B.x) { const n = cross(p, q), l = len(n); if (l > 1e-3 && far(scale(n, 1 / l))) return true; }
  return false;
}

/**
 * חומר משותף לשני אלמנטים, לפי חיתוך הגופים עצמם. מגע וחדירה עד הסבולת אינם התנגשות.
 * fit: צינור שיושב על צינור עגול. הקצה שלו מקורב במישורים קצרים ולכן נוגס מעט בדופן. עובי הדופן קובע מתי זו כבר חדירה.
 */
export function clash(a: Member, b: Member, fit?: { wall: number }, tol = CLASH_TOL): Clash | null {
  if (apart(a, b, tol)) return null;
  let depth = 0, volume = 0;
  for (const o of overlaps(a, b)) {
    // קליפה דקה ומכופפת רחבה בכל כיוון, ולכן נבדק גם העובי שלה
    if (o.width <= tol || o.thick <= (fit ? 0.4 * fit.wall : tol / 2)) continue;
    depth = Math.max(depth, o.width); volume += o.volume;
  }
  return depth ? { a: a.id, b: b.id, depth, volume } : null;
}

/** תיבה חוסמת של מוצק (לסינון מהיר). */
export function aabb(m: Member): { min: Vec3; max: Vec3 } {
  const s = memberSolid(m, []);
  const pts = [...s.startRing, ...s.endRing];
  return {
    min: { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)), z: Math.min(...pts.map((p) => p.z)) },
    max: { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)), z: Math.max(...pts.map((p) => p.z)) },
  };
}
