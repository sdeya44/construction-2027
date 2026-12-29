import {machinedInside,machinedSpans} from './kernel';
import { add, cross, dot, linePlaneT, scale, sub, type Vec3 } from '../core/vec';
import type { Member } from '../model/types';
import { getProfile } from '../profiles/library';
import type { P2 } from '../profiles/section';
import { localFrame } from './frame';

/*
 * חומר לאורך קו: אילו דפנות של חלק נמצאות על ציר בורג, ובאיזה עומק.
 * פלטה נבדקת לפי המתאר שלה, ופרופיל לפי החתך המלא. לכן אותו קוד מתאים ל-I, U, C, Z, זוויתן וצינור.
 */
export interface Span { id: string; t0: number; t1: number }
type Pt = [number, number];

export const insidePoly = (c: readonly Pt[], x: number, y: number): boolean => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[i]!, b = c[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const ring = (r: P2[]): Pt[] => r.map((q) => [q.u, q.v]);

/** תחום הציר של אלמנט בנקודה, אחרי חיתוכי הקצה */
export function axialRange(m: Member, u = 0, v = 0): [number, number] {
  const f = localFrame(m), at = (p: Vec3) => add(p, add(scale(f.u, u), scale(f.v, v)));
  return [m.startCut ? linePlaneT(at(m.start), f.ex, m.startCut) ?? 0 : 0, m.endCut ? linePlaneT(at(m.start), f.ex, m.endCut) ?? f.length : f.length];
}

/** דפנות החלק לאורך הקו p + t·a. קו שאינו ניצב לציר הפרופיל אינו נתמך ומחזיר ריק. */
export function spans(m: Member, p: Vec3, a: Vec3): Span[] {
  if(m.machining?.length)return machinedSpans(m,p,a);
  const f = localFrame(m), r = sub(p, m.start);
  if (m.contour) {
    const t = getProfile(m.profile).dims.t!, k = dot(a, f.v); if (Math.abs(k) < 0.98) return [];
    const c = -dot(r, f.v) / k, q = add(r, scale(a, c));
    if (!insidePoly(m.contour.map((x): Pt => [x.s, x.u]), dot(q, f.ex), dot(q, f.u))) return [];
    return [{ id: m.id, t0: c - t / 2 / Math.abs(k), t1: c + t / 2 / Math.abs(k) }];
  }
  if (Math.abs(dot(a, f.ex)) > 0.03) return [];
  const o: Pt = [dot(r, f.u), dot(r, f.v)], d: Pt = [dot(a, f.u), dot(a, f.v)], s = dot(r, f.ex), [s0, s1] = axialRange(m, o[0], o[1]);
  if (s < s0 || s > s1) return [];
  const ol = getProfile(m.profile).outline, ts: number[] = [];
  for (const c of [ol.outer, ...ol.holes].map(ring)) c.forEach((q, i) => {
    const w = c[(i + 1) % c.length]!, ex = w[0] - q[0], ey = w[1] - q[1], den = d[0] * ey - d[1] * ex; if (Math.abs(den) < 1e-9) return;
    const k = ((q[0] - o[0]) * d[1] - (q[1] - o[1]) * d[0]) / den; if (k < 0 || k >= 1) return;
    ts.push(((q[0] - o[0]) * ey - (q[1] - o[1]) * ex) / den);
  });
  ts.sort((x, y) => x - y);
  const out: Span[] = []; for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1]! - ts[i]! > 0.3) out.push({ id: m.id, t0: ts[i]!, t1: ts[i + 1]! });
  return out;
}

/** האם הנקודה בתוך החומר של החלק */
export function inside(m: Member, p: Vec3): boolean {
  if(m.machining?.length)return machinedInside(m,p);
  const f = localFrame(m), r = sub(p, m.start), s = dot(r, f.ex), u = dot(r, f.u), v = dot(r, f.v);
  if (m.contour) return Math.abs(v) <= getProfile(m.profile).dims.t! / 2 && insidePoly(m.contour.map((x): Pt => [x.s, x.u]), s, u);
  const [s0, s1] = axialRange(m, u, v), ol = getProfile(m.profile).outline;
  return s >= s0 && s <= s1 && insidePoly(ring(ol.outer), u, v) && !ol.holes.some((h) => insidePoly(ring(h), u, v));
}

/** דופן אחת כלוח ישר: מערכת מקומית, מתאר ועובי. בסיס לבדיקת מרחקים ולחץ דופן בכל חלק. */
export interface Wall { id: string; o: Vec3; x: Vec3; y: Vec3; t: number; contour: Pt[] }
export function wallAt(m: Member, p: Vec3, a: Vec3, sp: Span): Wall {
  const f = localFrame(m), mid = add(p, scale(a, (sp.t0 + sp.t1) / 2)), t = sp.t1 - sp.t0;
  if (m.contour) return { id: m.id, o: m.start, x: f.ex, y: f.u, t, contour: m.contour.map((q): Pt => [q.s, q.u]) };
  // רוחב הדופן: מתקדמים לאורכה מציר הבורג עד סוף החומר
  const y = cross(a, f.ex), n = Math.hypot(y.x, y.y, y.z), w = scale(y, 1 / n), r = sub(mid, m.start), go = (sg: 1 | -1) => { let k = 0; const at = (q: number) => inside(m, add(mid, scale(w, sg * q))); while (k < 1500 && at(k + 4)) k += 4; let lo = k, hi = k + 4; for (let i = 0; i < 6; i++) { const c = (lo + hi) / 2; if (at(c)) lo = c; else hi = c; } return lo; };
  const [s0, s1] = axialRange(m, dot(r, f.u), dot(r, f.v)), s = dot(r, f.ex);
  return { id: m.id, o: sub(mid, scale(f.ex, s)), x: f.ex, y: w, t, contour: [[s0, -go(-1)], [s1, -go(-1)], [s1, go(1)], [s0, go(1)]] };
}
