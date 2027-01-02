import { add, dot, sub, type Vec3 } from '../core/vec';
import { sec } from '../profiles/sec';
import { floorKey, bracingOf } from '../structures/bracing';
import { skeletonOf } from '../structures/frames';
import { fullPlan, solve, type Load } from '../structures/plan';
import type { Member, StructObj } from '../model/types';

/*
 * עומס רצפה: לכל שדה, בניצב לקורות שנושאות אותו, וכל קורה מקבלת חצי מרווח מכל צד.
 * עם קורות משנה הן נושאות לפי הכיוון שלהן, וגם הקורות הראשיות המקבילות להן. בלי קורות משנה הרצפה נשענת על שני הצדדים הקרובים יותר זה לזה.
 */
export interface FloorStrip { member: string; /** הקטע לאורך הקורה, מתחילתה */ t0: number; t1: number; width: number; level: number; cell: string }
export interface FloorLoads { strips: FloorStrip[]; loads: { z: number; load: Load }[]; lost: string[] }
export function floorStrips(o: StructObj, mem: Member[]): FloorLoads | null {
  const s = skeletonOf(o); if (!s?.joist) return null; const r = s.bracing ? bracingOf(s.bracing) : null; if (r?.error) return null; const cfg = r?.cfg, S = s.solved ?? solve(s, cfg?.plan ?? fullPlan(s), cfg?.over ?? {}), a = (o.rot * Math.PI) / 180, X = { x: Math.cos(a), y: Math.sin(a), z: 0 }, Y = { x: -Math.sin(a), y: Math.cos(a), z: 0 }, loc = (p: Vec3) => { const d = sub(p, o.origin); return { x: dot(d, X), y: dot(d, Y), z: d.z }; };
  const beams = mem.filter((m) => m.role === 'beam' && m.objId === o.id).map((m) => { const p = loc(m.start), q = loc(m.end), ex = Math.abs(q.x - p.x), ey = Math.abs(q.y - p.y); return { m, p, q, dir: ey < 1 && ex > 1 ? 'X' as const : ex < 1 && ey > 1 ? 'Y' as const : null, top: Math.max(p.z, q.z) + sec(m.profile).h / 2 }; }).filter((b) => b.dir && Math.abs(b.p.z - b.q.z) < 1), strips: FloorStrip[] = [], lost: string[] = [], drop = Math.max(0, ...['joistDrop'].map((k) => Number(o.params[k]) || 0));
  s.zs.forEach((z, k) => s.xs.slice(1).forEach((x1, i) => s.ys.slice(1).forEach((y1, j) => {
    const cell = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!), c = S.plan.cells[cell], x0 = s.xs[i]!, y0 = s.ys[j]!; if (!S.plan.deck[cell] || !S.held(k, i, j)) return;
    const joists = c && !c.none && S.held(k, i, j, c.dir ?? 'Y'), d = joists ? c.dir ?? 'Y' : S.held(k, i, j, 'X') && (!S.held(k, i, j, 'Y') || y1 - y0 <= x1 - x0) ? 'Y' : 'X';
    // d: הכיוון שבו נמשכות הקורות שהרצפה נשענת עליהן. בלי קורות משנה אלה הקורות שבשני צדי המפתח הקצר
    const carry = joists ? d : d === 'Y' ? 'X' : 'Y', [lo, hi, a0, a1] = carry === 'Y' ? [x0, x1, y0, y1] : [y0, y1, x0, x1], at = (p: { x: number; y: number }) => (carry === 'Y' ? p.x : p.y), along = (p: { x: number; y: number }) => (carry === 'Y' ? p.y : p.x);
    const on = beams.filter((b) => b.dir === carry && at(b.p) > lo - 5 && at(b.p) < hi + 5 && b.top > z - drop - 6 && b.top < z + 6 && Math.min(along(b.p), along(b.q)) < a1 - 5 && Math.max(along(b.p), along(b.q)) > a0 + 5), lines = [...new Set(on.map((b) => Math.round(at(b.p))))].sort((p, q) => p - q);
    if (!lines.length) { lost.push(cell); return; }
    for (const b of on) { const n = lines.findIndex((l) => Math.abs(l - at(b.p)) < 2), l = lines[n]!, width = (n ? (l - lines[n - 1]!) / 2 : l - lo) + (n < lines.length - 1 ? (lines[n + 1]! - l) / 2 : hi - l), f = Math.sign(along(b.q) - along(b.p)), t = (v: number) => (v - along(b.p)) * f, [t0, t1] = [t(a0), t(a1)].sort((p, q) => p - q) as [number, number]; strips.push({ member: b.m.id, t0, t1, width, level: k, cell }); }
  })));
  return { strips, lost, loads: s.zs.map((z, k) => ({ z, load: S.plan.loads[s.zk[k]!] ?? {} })) };
}
export const pointAt = (m: Member, t: number): Vec3 => { const d = sub(m.end, m.start), L = Math.hypot(d.x, d.y, d.z); return add(m.start, { x: (d.x * t) / L, y: (d.y * t) / L, z: (d.z * t) / L }); };
