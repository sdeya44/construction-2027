import { add, cross, dot, len, linePlaneT, norm, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from '../geometry/frame';
import type { ConnParams, Member } from '../model/types';
import { sec as secOf } from '../profiles/sec';
import { JointBuilder } from './builder';
import { withCut } from './comps';
import { P, type ConnType } from './conntype';
import { faceJoint } from './conntype';
import type { Site } from './site';

/*
 * קווי המידה על המודל. אין רשימה ידנית לכל סוג מחבר: מחפשים בגאומטריה מרחק ששווה לערך הפרמטר,
 * משנים את הפרמטר, בונים שוב, ומקבלים את הקו רק אם אותו מרחק השתנה בדיוק באותה מידה.
 * לכן קו שמוצג הוא תמיד המידה שהפרמטר קובע, וגם סוג מחבר חדש מקבל קווי מידה.
 */
export interface Dim { key: string; a: Vec3; b: Vec3; /** כיוון להזזת קו המידה אל מחוץ לחלק */ out: Vec3; group: DimGroup }
export type DimGroup = 'cut' | 'bolts' | 'plate';
export const GROUP_NAME: Record<DimGroup, string> = { cut: 'חיתוך', bolts: 'ברגים', plate: 'פלטות' };
interface Cand { id: string; a: Vec3; b: Vec3; out: Vec3; group: DimGroup; /** סדר עדיפות: קטן עדיף */ rank: number }

const build = (t: ConnType, s: Site, p: ConnParams): JointBuilder | null => { const b = new JointBuilder(s, 'S275', '8.8'); try { t.build(b, new P(p)); return b; } catch { return null; } };
const dist = (c: Cand) => len(sub(c.b, c.a));

/** כל המרחקים בעלי המשמעות בפרט: בין קדחים, מקדח לשפה, מידות פלטה, עובי, וקצה האלמנט מהנושא */
function candidates(b: JointBuilder): Cand[] {
  const out: Cand[] = [], s = b.site;
  for (const pl of b.plates) {
    const at = (x: number, y: number) => b.at(pl, x, y), xs = pl.contour.map((q) => q[0]), ys = pl.contour.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), H = pl.holes, id = (k: string) => `${pl.key}|${k}`;
    const side = (x: number, y: number): Vec3 => norm(add(scale(pl.x, x), scale(pl.y, y)));
    // קדח לשכנו, בכל כיוון שבו הם על קו אחד עם צירי הפלטה, וגם באלכסון
    H.forEach((h, i) => H.forEach((g, k) => { if (k <= i) return; const dx = g.x - h.x, dy = g.y - h.y, flat = Math.abs(dx) < 0.5 || Math.abs(dy) < 0.5; out.push({ id: id(`h${i}-${k}`), a: at(h.x, h.y), b: at(g.x, g.y), out: Math.abs(dy) >= Math.abs(dx) ? side(h.x + g.x >= x0 + x1 ? 1 : -1, 0) : side(0, h.y + g.y >= y0 + y1 ? 1 : -1), group: 'bolts', rank: (flat ? 1 : 3) + (k - i) * 0.01 }); }));
    // קדח לשפות: הניצב מהקדח אל הצלע
    H.forEach((h, i) => pl.contour.forEach((q, k) => {
      const r = pl.contour[(k + 1) % pl.contour.length]!, ax = r[0] - q[0], ay = r[1] - q[1], L = Math.hypot(ax, ay); if (L < 15) return; const t = ((h.x - q[0]) * ax + (h.y - q[1]) * ay) / (L * L); if (t < 0 || t > 1) return;
      const f = [q[0] + ax * t, q[1] + ay * t] as const, d = Math.hypot(f[0] - h.x, f[1] - h.y); if (d < 5) return; out.push({ id: id(`e${i}-${k}`), a: at(h.x, h.y), b: at(f[0], f[1]), out: side(ax * (t > 0.5 ? 1 : -1), ay * (t > 0.5 ? 1 : -1)), group: 'bolts', rank: 2 + i * 0.01 });
    }));
    out.push({ id: id('w'), a: at(x0, y1), b: at(x1, y1), out: side(0, 1), group: 'plate', rank: 1 }, { id: id('h'), a: at(x1, y0), b: at(x1, y1), out: side(1, 0), group: 'plate', rank: 1 });
    pl.contour.forEach((q, k) => { const r = pl.contour[(k + 1) % pl.contour.length]!; out.push({ id: id(`s${k}`), a: at(...q), b: at(...r), out: side(r[1] - q[1], q[0] - r[0]), group: 'plate', rank: 2 }); });
    { const q = pl.contour.reduce((m, r) => (r[0] + r[1] > m[0] + m[1] ? r : m)), c = at(q[0], q[1]); out.push({ id: id('t'), a: add(c, scale(pl.n, -pl.t / 2)), b: add(c, scale(pl.n, pl.t / 2)), out: side(1, 1), group: 'plate', rank: 1 }); }
  }
  // עוגנים וברגים שאינם בפלטה: מרחק בין צירים
  const loose = b.bolts.filter((x) => !b.plates.some((p) => x.holesIn.includes(p.id)));
  loose.forEach((x, i) => loose.forEach((y, k) => { if (k <= i) return; const d = sub(y.p, x.p), q = sub(d, scale(x.axis, dot(d, x.axis))); if (len(q) > 5) out.push({ id: `b${i}-${k}`, a: x.p, b: add(x.p, q), out: scale(x.axis, -1), group: 'bolts', rank: 2 + (k - i) * 0.01 }); }));
  // בורג מקצה הקורה, לאורכה
  const cut = b.cuts.filter((q) => q.memberId === s.sec.id && q.end === s.end).pop(), f = localFrame(s.sec), end = cut ? add(s.sec.start, scale(f.ex, linePlaneT(s.sec.start, f.ex, cut.plane) ?? 0)) : null;
  if (end) { b.bolts.forEach((x, i) => { const r = dot(sub(x.p, end), s.dir), q = sub(x.p, scale(s.dir, r)); if (r > 5) out.push({ id: `c${i}`, a: q, b: x.p, out: f.v, group: 'bolts', rank: 2.5 + i * 0.01 }); }); }
  // קצה האלמנט מפאת הנושא: לאורך הציר, ומהפינה הקרובה בניצב לפאה
  if (end && s.main && !['cross', 'seat', 'apex', 'splice'].includes(s.family)) {
    const j = faceJoint(s), m = withCut(b, s.sec), S = secOf(s.sec.profile), n = cut!.plane.normal; out.push({ id: 'gap', a: j.O, b: end, out: f.v, group: 'cut', rank: 1 });
    const cs = (S.round ? Array.from({ length: 24 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 12) * S.h / 2, Math.sin((i * Math.PI) / 12) * S.h / 2]) : [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]): [number, number] => [(x! * S.h) / 2, (y! * S.b) / 2])).map(([v, u]) => { const q = add(add(m.start, scale(f.v, v)), scale(f.u, u)); return add(q, scale(f.ex, linePlaneT(q, f.ex, { point: end, normal: n }) ?? 0)); });
    const low = cs.reduce((a, q) => (dot(sub(q, j.O), j.face.N) < dot(sub(a, j.O), j.face.N) ? q : a)); out.push({ id: 'corner', a: sub(low, scale(j.face.N, dot(sub(low, j.O), j.face.N))), b: low, out: j.ax.Y, group: 'cut', rank: 2 });
    // הפינה הקרובה של כל פלטה שנושאת את האלמנט
    for (const pl of b.plates) { const q = pl.contour.map((c) => b.at(pl, c[0], c[1])).reduce((a, x) => (dot(sub(x, j.O), j.face.N) < dot(sub(a, j.O), j.face.N) ? x : a)), h = dot(sub(q, j.O), j.face.N); if (h > 5) out.push({ id: `p${pl.key}`, a: sub(q, scale(j.face.N, h)), b: q, out: j.ax.Y, group: 'cut', rank: 3 }); }
  }
  // אורך ברך: מפאת הנושא עד הקצה הרחוק של כל פלטה, לאורך הקורה
  if (s.main && s.family === 'beamColumn') { const j = faceJoint(s); for (const pl of b.plates) { const r = Math.max(...pl.contour.map((c) => dot(sub(b.at(pl, c[0], c[1]), j.O), s.dir))); if (r > 5) out.push({ id: `far${pl.key}`, a: j.O, b: add(j.O, scale(s.dir, r)), out: f.v, group: 'plate', rank: 4 }); } }
  // רווח בין שני קצוות שנפגשים
  if (end && s.main && (s.family === 'apex' || s.family === 'splice')) { const g = localFrame(s.main), q = b.cuts.filter((c) => c.memberId === s.main!.id).pop(); if (q) out.push({ id: 'pair', a: add(s.main.start, scale(g.ex, linePlaneT(s.main.start, g.ex, q.plane) ?? 0)), b: end, out: f.v, group: 'cut', rank: 1 }); }
  // עוגן: עומק בבטון וקוטר הראש. זוויתן: מהבורג לקצהו
  for (const x of b.bolts) { const top = b.parts.find((m) => m.id === `${x.id}.H` && m.kind === 'anchor'), rod = b.parts.find((m) => m.id === `${x.id}.S` && m.kind === 'anchor'); if (!rod) continue; const a = add(x.p, scale(x.axis, x.grip)), low = top?.start ?? rod.end; out.push({ id: `em${x.id}`, a, b: low, out: localFrame(s.sec).u, group: 'bolts', rank: 1 }); if (top) { const u = localFrame(top).u, r = secOf(top.profile).h / 2; out.push({ id: `dh${x.id}`, a: add(top.end, scale(u, -r)), b: add(top.end, scale(u, r)), out: x.axis, group: 'bolts', rank: 1 }); } }
  for (const m of b.parts) if (m.kind === 'cleat') { const d = norm(sub(m.end, m.start)); for (const x of b.bolts) if (x.holesIn.includes(m.id)) for (const [k, e] of [['a', m.start], ['b', m.end]] as const) { const r = dot(sub(e, x.p), d); out.push({ id: `cl${m.partKey}${x.id}${k}`, a: x.p, b: add(x.p, scale(d, r)), out: scale(x.axis, -1), group: 'bolts', rank: 2 }); } }
  // אורך לשון בתוך צינור
  b.slots.forEach((q, i) => out.push({ id: `sl${i}`, a: q.p, b: add(q.p, scale(q.axis, q.L)), out: norm(cross(q.axis, q.nrm)), group: 'cut', rank: 1 }));
  return out;
}

/** קו מידה לכל פרמטר במ"מ שנמצא לו מרחק בגאומטריה. פרמטר בלי קו עדיין נערך ברשימה */
export function dimsOf(t: ConnType, s: Site, p: ConnParams): Dim[] {
  const b0 = build(t, s, p); if (!b0) return []; const find = (b: JointBuilder, q: ConnParams): Cand[] => [...candidates(b), ...(t.lines?.(s, new P(q)) ?? []).map((l) => ({ ...l, id: `=${l.key}`, rank: 0 }))], base = find(b0, p), out: Dim[] = [], used = new Set<string>();
  for (const d of t.params) {
    if (d.kind !== 'mm') continue; const v = Number(p[d.key]); if (!Number.isFinite(v) || v < 3) continue;
    const hits = base.filter((c) => Math.abs(dist(c) - v) < 0.6 && !used.has(c.id) && (c.id[0] !== '=' || c.id === `=${d.key}`)); if (!hits.length) continue;
    // שני שינויים, כדי שמידה שנחתכת בגבול כלשהו לא תיפסל ולא תתקבל במקרה
    const ok = (k: number): Set<string> | null => { const n = { ...p, [d.key]: v + k }, b = build(t, s, n); return b ? new Set(find(b, n).filter((c) => Math.abs(dist(c) - v - k) < 0.6).map((c) => c.id)) : null; };
    const up = ok(4), dn = ok(-2), good = hits.filter((c) => (up || dn) && (!up || up.has(c.id)) && (!dn || dn.has(c.id))).sort((a, c) => a.rank - c.rank)[0]; if (!good) continue;
    used.add(good.id); out.push({ key: d.key, a: good.a, b: good.b, out: good.out, group: good.group });
  }
  return out;
}
export type { Member };

/** הנתונים שמהם אפשר לגזור מידה, על המודל: חתך האלמנט, חתך הנושא והקדח הראשון */
export function givenDims(s: Site, b: JointBuilder | null): (Omit<Dim, 'group'>)[] {
  const out: Omit<Dim, 'group'>[] = [], of = (m: Member, at: Vec3, k: string) => { const f = localFrame(m), S = secOf(m.profile), c = add(m.start, scale(f.ex, Math.max(0, Math.min(f.length, dot(sub(at, m.start), f.ex))))); out.push({ key: `$${k}h`, a: add(c, scale(f.v, -S.h / 2)), b: add(c, scale(f.v, S.h / 2)), out: f.u }); if (!S.round) out.push({ key: `$${k}b`, a: add(c, scale(f.u, -S.b / 2)), b: add(c, scale(f.u, S.b / 2)), out: f.v }); };
  of(s.sec, add(s.p, scale(s.dir, 480)), ''); if (s.main) of(s.main, add(s.p, scale(localFrame(s.main).ex, -420)), 'm');
  const x = b?.bolts[0]; if (x) out.push({ key: '$d0', a: x.p, b: x.p, out: scale(x.axis, -1) }); return out;
}
