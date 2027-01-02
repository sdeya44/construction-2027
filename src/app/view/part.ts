import type { JointState, Model } from '../../connect/engine';
import { add, dot, norm, scale, sub, type Vec3 } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import { memberSolid } from '../../geometry/solid';
import { pictureDir } from './angle';
import type { Member, Role } from '../../model/types';

/*
 * החלק שבחלונית: האלמנט עצמו עם הפלטות, הברגים ותחילת האלמנטים שמתחברים אליו, מאותם גופים של המודל.
 * אלמנט ארוך מקוצר בין החיבורים, כמו בשרטוט עם קו שבירה. אזורי החיבור נשארים בקנה מידה.
 */
export type Span = [number, number];
/** מיקום לאורך האלמנט בציור: האזורים נשמרים במלואם, והרווחים ביניהם מתקצרים יחד עד שהאורך מגיע ל-target */
export function shorten(L: number, zones: Span[], target: number): { map: (s: number) => number; cut: boolean; breaks: number[] } {
  const z: Span[] = []; for (const [a, b] of zones.map(([a, b]): Span => [Math.max(0, a), Math.min(L, b)]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0])) { const l = z[z.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else z.push([a, b]); }
  const keep = z.reduce((a, [p, q]) => a + q - p, 0), gap = L - keep, k = gap > 0 ? Math.min(1, Math.max(0.06, (target - keep) / gap)) : 1, pts: Span[] = [[0, 0]], breaks: number[] = [];
  let s = 0, t = 0; const go = (to: number, r: number) => { if (to <= s) return; t += (to - s) * r; s = to; pts.push([s, t]); };
  for (const [a, b] of z) { if (k < 1 && a > s) breaks.push((s + a) / 2); go(a, k); go(b, 1); } if (k < 1 && L > s) breaks.push((s + L) / 2); go(L, k);
  return { cut: k < 1, breaks, map: (x) => { if (x <= 0) return x; if (x >= L) return t + x - L; const i = Math.max(1, pts.findIndex((p) => p[0] >= x)), [a, c] = pts[i - 1]!, [b, d] = pts[i]!; return c + ((x - a) * (d - c)) / (b - a || 1); } };
}

export interface Body { id: string; kind: 'self' | 'near' | 'part' | 'bolt'; role: Role | undefined; joint: string | undefined; tris: Float32Array; edges: Float32Array }
export interface PartScene { bodies: Body[]; /** קצות האלמנט בציור */ ends: [Vec3, Vec3]; joints: { id: string; at: Vec3; end: 'a' | 'b' | null }[]; dir: Vec3; cut: boolean }

const pts = (l: number[], f: (p: Vec3) => Vec3) => { const o = new Float32Array(l.length); for (let i = 0; i < l.length; i += 3) { const q = f({ x: l[i]!, y: l[i + 1]!, z: l[i + 2]! }); o[i] = q.x; o[i + 1] = q.y; o[i + 2] = q.z; } return o; };
/** חיתוך אלמנט שכן לאורך צירו: הקודקודים שמחוץ לטווח נצמדים לקצה הטווח */
const stub = (m: Member, c: Vec3, r: number) => { const ex = norm(sub(m.end, m.start)), s0 = dot(sub(c, m.start), ex); return (p: Vec3) => { const s = dot(sub(p, m.start), ex), d = Math.min(s0 + r, Math.max(s0 - r, s)) - s; return d ? add(p, scale(ex, d)) : p; }; };
const depth = (m: Member) => { const f = localFrame(m), v = memberSolid(m).startRing.map((p) => sub(p, m.start)), w = (k: 'u' | 'v') => { const a = v.map((p) => dot(p, f[k])); return Math.max(...a) - Math.min(...a); }; return v.length ? Math.max(w('u'), w('v')) : 200; };

const END = 0.12;
const along = (own: Member, p: Vec3) => { const d = sub(own.end, own.start), l = dot(d, d); return l ? dot(sub(p, own.start), d) / l : 0; };
function pickJoints(own: Member, all: JointState[], middle: number): JointState[] {
  const L = Math.sqrt(dot(sub(own.end, own.start), sub(own.end, own.start))), t = all.map((j) => along(own, j.site.p)), edge = Math.min(END, 450 / L), ends = all.filter((_, i) => t[i]! < edge || t[i]! > 1 - edge), at: number[] = [], mid: JointState[] = [];
  all.forEach((j, i) => { if (ends.includes(j)) return; if (at.some((q) => Math.abs(q - t[i]!) * L < 200)) mid.push(j); else if (at.length < middle) { at.push(t[i]!); mid.push(j); } });
  return [...ends, ...mid];
}
/** אלמנט עם מה שמחובר אליו. self ריק: צומת בודד, בלי קיצור. כשיש הרבה חיבורים מוצגים אלה שבקצוות ועוד כמה מהאמצע, לפי הסדר שהתקבל */
export function partScene(m: Model, self: string | null, all: JointState[], middle = 2): PartScene | null {
  const own = self ? m.byId.get(self) : undefined; if (self ? !own : !all.length) return null;
  const js = own ? pickJoints(own, all, middle) : all;
  const a = own?.start ?? js[0]!.site.p, ex = own ? norm(sub(own.end, own.start)) : js[0]!.site.dir, L = own ? dot(sub(own.end, own.start), ex) : 0, h = depth(own ?? js[0]!.site.main ?? js[0]!.site.sec), at = (p: Vec3) => dot(sub(p, a), ex), ids = new Set(js.map((j) => j.id));
  const raw: { m: Member; kind: Body['kind']; joint?: string; cut?: (p: Vec3) => Vec3 }[] = own ? [{ m: own, kind: 'self' }] : [], seen = new Set([self]), zones: Span[] = [[0, 0.8 * h], [L - 0.8 * h, L]];
  for (const b of m.members) if (b.connId && ids.has(b.connId)) raw.push({ m: b, kind: b.kind === 'bolt' || b.kind === 'anchor' ? 'bolt' : 'part', joint: b.connId });
  // כמה משאירים מהשכנים: סביב אלמנט לפי גובהו, ובצומת בודד לפי גודל הפרט עצמו
  let big = 0; if (!own) for (const q of raw) if (q.kind === 'part' || q.kind === 'bolt') { const l = memberSolid(q.m).tris; for (let i = 0; i < l.length; i += 3) big = Math.max(big, Math.sqrt((l[i]! - js[0]!.site.p.x) ** 2 + (l[i + 1]! - js[0]!.site.p.y) ** 2 + (l[i + 2]! - js[0]!.site.p.z) ** 2)); }
  const R = own ? 0.5 * h + 220 : Math.max(180, Math.min(1400, 1.15 * big));
  for (const j of js) for (const q of [j.site.main, j.site.sec, j.site.sec2, j.site.mate]) if (q && !seen.has(q.id)) { seen.add(q.id); const live = m.byId.get(q.id) ?? q; raw.push({ m: live, kind: !own && q === j.site.sec ? 'self' : 'near', cut: stub(live, j.site.p, R) }); }
  const made = raw.map((r) => { const s = memberSolid(r.m), f = r.cut ?? ((p: Vec3) => p); return { ...r, tris: pts(s.tris, f), edges: pts(s.edges, f) }; });
  // האזור שנשאר בקנה מידה סביב כל חיבור: החלקים שלו, עד פעם וחצי גובה החתך
  if (own) for (const j of js) { const c = at(j.site.p); let lo = c - 120, hi = c + 120; for (const q of made) if (q.joint === j.id) for (let i = 0; i < q.tris.length; i += 3) { const s = at({ x: q.tris[i]!, y: q.tris[i + 1]!, z: q.tris[i + 2]! }); if (s < lo) lo = s; if (s > hi) hi = s; } zones.push([Math.max(lo - 30, c - 1.5 * h), Math.min(hi + 30, c + 1.5 * h)]); }
  const sh = own ? shorten(L, zones, Math.max(1300, 4.2 * h)) : null, warp = (p: Vec3) => { if (!sh?.cut) return p; const s = at(p); return add(p, scale(ex, sh.map(s) - s)); };
  const bodies = made.map((q): Body => ({ id: q.m.id, kind: q.kind, role: q.m.role, joint: q.joint, tris: sh?.cut ? pts([...q.tris], warp) : q.tris, edges: sh?.cut ? pts([...q.edges], warp) : q.edges }));
  // מבט מהצד שבו השכנים לא מסתירים את האלמנט, עם הגוף פונה אל הצופה
  const f = localFrame(own ?? js[0]!.site.sec), side = (k: Vec3) => { let t = 0; for (const q of js) { const o = q.site.main?.id === self ? q.site.sec : q.site.main; if (o) { const c = scale(add(o.start, o.end), 0.5); t += Math.sign(dot(sub(c, q.site.p), k)); } } return t > 0 ? -1 : 1; }, flat = Math.abs(ex.z) < 0.7, up: Vec3 = { x: 0, y: 0, z: 1 };
  const u = scale(f.u, side(f.u)), v = scale(f.v, side(f.v)), dir = !own ? pictureDir(js[0]!) : norm(flat ? add(add(scale(Math.abs(u.z) > 0.7 ? v : u, 1), scale(up, 0.6)), scale(ex, 0.8)) : add(add(scale(u, 1), scale(v, 0.62)), scale(up, 0.42)));
  return { bodies, ends: [a, warp(own?.end ?? a)], joints: js.map((j) => { const s = at(j.site.p); return { id: j.id, at: warp(j.site.p), end: !own ? null : s < END * L ? 'a' : s > (1 - END) * L ? 'b' : null }; }), dir, cut: !!sh?.cut };
}
