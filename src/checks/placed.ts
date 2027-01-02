import { add, cross, dot, len, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import { refPoint } from '../connect/comps';
import { faceJoint, type CheckCtx } from '../connect/conntype';
import { faceOf, view } from '../connect/site';
import { pairOf } from '../connect/types/endplates';
import { localFrame } from '../geometry/frame';
import { sec as secOf } from '../profiles/sec';
import * as C from './ec3';
import { inPart, Placed, type Body, type Bolt, type Frame, type Layer, type Solution } from './placed-model';
import { Report, type StrengthReport } from './report';

/*
 * חוזק מהגאומטריה שהוצבה, לכל פרט: פרט חופשי, ופרט מוכן שהמשתמש שינה.
 * המרחקים לשפה, החתכים והזרועות נמדדים על החלקים עצמם. אם אין מסלול כוח אין מסקנה.
 */
type Pt = [number, number];
type AddArgs = Parameters<Report['add']>;
const T30 = Math.tan(Math.PI / 6);
const NAME = { V: 'גזירה V', T: 'מתיחה T', C: 'לחיצה C', M: 'מומנט M', Mr: 'מומנט הפוך' } as const;

/** מרחק מנקודה עד שפת מצולע בכיוון נתון */
function ray(c: Pt[], x: number, y: number, dx: number, dy: number): number {
  let m = Infinity;
  c.forEach((q, i) => {
    const r = c[(i + 1) % c.length]!, ex = r[0] - q[0], ey = r[1] - q[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) return;
    const t = ((q[0] - x) * ey - (q[1] - y) * ex) / den, k = ((q[0] - x) * dy - (q[1] - y) * dx) / den;
    if (t > 0 && k >= -1e-9 && k <= 1 + 1e-9) m = Math.min(m, t);
  });
  return m;
}
/** תחומי החומר של מצולע על הישר d·p = s, לאורך e */
function chord(c: Pt[], d: Pt, s: number): Pt[] {
  const t: number[] = [];
  c.forEach((q, i) => { const r = c[(i + 1) % c.length]!, a = q[0] * d[0] + q[1] * d[1] - s, b = r[0] * d[0] + r[1] * d[1] - s; if (a > 0 === b > 0) return; const k = a / (a - b); t.push(-(q[0] + (r[0] - q[0]) * k) * d[1] + (q[1] + (r[1] - q[1]) * k) * d[0]); });
  t.sort((x, y) => x - y);
  const o: Pt[] = []; for (let i = 0; i + 1 < t.length; i += 2) o.push([t[i]!, t[i + 1]!]);
  return o;
}
const size = (l: Pt[]) => l.reduce((a, q) => a + Math.max(0, q[1] - q[0]), 0);
const clip = (l: Pt[], lo: number, hi: number): Pt[] => l.map((q): Pt => [Math.max(lo, q[0]), Math.min(hi, q[1])]).filter((q) => q[1] > q[0]);
const unit = (p: Pt): Pt => { const l = Math.hypot(...p); return [p[0] / l, p[1] / l]; };

function frameOf(c: CheckCtx, m: Placed): Frame {
  const s = c.site, O = refPoint(s);
  if (s.family === 'seat') { const X = faceOf(s.main!, s.dir).N, Z = view(s.sec).f.ex; return { X, Y: X, Z, W: null, O, has: 'VT', both: false }; }
  if (s.family === 'apex' || s.family === 'splice') { const q = pairOf(s), X = scale(q.N, dot(q.N, s.dir) >= 0 ? 1 : -1), Z = cross(X, q.Y); return { X, Y: q.Y, Z, W: Z, O: q.O, has: 'VTCM', both: true }; }
  if (s.family === 'brace' || s.family === 'web') {
    // האלמנט חופשי להסתובב סביב הניצב לפלטה שהוא מחובר אליה
    const b = m.bolts.find((q) => q.layers.some((l) => l.body === m.sec)), g = m.segs.find((q) => q.a === m.sec || q.b === m.sec), pl = g && (g.a === m.sec ? g.b : g.a).ref;
    const W = b ? b.axis : pl && Math.abs(dot(pl.n, s.dir)) < 0.2 ? pl.n : localFrame(s.sec).u;
    return { X: s.dir, Y: norm(cross(W, s.dir)), Z: W, W, O, has: 'TC', both: false };
  }
  const j = faceJoint(s);
  return { X: j.ax.X, Y: j.ax.Y, Z: j.ax.Z, W: j.ax.Z, O: j.O, has: 'VTCM', both: s.family === 'cap' };
}

export function placedCheck(c: CheckCtx): StrengthReport {
  const r = new Report(), { site: s, b, loads } = c, given = (['V', 'T', 'C', 'M', 'Mr'] as const).filter((k) => loads[k] !== undefined);
  if (s.family === 'base') return r.need('חישוב לפרט בסיס חופשי: מגע עם הבטון ועוגנים אינם נכללים בחישוב הכללי').done();
  if (s.family === 'cross' || !s.main) return r.need('חישוב לפרט הזה אינו קיים').done();
  if (!given.length) return r.need('כוחות תכן').done();
  const m = new Placed(s, b); for (const x of m.blocked) r.need(x);
  const F = frameOf(c, m), uncovered = given.filter((k) => loads[k] && !F.has.includes(k[0]!)).map((k) => NAME[k] as string);
  m.setFrame(F);

  const N = (k: 'V' | 'T' | 'C' | 'M') => (F.has.includes(k) ? Math.abs(loads[k] ?? 0) : 0) * 1e3, V = N('V'), M = Math.max(N('M'), F.has.includes('M') ? Math.abs(loads.Mr ?? 0) * 1e3 : 0) * 1e3, cases: { f: Vec3; m: Vec3; N: number }[] = [];
  if (s.family === 'seat') { if (V) cases.push({ f: scale(F.X, -V), m: v3(), N: 0 }); if (N('T')) cases.push({ f: scale(F.X, N('T')), m: v3(), N: 0 }); }
  else for (const n of new Set([N('T'), 0 - N('C')])) for (const sm of M ? [1, -1] : [1]) for (const sv of F.both && V ? [1, -1] : [1]) if (n || M || V) cases.push({ f: add(scale(F.X, n), scale(F.Y, -sv * V)), m: scale(F.Z, sm * M), N: n });
  if (!cases.length) return uncovered.length ? { ...r.done(), status: 'none', uncovered } : r.need('כוח שונה מאפס').done();

  // מכל מקרי העומס נשמר הקובע בכל מצב גבול
  const best = new Map<string, AddArgs>(), open = new Set<string>(), lost = new Set<string>(); let ecc = 0;
  const row = (...a: AddArgs) => { if (!(a[1] > 1e-6)) return; const u = (x: AddArgs) => (x[2] > 0 ? x[1] / x[2] : Infinity), o = best.get(a[0]); if (!o || u(a) > u(o)) best.set(a[0], a); };
  const ck = new Checks(c, m, row, open);
  for (const lc of cases) {
    const q = m.solve(lc.f, lc.m); if (!q) { lost.add('הפרט אינו יציב'); continue; }
    q.lost.forEach((x) => lost.add(x)); ecc = Math.max(ecc, q.ecc);
    const P0 = Math.max(len(lc.f), len(lc.m) / 200, 1);
    ck.welds(q); ck.bolts(q); ck.blocks(q); ck.plates(q, P0); ck.cleats(q); ck.member(lc.N, V);
  }
  for (const a of best.values()) r.add(...a);
  for (const x of lost) r.need(x);
  if (ecc > 1e4) open.add(`מומנט אקסצנטריות של ${(ecc / 1e6).toFixed(2)} kNm מחוץ למישור המחבר: נישא באלמנט ולא נבדק בו`);
  r.open(...open, 'כיפוף מקומי של דופן הנושא ודופן האלמנט', 'יציבות האלמנט והצומת', 'קשיחות סיבובית', 'עייפות, אש ורעידת אדמה', 'הנחת החישוב: חלקים קשיחים וברגים אלסטיים');
  const out = r.done();
  return uncovered.length ? { ...out, status: out.status === 'fail' ? 'fail' : 'none', uncovered } : out;
}

class Checks {
  constructor(private c: CheckCtx, private m: Placed, private row: (...a: AddArgs) => void, private open: Set<string>) {}
  private mat(x: Body, t: number) { return C.steel(x.role === 'plate' || x.role === 'cleat' ? this.c.steel : x.m.material, Math.max(1, t)); }
  private mates(q: Bolt) { return this.m.bolts.filter((o) => Math.abs(dot(o.axis, q.axis)) > 0.99 && o.layers.some((l) => l.body.role !== 'main' && q.layers.some((x) => x.body === l.body))); }

  welds(q: Solution) {
    this.m.segs.forEach((g, i) => {
      const [x, y] = g.a.role === 'main' || g.a.role === 'sec' ? [g.b, g.a] : [g.a, g.b], t = Math.min(...[x, y].map((z) => z.ref?.t ?? secOf(z.m.profile).tw)), w = this.c.b.welds[g.weld]!;
      this.row(`ריתוך ${this.m.name(x)} אל ${this.m.name(y)}`, len(q.seg[i]!) / g.len, g.thr * C.fvw(this.mat(x, t)), 'EN 1993-1-8 4.5.3.3', '', `N/mm לאורך הקו, a=${w.a}`);
    });
  }

  bolts(q: Solution) {
    this.m.bolts.forEach((k, i) => {
      const mates = this.mates(k), Lj = Math.max(0, ...mates.map((o) => { const d = sub(o.p, k.p); return len(sub(d, scale(k.axis, dot(d, k.axis)))); }));
      const fv = q.shear[i]!, ft = q.tension[i]!, FvR = C.Fv(k.d, k.grade, 1, C.longJoint(Lj, k.d)), FtR = C.Ft(k.d, k.grade);
      this.row(`גזירת ברגים M${k.d}`, fv, FvR, 'EN 1993-1-8 טבלה 3.4');
      if (ft > 1) {
        this.row(`מתיחת ברגים M${k.d}`, ft, FtR, 'EN 1993-1-8 טבלה 3.4');
        this.row(`גזירה ומתיחה יחד, M${k.d}`, fv / FvR + ft / (1.4 * FtR), 1, 'EN 1993-1-8 טבלה 3.4', '');
        for (const l of [k.layers[0]!, k.layers[k.layers.length - 1]!]) this.pull(k, l, ft, FtR, mates);
      }
      k.layers.forEach((l, n) => this.bearing(k, l, q.layer[i]![n]!, mates));
    });
  }

  /** בורג מתוח מול הפלטה שמתחת לראש: פריצה, וכיפוף סביב הבורג כולל כוח חיטוט (חצי T-stub) */
  private pull(k: Bolt, l: Layer, ft: number, FtR: number, mates: Bolt[]) {
    const x = l.body, t = l.s.t1 - l.s.t0, mt = this.mat(x, t), nm = this.m.name(x);
    this.row(`פריצת הבורג דרך ${nm}`, ft, C.Bp(k.d, t, mt.fu), 'EN 1993-1-8 טבלה 3.4');
    let mm = Infinity, e = 0;
    if (x.ref) {
      const p = x.ref, h = sub(k.p, p.o), P: Pt = [dot(h, p.x), dot(h, p.y)]; let dir: Pt = [1, 0];
      for (const g of this.m.segs) if (g.a === x || g.b === x) { const w = sub(g.p, p.o), d: Pt = [dot(w, p.x) - P[0], dot(w, p.y) - P[1]], D = Math.max(5, Math.hypot(...d) - 0.8 * Math.SQRT2 * g.thr); if (D < mm) { mm = D; dir = unit(d); } }
      e = ray(p.contour, P[0], P[1], -dir[0], -dir[1]);
    } else if (x.role !== 'cleat' && secOf(x.m.profile).isI) {
      const S = secOf(x.m.profile), f = localFrame(x.m), u = Math.abs(dot(sub(k.p, x.m.start), f.u));
      if (Math.abs(dot(k.axis, f.v)) > 0.9) { mm = Math.max(5, u - S.tw / 2 - 0.8 * S.r); e = S.b / 2 - u; }
    }
    if (!Number.isFinite(mm) || !(e > 0) || !Number.isFinite(e)) { this.open.add(`כיפוף מקומי של ${nm} ממתיחת הברגים`); return; }
    const near = Math.min(Infinity, ...mates.filter((o) => o !== k && o.layers.some((y) => y.body === x)).map((o) => len(sub(o.p, k.p)))), nc = Math.min(4 * mm + 1.25 * e, near);
    this.row(`כיפוף ${nm} סביב בורג מתוח`, ft, C.tstub({ l1: Math.min(2 * Math.PI * mm, nc), l2: nc }, t, mt.fy, mm, e, FtR) / 2, 'EN 1993-1-8 טבלה 6.2');
  }

  private bearing(k: Bolt, l: Layer, f: Vec3, mates: Bolt[]) {
    const w = l.wall, F: Pt = [dot(f, w.x), dot(f, w.y)], Fm = Math.hypot(...F); if (Fm < 1) return;
    const pos = (o: Bolt): Pt => { const h = sub(o.p, w.o); return [dot(h, w.x), dot(h, w.y)]; }, me = pos(k);
    const pals = mates.filter((o) => o !== k && o.layers.some((y) => y.body === l.body)).map(pos).map((o): Pt => [o[0] - me[0], o[1] - me[1]]).filter((o) => Math.hypot(...o) > 1);
    // צירי הבדיקה: לאורך תבנית הברגים, ובבורג יחיד לאורך הכוח
    const nb = pals.reduce<Pt | null>((a, o) => (!a || Math.hypot(...o) < Math.hypot(...a) ? o : a), null), a1 = unit(nb ?? F), a2: Pt = [-a1[1], a1[0]], t = w.t, mt = this.mat(l.body, t), cold = !l.body.ref && secOf(l.body.m.profile).cold && t <= 3;
    const E = (d: Pt) => ray(w.contour, me[0], me[1], d[0], d[1]), pitch = (d: Pt) => { const v = pals.filter((o) => Math.abs(-o[0] * d[1] + o[1] * d[0]) < k.d0).map((o) => Math.hypot(...o)); return v.length ? Math.min(...v) : null; };
    const fin = (x: number) => (Number.isFinite(x) ? x : null);
    let u = 0;
    for (const [a, z] of [[a1, a2], [a2, a1]] as const) {
      const p = F[0] * a[0] + F[1] * a[1]; if (Math.abs(p) < 0.005 * Fm) continue;
      const sg = Math.sign(p), e1 = E([a[0] * sg, a[1] * sg]), e2 = Math.min(E(z), E([-z[0], -z[1]]));
      const R = cold ? C.FbThin(k.d, t, mt.fu, e1) : C.Fb(k.d, k.grade, t, mt.fu, fin(e1), pitch(a), fin(e2), pitch(z), k.d0);
      u = Math.hypot(u, R > 0 ? p / R : 1e6);
    }
    this.row(`לחץ דופן ${inPart(this.m.name(l.body))}`, Fm, Fm / u, 'EN 1993-1-8 טבלה 3.4');
  }

  /** קריעת גוש בכל דופן שהברגים עוברים בה */
  blocks(q: Solution) {
    for (const x of this.m.bodies) if (x.role !== 'main') {
      const all = this.m.bolts.flatMap((k, i) => k.layers.flatMap((l, n) => (l.body === x ? [{ k, l, f: q.layer[i]![n]! }] : []))), g0 = all[0]; if (!g0) continue;
      const w = g0.l.wall, z = cross(w.x, w.y), lev = (g: typeof g0) => dot(add(g.k.p, scale(g.k.axis, (g.l.s.t0 + g.l.s.t1) / 2)), z), same = all.filter((g) => Math.abs(dot(cross(g.l.wall.x, g.l.wall.y), z)) > 0.99 && Math.abs(lev(g) - lev(g0)) < 1);
      const R = same.reduce<Pt>((a, g) => [a[0] + dot(g.f, w.x), a[1] + dot(g.f, w.y)], [0, 0]), Rm = Math.hypot(...R); if (Rm < 1) continue;
      const d = unit(R), e: Pt = [-d[1], d[0]], pts = same.map((g): Pt => { const h = sub(g.k.p, w.o), p: Pt = [dot(h, w.x), dot(h, w.y)]; return [p[0] * d[0] + p[1] * d[1], p[0] * e[0] + p[1] * e[1]]; }), d0 = g0.k.d0;
      const lines = (l: number[]) => { let n = 0, last = -Infinity; for (const v of [...l].sort((a, b) => a - b)) if (v - last > d0 / 2) { n++; last = v; } return n; }, sx = pts.map((p) => p[0]), sy = pts.map((p) => p[1]), n1 = lines(sx), n2 = lines(sy);
      const x0 = Math.min(...sx), x1 = Math.max(...sx), y0 = Math.min(...sy), y1 = Math.max(...sy), out = (u: number, v: number, dir: Pt) => ray(w.contour, u * d[0] + v * e[0], u * d[1] + v * e[1], dir[0], dir[1]), nm = this.m.name(x);
      const e1 = Math.min(out(x1, y0, d), out(x1, y1, d)), eL = Math.min(out(x1, y0, [-e[0], -e[1]]), out(x1, y1, e)), mt = this.mat(x, w.t);
      if (n1 * n2 !== same.length || !Number.isFinite(e1)) { this.open.add(`קריעת גוש ${inPart(nm)}: סידור הברגים אינו מלבני ביחס לכוח`); continue; }
      const Anv = (e1 + x1 - x0 - (n1 - 0.5) * d0) * w.t, caps: number[] = [];
      if (Number.isFinite(eL)) caps.push(C.blockTearing((eL + y1 - y0 - (n2 - 0.5) * d0) * w.t, Anv, mt, true));
      if (n2 > 1) caps.push(C.blockTearing((y1 - y0 - (n2 - 1) * d0) * w.t, 2 * Anv, mt, false));
      if (caps.length) this.row(`קריעת גוש ${inPart(nm)}`, Rm, Math.min(...caps), 'EN 1993-1-8 3.10.2');
    }
  }

  /** חתכים בכל פלטה, בין כל שני מקומות שבהם נכנס כוח */
  plates(q: Solution, P0: number) {
    for (const x of this.m.bodies) if (x.ref) {
      const p = x.ref, t = p.t, mt = this.mat(x, t), nm = this.m.name(x);
      const fs = q.on.get(x)!.map((k) => { const h = sub(k.p, p.o); return { s: [dot(h, p.x), dot(h, p.y)] as Pt, z: dot(h, p.n), F: [dot(k.F, p.x), dot(k.F, p.y)] as Pt, n: dot(k.F, p.n), src: k.src, weld: k.weld }; }).filter((k) => Math.hypot(k.F[0], k.F[1], k.n) > 1e-4 * P0); if (fs.length < 2) continue;
      // בורג מתוח מכופף את הפלטה סביבו; זה נבדק כ-T-stub ולא כחתך שלם
      const pulled = fs.some((k) => k.src !== 'weld' && Math.abs(k.n) > 0.02 * P0); if (pulled) this.open.add(`כיפוף ${nm} מחוץ למישור, מעבר לאזור הברגים`);
      const sd: Pt = [dot(this.c.site.dir, p.x), dot(this.c.site.dir, p.y)], dirs: Pt[] = [[1, 0], [0, 1]]; if (Math.hypot(...sd) > 0.7 && Math.min(...sd.map(Math.abs)) > 0.05) dirs.push(unit(sd));
      let done = 0; for (const d of dirs) done += this.cuts(nm, p.contour, p.holes, t, mt, fs, d, pulled, P0);
      if (!done) this.open.add(`${nm} מרותכת לאורך כמה שפות: נבדקו הריתוכים והברגים, לא חתך הפלטה`);
    }
  }
  private cuts(nm: string, contour: Pt[], holes: { x: number; y: number; d: number }[], t: number, mt: C.Mat, fs: { s: Pt; z: number; F: Pt; n: number; src: string; weld: number | undefined }[], d: Pt, pulled: boolean, P0: number): number {
    let n = 0;
    const e: Pt = [-d[1], d[0]], S = (q: Pt) => q[0] * d[0] + q[1] * d[1], E = (q: Pt) => q[0] * e[0] + q[1] * e[1], at = [...new Set(fs.map((k) => Math.round(S(k.s) * 2) / 2))].sort((a, b) => a - b);
    const list = new Set([...at.flatMap((a, i) => (i ? [a - 0.6, (a + at[i - 1]!) / 2] : [])), ...holes.flatMap((h) => [S([h.x, h.y]) - 0.01, S([h.x, h.y]) + 0.01])]);
    for (const s of list) {
      const hi = fs.filter((k) => S(k.s) > s), lo = fs.filter((k) => S(k.s) <= s); if (!hi.length || !lo.length) continue;
      // חתך שעובר לאורך ריתוך אינו מפריד בין העומס לתמיכה, ולכן אינו חתך של קורה
      if (hi.some((k) => k.weld !== undefined && lo.some((o) => o.weld === k.weld))) continue;
      const full = chord(contour, d, s), W = size(full); if (W < 5) continue; n++;
      const gone = holes.filter((h) => Math.abs(S([h.x, h.y]) - s) < h.d / 2 - 0.5).map((h): Pt => { const k = Math.sqrt((h.d / 2) ** 2 - (S([h.x, h.y]) - s) ** 2); return [E([h.x, h.y]) - k, E([h.x, h.y]) + k]; });
      // כוח צירי מתפזר ב-30 מעלות מנקודות הכניסה (Whitmore), מכל צד של החתך
      const fan = (l: typeof fs): Pt => { const g = l.filter((k) => Math.hypot(...k.F) > 0.01 * P0), w = (k: (typeof fs)[0]) => Math.max(T30 * Math.abs(S(k.s) - s), k.src === 'bolt' ? 30 : 4); return g.length ? [Math.min(...g.map((k) => E(k.s) - w(k))), Math.max(...g.map((k) => E(k.s) + w(k)))] : [-Infinity, Infinity]; };
      const A = fan(hi), B = fan(lo), eff = clip(full, Math.max(A[0], B[0]), Math.min(A[1], B[1])), be = Math.max(size(eff), Math.min(W, 10)), lossE = gone.reduce((a, h) => a + size(clip(eff, h[0], h[1])), 0), loss = gone.reduce((a, h) => a + size(clip(full, h[0], h[1])), 0);
      const c0 = (full[0]![0] + full[full.length - 1]![1]) / 2; let N = 0, Q = 0, Qz = 0, Mi = 0, Mo = 0;
      for (const k of hi) { const fd = k.F[0] * d[0] + k.F[1] * d[1], fe = k.F[0] * e[0] + k.F[1] * e[1], a = S(k.s) - s; N += fd; Q += fe; Qz += k.n; Mi += a * fe - (E(k.s) - c0) * fd; Mo += a * k.n - k.z * fd; }
      if (pulled) { Mo = 0; Qz = 0; }
      const Lf = Math.min(...at.filter((a) => a > s)) - Math.max(...at.filter((a) => a <= s)), sq = Math.hypot(Q, Qz);
      const VR = Math.min(C.shearGross(W * t, mt.fy), loss ? C.shearNet((W - loss) * t, mt.fu) : Infinity), v = sq / VR, rho = v > 0.5 && v < 1 ? 1 - (2 * v - 1) ** 2 : 1;
      const NR = N < 0 ? Math.min((be * t * mt.fy) / C.GAMMA.M0, Lf > 1 && Number.isFinite(Lf) ? C.stripBuckling(t, 1.2 * Lf, be, mt.fy) : Infinity) : Math.min(C.tensionGross(be * t, mt.fy), lossE ? C.tensionNet((be - lossE) * t, mt.fu) : Infinity);
      const I = (t * W ** 3) / 12 - gone.reduce((a, h) => a + (h[1] - h[0]) * t * ((h[0] + h[1]) / 2 - c0) ** 2, 0), MR = (Math.max(I, 1) / (W / 2)) * mt.fy * rho, MO = (Math.max(1, W - loss) * t * t * mt.fy * rho) / 4;
      this.row(`גזירת ${nm}`, sq, VR, 'EN 1993-1-1 6.2.6; EN 1993-1-8 3.10');
      this.row(`${nm}: כוח צירי וכיפוף`, Math.abs(N) / (NR * rho) + Math.abs(Mi) / MR + Math.abs(Mo) / MO, 1, 'EN 1993-1-1 6.2.1(7)', '', `N=${(N / 1e3).toFixed(0)} kN, M=${(Math.abs(Mi) / 1e6).toFixed(2)} kNm${Math.abs(Mo) > 1e4 ? `, מחוץ למישור ${(Math.abs(Mo) / 1e6).toFixed(2)} kNm` : ''}`);
    }
    return n;
  }

  cleats(q: Solution) {
    for (const x of this.m.bodies) if (x.role === 'cleat') {
      const S = secOf(x.m.profile), L = localFrame(x.m).length, mine = this.m.bolts.filter((k) => k.layers.some((l) => l.body === x)), d0 = Math.max(0, ...mine.map((k) => k.d0)), F = q.on.get(x)!.reduce((a, k) => a + len(k.F), 0) / 2, mt = this.mat(x, S.tw);
      this.row(`גזירת רגל ${this.m.name(x)}`, F, Math.min(C.shearGross(L * S.tw, mt.fy), C.shearNet(Math.max(0, L - mine.length * d0) * S.tw, mt.fu)), 'EN 1993-1-1 6.2.6'); this.open.add(`כיפוף רגלי ${this.m.name(x)}`);
    }
  }

  member(N: number, V: number) {
    const s = this.c.site, S = secOf(s.sec.profile), mt = C.steel(s.sec.material, Math.max(1, S.tw)), A = S.p.props.area;
    if (V && S.isI && s.family !== 'seat') this.row('גזירת גוף האלמנט', V, C.shearGross(C.iSec(S).Avz, mt.fy), 'EN 1993-1-1 6.2.6');
    if (!(N > 0)) return;
    this.row('מתיחה בחתך האלמנט', N, C.tensionGross(A, mt.fy), 'EN 1993-1-1 6.2.3');
    const g = this.m.bolts.flatMap((k) => { const l = k.layers.filter((y) => y.body === this.m.sec); return l.length ? [{ k, l, x: dot(sub(k.p, s.sec.start), localFrame(s.sec).ex) }] : []; }), g0 = g[0]; if (!g0) return;
    // החתך עם הכי הרבה קדחים
    const loss = Math.max(...g.map((q) => g.filter((o) => Math.abs(o.x - q.x) < 2).reduce((a, o) => a + o.l.reduce((z, l) => z + l.wall.t * o.k.d0, 0), 0)));
    if (S.angle) {
      const w = g0.l[0]!.wall, h = sub(g0.k.p, w.o), y = dot(h, w.y), e2 = Math.min(ray(w.contour, dot(h, w.x), y, 0, 1), ray(w.contour, dot(h, w.x), y, 0, -1)), xs = g.map((q) => q.x).sort((a, b) => a - b), p1 = xs.length > 1 ? Math.min(...xs.slice(1).map((v, i) => v - xs[i]!)) : 0;
      this.row('חתך נטו בזוויתן', N, C.angleNet(g.length, A - loss, S.tw, g0.k.d0, e2, p1, mt.fu), 'EN 1993-1-8 3.10.3');
    } else { this.row('חתך נטו באלמנט', N, C.tensionNet(A - loss, mt.fu), 'EN 1993-1-1 6.2.3'); this.open.add('פיגור גזירה בחתך האלמנט, כשרק חלק ממנו מחובר'); }
  }
}
