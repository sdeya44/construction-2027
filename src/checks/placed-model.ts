import { add, cross, dot, len, linePlaneT, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import type { JointBuilder, PlateRef } from '../connect/builder';
import { withCut } from '../connect/comps';
import type { Site } from '../connect/site';
import { localFrame } from '../geometry/frame';
import { inside, spans, wallAt, type Span, type Wall } from '../geometry/walls';
import type { Member, WeldInfo } from '../model/types';
import { sec as secOf } from '../profiles/sec';

/*
 * מודל מכני של פרט שהוצב: פלטות ופרופילים הם גופים קשיחים, ברגים וריתוכים הם קפיצים, והנושא מקובע.
 * הפתרון נותן בכל בורג ובכל קטע ריתוך כוח שנמצא בשיווי משקל מלא עם העומס, כולל המומנט מאקסצנטריות.
 */
export interface Body { m: Member; ref?: PlateRef; role: 'main' | 'sec' | 'plate' | 'cleat'; /** מקום במערכת המשוואות; -1 = מקובע */ i: number }
export interface Seg { a: Body; b: Body; p: Vec3; len: number; thr: number; /** כיוון הקו */ e: Vec3; weld: number; /** כיוון רך ומקדם: אגף אינו נושא גזירה לאורך הגובה, ופלטה ניצבת נכפפת בקלות מחוץ למישורה */ soft?: { d: Vec3; k: number } }
export interface Layer { body: Body; s: Span; wall: Wall }
export interface Bolt { key: string; p: Vec3; axis: Vec3; d: number; d0: number; grade: string; layers: Layer[] }
type Tag = { k: 'bolt'; bolt: number; layer: number; dir: 0 | 1 | 2 } | { k: 'tilt' } | { k: 'weld'; seg: number } | { k: 'contact' };
interface Spring { a: Body; b: Body; p: Vec3; d: Vec3; k: number; rot?: boolean; tag: Tag }
type Row = [number, number][];
/** W: הציר שסביבו האלמנט חופשי להסתובב במודל, או null כשהוא מוחזק לגמרי */
export interface Frame { X: Vec3; Y: Vec3; Z: Vec3; W: Vec3 | null; O: Vec3; /** הכוחות שהמודל מכסה */ has: string; /** גזירה בשני הכיוונים */ both: boolean }
export interface PF { p: Vec3; F: Vec3; src: 'bolt' | 'weld' | 'contact'; /** מספר הריתוך */ weld?: number }
export interface Solution {
  /** מסלולי כוח חסרים, בעברית */
  lost: string[];
  /** מומנט מחוץ למישור שהאלמנט נושא */
  ecc: number;
  on: Map<Body, PF[]>;
  shear: number[]; tension: number[];
  /** כוח במישור על כל שכבה של כל בורג */
  layer: Vec3[][];
  seg: Vec3[];
}

const LS = 100, KB = 1e5, AX: Vec3[] = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];
const perp = (a: Vec3): [Vec3, Vec3] => { const u = norm(cross(Math.abs(a.z) > 0.9 ? AX[0]! : AX[2]!, a)); return [u, cross(a, u)]; };

function solveLinear(A: Float64Array[], b: Float64Array): Float64Array | null {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[m]![i]!)) m = r;
    if (Math.abs(A[m]![i]!) < 1e-12) return null;
    [A[i], A[m]] = [A[m]!, A[i]!]; [b[i], b[m]] = [b[m]!, b[i]!];
    const ri = A[i]!;
    for (let r = i + 1; r < n; r++) { const rr = A[r]!, f = rr[i]! / ri[i]!; if (!f) continue; for (let c = i; c < n; c++) rr[c]! -= f * ri[c]!; b[r]! -= f * b[i]!; }
  }
  for (let i = n - 1; i >= 0; i--) { let x = b[i]!; for (let c = i + 1; c < n; c++) x -= A[i]![c]! * b[c]!; b[i] = x / A[i]![i]!; }
  return b;
}

/** קווי הריתוך כפי שהם במציאות: משני צדי הפלטה, או סביב החתך של פרופיל */
function weldSegs(w: WeldInfo, wi: number, by: Map<string, Body>, cutOf: (m: Member) => { point: Vec3; normal: Vec3 } | null): Seg[] {
  const a = by.get(w.between[0]), b = by.get(w.between[1]), L = len(sub(w.to, w.from));
  if (!a || !b || a === b || L < 1) return [];
  const out: Seg[] = [], e = norm(sub(w.to, w.from)), ratio = w.length / L;
  const line = (p: Vec3, q: Vec3, f: number, soft?: Seg['soft']) => {
    const l = len(sub(q, p)); if (l < 5) return;
    const n = Math.max(2, Math.min(12, Math.round(l / 18))), dir = norm(sub(q, p));
    for (let i = 0; i < n; i++) out.push({ a, b, p: add(p, scale(sub(q, p), (i + 0.5) / n)), len: l / n, thr: w.a * f, e: dir, weld: wi, ...(soft ? { soft } : {}) });
  };
  // קצה פרופיל מרותך לפלטה או לנושא: סביב החתך
  const across = (x: Body) => !x.ref && Math.abs(dot(localFrame(x.m).ex, e)) < 0.5, mem = [a, b].find((x) => x.role === 'sec' && across(x)) ?? [a, b].find((x) => x.role === 'main' && across(x)), oth = mem === a ? b : a;
  const plane = !mem ? null : oth.ref ? (Math.abs(dot(oth.ref.n, localFrame(mem.m).ex)) > 0.5 ? { point: w.from, normal: oth.ref.n } : null) : oth.role === 'main' ? cutOf(mem.m) : null;
  if (mem && plane && ratio > 1.5) {
    const f = localFrame(mem.m), S = secOf(mem.m.profile), at = (u: number, v: number) => { const p = add(mem.m.start, add(scale(f.u, u), scale(f.v, v))); return add(p, scale(f.ex, linePlaneT(p, f.ex, plane) ?? 0)); };
    if (S.round) { const N = 16, R = S.h / 2, c = (i: number) => at(R * Math.cos((i * 2 * Math.PI) / N), R * Math.sin((i * 2 * Math.PI) / N)); for (let i = 0; i < N; i++) line(c(i), c(i + 1), 1); return out; }
    const o = S.p.outline.outer;
    o.forEach((q, i) => { const r = o[(i + 1) % o.length]!; if (Math.hypot(r.u - q.u, r.v - q.v) < Math.max(8, S.tf + 0.6)) return; line(at(q.u, q.v), at(r.u, r.v), 1, S.open && Math.abs(r.u - q.u) > Math.abs(r.v - q.v) ? { d: f.v, k: 0.01 } : undefined); });
    if (out.length) return out;
  }
  const pl = [a, b].find((x) => x.ref && Math.abs(dot(x.ref.n, e)) < 0.05 && Math.abs(dot(sub(w.from, x.ref.o), x.ref.n)) < 1), tube = [a, b].find((x) => !x.ref && secOf(x.m.profile).hollow && Math.abs(dot(localFrame(x.m).ex, e)) > 0.95);
  // לשון בתוך חריץ בצינור: ארבעה קווים, שניים בכל דופן
  if (tube && pl && ratio > 3) { const y = cross(pl.ref!.n, e), h = secOf(tube.m.profile).h / 2; for (const s of [1, -1]) line(add(w.from, scale(y, s * h)), add(w.to, scale(y, s * h)), ratio / 2); return out; }
  if (ratio > 1.5 && pl) { for (const s of [1, -1]) { const o = scale(pl.ref!.n, (s * pl.ref!.t) / 2); line(add(w.from, o), add(w.to, o), ratio / 2, { d: pl.ref!.n, k: 0.05 }); } return out; }
  line(w.from, w.to, ratio);
  return out;
}

/** שם חלק עם ב' השימוש */
export const inPart = (n: string) => `ב${n.replace(/^ה/, '')}`;

export class Placed {
  readonly bodies: Body[] = [];
  readonly bolts: Bolt[] = [];
  readonly segs: Seg[] = [];
  /** בעיות שמונעות מסקנה עוד לפני החישוב */
  readonly blocked: string[] = [];
  readonly sec: Body;
  private springs: Spring[] = [];
  private contacts: Spring[] = [];
  private guides: { v: Row; k: number; what: 'move' | 'turn' | 'free' | 'ecc' | 'side'; body: Body }[] = [];
  private n = 0;
  private O: Vec3 = v3();

  constructor(private site: Site, b: JointBuilder) {
    const by = new Map<string, Body>(), put = (m: Member, role: Body['role'], ref?: PlateRef) => { const x: Body = { m, role, i: role === 'main' ? -1 : this.n++, ...(ref ? { ref } : {}) }; this.bodies.push(x); by.set(m.id, x); return x; };
    if (site.main) put(withCut(b, site.main), 'main');
    this.sec = put(withCut(b, site.sec), 'sec');
    if (site.sec2) put(withCut(b, site.sec2), 'sec');
    for (const p of b.parts) { if (p.kind === 'plate') put(p, 'plate', b.plates.find((q) => q.id === p.id)); else if (p.kind === 'cleat') put(p, 'cleat'); }
    const gaps: string[] = [];
    for (const q of b.bolts) {
      const key = q.id.split('#')[1]!, layers = this.bodies.flatMap((x) => spans(x.m, q.p, q.axis).map((s): Layer => ({ body: x, s, wall: wallAt(x.m, q.p, q.axis, s) }))).filter((l) => l.s.t1 > 0.1 && l.s.t0 < q.grip - 0.1).sort((x, y) => x.s.t0 - y.s.t0);
      if (new Set(layers.map((l) => l.body)).size < 2) { this.blocked.push(`בורג ${key} אינו מחבר שני חלקים`); continue; }
      if (layers.some((l, i) => i > 0 && l.body !== layers[i - 1]!.body && l.s.t0 - layers[i - 1]!.s.t1 > 1.5)) gaps.push(key);
      this.bolts.push({ key, p: q.p, axis: q.axis, d: q.d, d0: q.hole, grade: q.grade, layers });
    }
    if (gaps.length) this.blocked.push(`בורג חוצה מרווח אוויר (${gaps.slice(0, 3).join(', ')}): נדרשת פלטת מילוי`);
    this.segs = b.welds.flatMap((w, i) => weldSegs(w, i, by, (m) => b.cuts.filter((x) => x.memberId === m.id).pop()?.plane ?? null));
    this.connect();
  }

  private connect() {
    this.bolts.forEach((q, bi) => {
      const [u, w] = perp(q.axis), k = (KB * q.d * q.d) / 400, isMem = (l: Layer) => l.body.role === 'sec' || l.body.role === 'main', mid = (l: Layer) => (l.s.t0 + l.s.t1) / 2;
      for (let i = 1; i < q.layers.length; i++) {
        const A = q.layers[i - 1]!, B = q.layers[i]!; if (A.body === B.body) continue;
        // בחפיפה של פלטה ופרופיל הכוח נלקח במרכז הפלטה; האקסצנטריות של הפרופיל מדווחת בנפרד
        const t = isMem(A) && !isMem(B) ? mid(B) : isMem(B) && !isMem(A) ? mid(A) : (A.s.t1 + B.s.t0) / 2, p = add(q.p, scale(q.axis, t));
        [u, w, q.axis].forEach((d, n) => this.springs.push({ a: A.body, b: B.body, p, d, k, tag: { k: 'bolt', bolt: bi, layer: i, dir: n as 0 | 1 | 2 } }));
        for (const d of [u, w]) this.springs.push({ a: A.body, b: B.body, p, d, k: k * 2, rot: true, tag: { k: 'tilt' } });
      }
    });
    this.segs.forEach((g, i) => AX.forEach((d) => {
      // כיוון רך מקבל קשיחות מופחתת; שלושת הצירים הם צירי העולם, ולכן מפרקים לפי הרכיב
      const s = g.soft ? (1 - g.soft.k) * dot(g.soft.d, d) ** 2 : 0;
      this.springs.push({ a: g.a, b: g.b, p: g.p, d, k: 200 * g.thr * g.len * (1 - s), tag: { k: 'weld', seg: i } });
    }));
    // מגע בין פלטות מוברגות, מול קווי הריתוך שלהן
    const seen = new Set<string>();
    for (const q of this.bolts) for (let i = 1; i < q.layers.length; i++) {
      const A = q.layers[i - 1]!, B = q.layers[i]!, key = `${A.body.i}|${B.body.i}`; if (A.body === B.body || seen.has(key)) continue; seen.add(key);
      const o = add(q.p, scale(q.axis, (A.s.t1 + B.s.t0) / 2)), mine = (x: Body) => x === A.body || x === B.body, at = this.segs.filter((g) => (mine(g.a) || mine(g.b)) && Math.abs(dot(g.e, q.axis)) < 0.1).map((g) => g.p);
      // זוויתן נשען על שפות הרגל
      for (const l of [A, B]) if (l.body.role === 'cleat') { const c = l.wall.contour, x = c.map((k) => k[0]), y = c.map((k) => k[1]); for (const u of [Math.min(...x) + 4, Math.max(...x) - 4]) for (const v of [Math.min(...y) + 4, Math.max(...y) - 4]) at.push(add(l.wall.o, add(scale(l.wall.x, u), scale(l.wall.y, v)))); }
      for (const g of at) {
        const p = add(g, scale(q.axis, dot(sub(o, g), q.axis)));
        if (inside(A.body.m, add(p, scale(q.axis, -1.5))) && inside(B.body.m, add(p, scale(q.axis, 1.5)))) this.contacts.push({ a: A.body, b: B.body, p, d: q.axis, k: KB * 20, tag: { k: 'contact' } });
      }
    }
  }

  private row(sp: { a: Body | null; b: Body; p: Vec3; d: Vec3; rot?: boolean }): Row {
    const o: Row = [], q = scale(sp.rot ? sp.d : cross(sub(sp.p, this.O), sp.d), 1 / LS);
    for (const [x, g] of [[sp.a, -1], [sp.b, 1]] as const) if (x && x.i >= 0) {
      const z = x.i * 6;
      if (!sp.rot) o.push([z, g * sp.d.x], [z + 1, g * sp.d.y], [z + 2, g * sp.d.z]);
      o.push([z + 3, g * q.x], [z + 4, g * q.y], [z + 5, g * q.z]);
    }
    return o;
  }

  /** תנאי השפה של האלמנט המחובר: ממשיך הלאה, ולכן מוחזק לרוחב ולפיתול, וחופשי להסתובב סביב W */
  setFrame(F: Frame) {
    this.O = F.O; this.guides = [];
    const G = (b: Body, d: Vec3, k: number, what: 'move' | 'turn' | 'free' | 'ecc' | 'side', rot = false) => this.guides.push({ v: this.row({ a: null, b, p: F.O, d, rot }), k, what, body: b });
    for (const x of this.bodies) if (x.i >= 0) for (const d of AX) { G(x, d, KB * 1e-5, 'move'); G(x, d, KB * 1e-3, x === this.sec ? 'free' : 'turn', true); }
    for (const x of this.bodies) if (x.role === 'sec') {
      for (const d of F.W ? perp(F.W) : AX) G(x, d, KB * 1e6, 'ecc', true);
      if (F.W && this.site.family !== 'brace' && this.site.family !== 'web') G(x, F.W, KB * 100, 'side');
      if (this.site.family === 'seat') G(x, localFrame(x.m).ex, KB * 100, 'side');
    }
  }

  name(x: Body): string { return x.role === 'main' ? 'הנושא' : x.role === 'sec' ? 'האלמנט המחובר' : `${x.m.label} ${x.m.partKey}`; }

  solve(f: Vec3, m: Vec3): Solution | null {
    const n = 6 * this.n, rhs = new Float64Array(n), K0 = Array.from({ length: n }, () => new Float64Array(n)), put = (K: Float64Array[], v: Row, k: number) => { for (const [i, a] of v) for (const [j, e] of v) K[i]![j]! += k * a * e; };
    [f.x, f.y, f.z, m.x / LS, m.y / LS, m.z / LS].forEach((q, i) => { rhs[this.sec.i * 6 + i] = q; });
    const rows = this.springs.map((s) => this.row(s)), cr = this.contacts.map((s) => this.row(s));
    this.springs.forEach((s, i) => put(K0, rows[i]!, s.k)); for (const g of this.guides) put(K0, g.v, g.k);
    let on = new Set<number>(), u: Float64Array | null = null;
    const ext = (v: Row) => v.reduce((a, [i, q]) => a + q * u![i]!, 0);
    let settled = false;
    for (let it = 0; it < 40 && !settled; it++) {
      const K = K0.map((q) => Float64Array.from(q)); for (const i of on) put(K, cr[i]!, this.contacts[i]!.k);
      u = solveLinear(K, Float64Array.from(rhs)); if (!u) return null;
      const next = new Set<number>(); cr.forEach((v, i) => { if (ext(v) < -1e-9) next.add(i); });
      settled = next.size === on.size && [...next].every((i) => on.has(i)); if (!settled) on = next;
    }
    if (!settled) return null;

    const lost = new Set<string>(), P0 = Math.max(len(f), len(m) / 200, 1), M = len(m); let ecc = 0, tilt = 0;
    for (const g of this.guides) {
      const q = Math.abs(g.k * ext(g.v));
      if (g.what === 'move' && q > 0.01 * P0) lost.add(`${this.name(g.body)}: אין מסלול לכוח`);
      if (g.what === 'turn' && q > P0) lost.add(`${this.name(g.body)}: חופשי להסתובב`);
      if (g.what === 'free' && M > 0 && q > 0.02 * M) lost.add('המומנט אינו מועבר דרך המחבר');
      if (g.what === 'ecc') ecc = Math.max(ecc, q);
    }
    const sol: Solution = { lost: [], ecc, on: new Map(this.bodies.map((x) => [x, []])), shear: this.bolts.map(() => 0), tension: this.bolts.map(() => 0), layer: this.bolts.map((q) => q.layers.map(() => v3())), seg: this.segs.map(() => v3()) };
    const cutF = this.bolts.map((q) => q.layers.map(() => v3())), both = (s: Spring, p: Vec3, F: Vec3, src: PF['src']) => { sol.on.get(s.b)!.push({ p, F, src }); sol.on.get(s.a)!.push({ p, F: scale(F, -1), src }); };
    this.springs.forEach((s, i) => {
      const g = s.tag, q = -s.k * ext(rows[i]!); // הכוח על b
      if (g.k === 'tilt') { tilt = Math.max(tilt, Math.abs(q)); return; }
      const F = scale(s.d, q);
      if (g.k === 'weld') { sol.seg[g.seg] = add(sol.seg[g.seg]!, F); return; }
      if (g.k !== 'bolt') return;
      if (g.dir === 2) sol.tension[g.bolt] = Math.max(sol.tension[g.bolt]!, -q);
      else { const c = cutF[g.bolt]!, l = sol.layer[g.bolt]!; c[g.layer] = add(c[g.layer]!, F); l[g.layer] = add(l[g.layer]!, F); l[g.layer - 1] = sub(l[g.layer - 1]!, F); }
      both(s, s.p, F, 'bolt');
    });
    sol.shear = cutF.map((l) => Math.max(...l.map(len)));
    this.segs.forEach((g, i) => { sol.on.get(g.b)!.push({ p: g.p, F: sol.seg[i]!, src: 'weld', weld: g.weld }); sol.on.get(g.a)!.push({ p: g.p, F: scale(sol.seg[i]!, -1), src: 'weld', weld: g.weld }); });
    for (const i of on) { const s = this.contacts[i]!; both(s, s.p, scale(s.d, -s.k * ext(cr[i]!)), 'contact'); }
    if (tilt > Math.max(3e4, 3 * P0)) lost.add('לברגים אין זרוע למומנט: נדרשת שורת ברגים נוספת');
    sol.lost = [...lost];
    return sol;
  }
}
