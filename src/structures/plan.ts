import { sec } from '../profiles/sec';
import { tryProfile } from '../profiles/library';

/*
 * הקמה לפי סדר: מה קיים בשלד, מקום אחר מקום. עמוד בכל צומת צירים, קורה בכל קטע בין צירים, קורות משנה ורצפה בכל שדה.
 * אין תוכנית: הכול קיים, וזה השלד המלא שהיה תמיד. המפתחות בנויים ממזהי הצירים והמפלסים, ולכן נשארים במקומם כשמוסיפים ציר.
 */
export type Dir = 'X' | 'Y';
export interface Col { /** ריק: העמוד של המבנה */ p?: string; /** המפלס שעליו העמוד עומד. ריק: הקרקע */ base?: string; /** המפלס שבו הוא נגמר. ריק: העליון */ top?: string; /** המשך מעל המפלס, מ"מ */ ext?: number; /** מסובב ברבע סיבוב */ turn?: true }
export interface Beam { p?: string }
export interface Cell { /** כיוון קורות המשנה. ריק: לאורך */ dir?: Dir; /** מרווח מרבי. ריק: של המבנה */ step?: number; p?: string; /** בלי קורות משנה: הרצפה נשענת על הקורות הראשיות */ none?: true }
/** עומס על רצפה במפלס, kN/m². ריק: לפי ההגדרות ההנדסיות */
export interface Load { g?: number; q?: number }
export interface Plan { cols: Record<string, Col>; beams: Record<string, Beam>; cells: Record<string, Cell>; deck: Record<string, true>; loads: Record<string, Load> }
export const emptyPlan = (): Plan => ({ cols: {}, beams: {}, cells: {}, deck: {}, loads: {} });

const key = /^[\w:.-]+$/, prof = (v: unknown) => v === undefined || (typeof v === 'string' && !!tryProfile(v)), id = (v: unknown) => v === undefined || (typeof v === 'string' && /^\w+$/.test(v)), num = (v: unknown, a: number, b: number) => v === undefined || (typeof v === 'number' && v >= a && v <= b);
const dict = <T>(v: unknown, ok: (x: T) => boolean) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 20000 && Object.entries(v).every(([k, x]) => key.test(k) && !!x && ok(x as T));
export const planOk = (v: unknown): v is Plan | null => { if (v === null) return true; const p = v as Plan; return !!p && typeof p === 'object' && dict<Col>(p.cols, (c) => prof(c.p) && id(c.base) && id(c.top) && num(c.ext, 0, 6000) && (c.turn === undefined || c.turn === true)) && dict<Beam>(p.beams, (b) => prof(b.p)) && dict<Cell>(p.cells, (c) => prof(c.p) && num(c.step, 300, 6000) && (c.dir === undefined || c.dir === 'X' || c.dir === 'Y') && (c.none === undefined || c.none === true)) && dict<true>(p.deck, (x) => x === true) && dict<Load>(p.loads, (l) => num(l.g, 0, 50) && num(l.q, 0, 100)); };

export interface Axes { xs: number[]; ys: number[]; zs: number[]; xk: string[]; yk: string[]; zk: string[]; column: string; beamX: string; beamY: string; joist?: string }
export const segKey = (d: Dir, zk: string, line: string, from: string) => `${d}:${zk}:${line}:${from}`;
export const spotKey = (zk: string, x: string, y: string) => `${zk}:${x}:${y}`;
export const nodeKey = (x: string, y: string) => `${x}:${y}`;
/** הכול קיים */
export function fullPlan(o: Axes, joists = !!o.joist): Plan {
  const p = emptyPlan(); o.xk.forEach((x, i) => o.yk.forEach((y, j) => { p.cols[nodeKey(x, y)] = {}; for (const z of o.zk) { if (i < o.xk.length - 1) p.beams[segKey('X', z, y, x)] = {}; if (j < o.yk.length - 1) p.beams[segKey('Y', z, x, y)] = {}; if (joists && i < o.xk.length - 1 && j < o.yk.length - 1) { p.cells[spotKey(z, x, y)] = {}; p.deck[spotKey(z, x, y)] = true; } } }));
  return p;
}

/** קורה רציפה אחת: מהציר a עד הציר e. from: המפתחות של הקטעים שבה */
export interface Run { d: Dir; k: number; line: number; a: number; e: number; p: string }
export interface Solved {
  plan: Plan; /** עמוד נותן תמיכה לקורות במפלס k */ sup: (i: number, j: number, k: number) => boolean; /** עמוד עובר בקומה k, מתחת למפלס k */ stands: (i: number, j: number, k: number) => boolean;
  /** הקטע קיים ונתמך */ seg: (d: Dir, k: number, line: number, n: number) => boolean; prof: (d: Dir, k: number, line: number, n: number) => string;
  /** צומת בלי עמוד שקורה עוברת בו ברציפות */ through: (i: number, j: number, k: number) => Dir | undefined;
  /** הגובה הגדול של קורה שמגיעה לצומת */ deep: (i: number, j: number, k: number) => number;
  runs: Run[]; /** לשדה יש קורות בשני הצדדים שקורות המשנה נשענות עליהם */ held: (k: number, i: number, j: number, d?: Dir) => boolean;
  lost: { beams: string[]; cols: string[] }; col: (i: number, j: number) => (Col & { b: number; t: number; p: string }) | undefined;
}
export function solve(o: Axes, plan: Plan, over: Record<string, Dir>): Solved {
  const nx = o.xs.length, ny = o.ys.length, nz = o.zs.length, cols = o.xk.map((x) => o.yk.map((y) => { const c = plan.cols[nodeKey(x, y)]; if (!c) return undefined; const b = c.base === undefined ? -1 : o.zk.indexOf(c.base), t = c.top === undefined ? nz - 1 : o.zk.indexOf(c.top); return { ...c, b, t: t < 0 ? nz - 1 : t, p: c.p ?? o.column }; }));
  const col = (i: number, j: number) => cols[i]?.[j], sup = (i: number, j: number, k: number) => { const c = col(i, j); return !!c && c.b < k && k <= c.t; };
  const levels = o.zk.map((zk, k) => {
    const gone: string[] = [], K = (d: Dir, line: number, n: number) => segKey(d, zk, (d === 'X' ? o.yk : o.xk)[line]!, (d === 'X' ? o.xk : o.yk)[n]!), alive = new Set<string>(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx - 1; i++) { const q = K('X', j, i); if (plan.beams[q]) alive.add(q); } for (let i = 0; i < nx; i++) for (let j = 0; j < ny - 1; j++) { const q = K('Y', i, j); if (plan.beams[q]) alive.add(q); }
    const at = (d: Dir, line: number, n: number): [number, number] => (d === 'X' ? [n, line] : [line, n]), N = (d: Dir) => (d === 'X' ? nx : ny) - 1, P = (d: Dir) => (d === 'X' ? o.xs : o.ys), on = (d: Dir, line: number, n: number) => n >= 0 && n < N(d) && alive.has(K(d, line, n)); let thr = new Map<string, Dir>();
    for (let guard = 0; guard < 200; guard++) {
      thr = new Map();
      // בצומת בלי עמוד קורה אחת עוברת ברציפות, והניצבת נשענת עליה. בלי בחירה: הקצרה יותר בין התמיכות
      const pass = (loose: boolean) => { const list: { nodes: string[]; d: Dir; L: number; want: boolean }[] = []; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { if (sup(i, j, k) || thr.has(`${i},${j}`)) continue; for (const d of ['X', 'Y'] as const) { const line = d === 'X' ? j : i, n0 = d === 'X' ? i : j, nodes = [`${i},${j}`], go = (s: 1 | -1): number | null => { for (let n = n0; ; ) { if (!on(d, line, s > 0 ? n : n - 1)) return null; n += s; const [a, b] = at(d, line, n), t = thr.get(`${a},${b}`); if (sup(a, b, k) || (loose && t && t !== d)) return n; if (t) { if (t === d) continue; return null; } nodes.push(`${a},${b}`); } }, lo = go(-1), hi = go(1); if (lo !== null && hi !== null) list.push({ nodes, d, L: P(d)[hi]! - P(d)[lo]!, want: over[spotKey(zk, o.xk[i]!, o.yk[j]!)] === d }); } } list.sort((a, b) => Number(b.want) - Number(a.want) || a.L - b.L || (a.d < b.d ? -1 : 1)); const q = list[0]; if (!q) return false; for (const n of q.nodes) if (!thr.has(n)) thr.set(n, q.d); return true; };
      while (pass(false)); while (pass(true));
      const bad = [...alive].filter((q) => { const [d, , l, f] = q.split(':') as [Dir, string, string, string], line = (d === 'X' ? o.yk : o.xk).indexOf(l), n = (d === 'X' ? o.xk : o.yk).indexOf(f), ok = (m: number, s: 1 | -1) => { const [a, b] = at(d, line, m); return sup(a, b, k) || (thr.get(`${a},${b}`) === d ? on(d, line, s > 0 ? m : m - 1) : thr.has(`${a},${b}`)); }; return !ok(n, -1) || !ok(n + 1, 1); });
      if (!bad.length) break; for (const q of bad) { alive.delete(q); gone.push(q); }
    }
    return { alive, thr, gone, K };
  });
  const seg = (d: Dir, k: number, line: number, n: number) => !!levels[k]?.alive.has(levels[k]!.K(d, line, n)), prof = (d: Dir, k: number, line: number, n: number) => plan.beams[levels[k]!.K(d, line, n)]?.p ?? (d === 'X' ? o.beamX : o.beamY), through = (i: number, j: number, k: number) => levels[k]!.thr.get(`${i},${j}`), runs: Run[] = [];
  for (let k = 0; k < nz; k++) for (const d of ['X', 'Y'] as const) { const lines = d === 'X' ? ny : nx, N = (d === 'X' ? nx : ny) - 1; for (let line = 0; line < lines; line++) for (let n = 0; n < N; ) { if (!seg(d, k, line, n)) { n++; continue; } const pass = (m: number) => { const [i, j] = d === 'X' ? [m, line] : [line, m]; return sup(i, j, k) ? over[spotKey(o.zk[k]!, o.xk[i]!, o.yk[j]!)] === d : through(i, j, k) === d; }; let e = n + 1; while (e < N && seg(d, k, line, e) && pass(e)) e++; runs.push({ d, k, line, a: n, e, p: prof(d, k, line, n) }); n = e; } }
  const own = new Map<string, string>(); for (const r of runs) for (let n = r.a; n < r.e; n++) own.set(`${r.d}:${r.k}:${r.line}:${n}`, r.p); const real = (d: Dir, k: number, line: number, n: number) => own.get(`${d}:${k}:${line}:${n}`) ?? prof(d, k, line, n);
  const deep = (i: number, j: number, k: number) => Math.max(0, ...(['X', 'Y'] as const).flatMap((d) => { const [line, n] = d === 'X' ? [j, i] : [i, j]; return [n - 1, n].filter((m) => m >= 0 && seg(d, k, line, m)).map((m) => sec(real(d, k, line, m)).h); }));
  const held = (k: number, i: number, j: number, d?: Dir) => { const ok = (x: Dir) => (x === 'Y' ? seg('X', k, j, i) && seg('X', k, j + 1, i) : seg('Y', k, i, j) && seg('Y', k, i + 1, j)); return d ? ok(d) : ok('X') || ok('Y'); };
  const floating: string[] = []; cols.forEach((l, i) => l.forEach((c, j) => { if (c && (c.b >= c.t || (c.b >= 0 && !through(i, j, c.b)))) floating.push(nodeKey(o.xk[i]!, o.yk[j]!)); }));
  return { plan, sup, stands: sup, seg, prof: real, through, deep, runs, held, lost: { beams: levels.flatMap((l) => l.gone), cols: floating }, col };
}
/** מסיר מה שאין לו תמיכה, אחרי שעמוד או קורה ירדו */
export function prune(o: Axes, p: Plan, over: Record<string, Dir>): { plan: Plan; gone: number } {
  const q = structuredClone(p); let gone = 0; const drop = (d: Record<string, unknown>, k: string) => { if (d[k]) { delete d[k]; gone++; } };
  for (let n = 0; n < 50; n++) { const s = solve(o, q, over), was = gone; for (const k of s.lost.beams) drop(q.beams, k); for (const k of s.lost.cols) drop(q.cols, k); if (gone === was) { o.zk.forEach((z, k) => o.xk.slice(1).forEach((_, i) => o.yk.slice(1).forEach((__, j) => { const c = spotKey(z, o.xk[i]!, o.yk[j]!), v = q.cells[c]; if (v && !s.held(k, i, j, v.none ? undefined : v.dir ?? 'Y')) drop(q.cells, c); if (q.deck[c] && !s.held(k, i, j)) drop(q.deck, c); }))); break; } }
  return { plan: q, gone };
}
/** ציר או מפלס חדש מקבל את מה שיש בשכן שלו, ומה שהיה על ציר שהוסר יורד */
export function regrid(old: Axes, now: Axes, p: Plan): Plan {
  const q = structuredClone(p), near = (was: string[], l: string[]) => (k: string) => { if (was.includes(k)) return k; const i = l.indexOf(k); for (let d = 1; d < l.length; d++) for (const x of [l[i - d], l[i + d]]) if (x && was.includes(x)) return x; return was[0]!; }, X = near(old.xk, now.xk), Y = near(old.yk, now.yk), Z = near(old.zk, now.zk), bx = near(old.xk.slice(0, -1), now.xk.slice(0, -1)), by = near(old.yk.slice(0, -1), now.yk.slice(0, -1)), out = emptyPlan(); out.loads = q.loads;
  for (const x of now.xk) for (const y of now.yk) { const c = q.cols[nodeKey(X(x), Y(y))]; if (c) { const n = { ...c }; if (n.top && !now.zk.includes(n.top)) delete n.top; if (n.base && !now.zk.includes(n.base)) delete n.base; out.cols[nodeKey(x, y)] = n; } }
  for (const z of now.zk) { for (const y of now.yk) for (const x of now.xk.slice(0, -1)) { const v = q.beams[segKey('X', Z(z), Y(y), bx(x))]; if (v) out.beams[segKey('X', z, y, x)] = v; } for (const x of now.xk) for (const y of now.yk.slice(0, -1)) { const v = q.beams[segKey('Y', Z(z), X(x), by(y))]; if (v) out.beams[segKey('Y', z, x, y)] = v; } for (const x of now.xk.slice(0, -1)) for (const y of now.yk.slice(0, -1)) { const a = spotKey(Z(z), bx(x), by(y)), b = spotKey(z, x, y); if (q.cells[a]) out.cells[b] = q.cells[a]!; if (q.deck[a]) out.deck[b] = true; } }
  return out;
}
