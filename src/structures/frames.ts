import { v3 } from '../core/vec';
import { sec } from '../profiles/sec';
import type { StructObj } from '../model/types';
import { bracingOf, floorKey, skeletonBracing, type Skeleton } from './bracing';
import type { Bare } from './cover';
import { fullPlan, solve, type Run } from './plan';
import { between, cum, divide, railing, Reader, type Builder, type Generator, type ParamDef } from './kit';

const I = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'] as const, H = ['RHS', 'SHS', 'CHS'] as const;

interface Opts { xs: number[]; ys: number[]; zs: number[]; xk: string[]; yk: string[]; zk: string[]; column: string; beamX: string; beamY: string; joist?: string; joistStep?: number; /** ירידת קורות המשנה מתחת לפני הקורה הראשית */ drop?: number; brace?: string; stub?: number; bracing?: string; braceP?: string }
/** שלד עמודים וקורות בקומות: משותף לבניין, גלריה וגשר צנרת */
function skeleton(b: Builder, o: Opts): void {
  const { xs, ys, zs, xk, yk, zk } = o, hx = sec(o.beamX).h, hy = sec(o.beamY).h, last = zs.length - 1;
  const br = o.bracing ? bracingOf(o.bracing) : null, cfg = br && !br.error ? br.cfg : null, S = solve(o, cfg?.plan ?? fullPlan(o, !!o.joistStep), cfg?.over ?? {}), m2 = (z: number) => (z / 1000).toFixed(2);
  const over = (k: number, i: number, j: number) => (S.sup(i, j, k) ? cfg?.over[floorKey(zk[k]!, xk[i]!, yk[j]!)] : undefined), beamH = (d: 'X' | 'Y', k: number, i: number, j: number) => { const [line, n] = d === 'X' ? [j, i] : [i, j], m = n && S.seg(d, k, line, n - 1) ? n - 1 : n; return S.seg(d, k, line, m) ? sec(S.prof(d, k, line, m)).h : 0; };
  for (const [i, x] of xs.entries()) for (const [j, y] of ys.entries()) {
    const c = S.col(i, j); if (!c) continue; const z0 = c.b < 0 ? 0 : zs[c.b]!, top = zs[c.t]! + (c.ext ?? (c.t === last ? o.stub ?? 0 : 0)); if (c.b >= c.t) { b.problem('PLAN', 'עמוד נגמר מתחת למפלס שהוא עומד עליו'); continue; }
    // קורה שעוברת מעל העמוד מפסיקה אותו: החלק התחתון נגמר מתחת לקורה, והבא מתחיל מעליה
    const stops = zs.flatMap((z, k) => { const d = over(k, i, j), h = d ? beamH(d, k, i, j) : 0; return h ? [{ k, lo: z - h, hi: z }] : []; }), segs: [number, number][] = []; let from = z0;
    for (const s of stops) { segs.push([from, s.lo]); from = s.hi; } if (stops.at(-1)?.k !== c.t || top > zs[c.t]! + 1) segs.push([from, top]);
    // עמוד ארוך מחומר הגלם מפוצל 600 מ"מ מעל מפלס
    const parts = segs.flatMap(([lo, hi]) => { const cuts = [lo]; zs.slice(0, -1).forEach((z, k) => { if (z + 600 <= cuts[cuts.length - 1]! || z + 600 >= hi) return; const next = Math.min(zs[k + 1]! + 600, hi); if (next - cuts[cuts.length - 1]! > b.stock) cuts.push(z + 600); }); cuts.push(hi); return cuts.slice(1).map((q, n): [number, number] => [cuts[n]!, q]); });
    const ck = b.ids(`C${xk[i]!}.${yk[j]!}`, parts.map(([lo, hi]) => (lo + hi) / 2), 'none');
    parts.forEach(([lo, hi], k) => b.el(`C${xk[i]!}.${yk[j]!}.${ck[k]!}`, 'column', c.p, v3(x, y, lo), v3(x, y, hi), ...(c.turn ? [v3(0, 1, 0)] : [])));
  }
  for (const [k, z] of zs.entries()) for (const [i] of xs.entries()) for (const [j] of ys.entries()) { const d = over(k, i, j); if (d && beamH(d === 'X' ? 'Y' : 'X', k, i, j) > beamH(d, k, i, j)) b.problem('OVER', `מפלס ${m2(z)}: הקורה הניצבת גבוהה מהקורה שעוברת מעל העמוד, ולכן היא נתקעת בעמוד`); }
  if (S.lost.beams.length) b.problem('PLAN', `${S.lost.beams.length} קטעי קורה בלי תמיכה בקצה, ולכן לא נבנו`); if (S.lost.cols.length) b.problem('PLAN', `${S.lost.cols.length} עמודים עומדים על מפלס בלי קורה רציפה מתחתיהם`);
  /** קורה אחת: בין שתי תמיכות, או רציפה מעל עמודים ובצמתים בלי עמוד */
  const run = (r: Run) => {
    const at = r.d === 'X' ? xs : ys, keys = r.d === 'X' ? xk : yk, lk = (r.d === 'X' ? yk : xk)[r.line]!, c0 = r.d === 'X' ? ys[r.line]! : xs[r.line]!, N = at.length - 1, h = sec(r.p).h, z = zs[r.k]! - h / 2, tip = (n: number) => { const [i, j] = r.d === 'X' ? [n, r.line] : [r.line, n]; if (over(r.k, i, j) !== r.d) return 0; const c = S.col(i, j)!, s = sec(c.p); return Math.max(200, ((r.d === 'X') !== !!c.turn ? s.h : s.b) / 2 + 50); };
    const el = (key: string, a: number, c: number) => b.el(`${r.d}${zk[r.k]!}.${lk}.${key}`, 'beam', r.p, r.d === 'X' ? v3(a, c0, z) : v3(c0, a, z), r.d === 'X' ? v3(c, c0, z) : v3(c0, c, z));
    let a = at[r.a]! - (r.a === 0 ? tip(0) : 0), m = r.a; const end = at[r.e]! + (r.e === N ? tip(N) : 0);
    // ארוכה מחומר הגלם: המשך בחמישית המפתח שאחרי העמוד
    while (end - a > b.stock) { let c = m; while (c + 1 < r.e && at[c + 1]! + 0.2 * (at[c + 2]! - at[c + 1]!) - a <= b.stock) c++; if (c === m) { b.problem('OVER', `קורה רציפה ארוכה מחומר הגלם (${(b.stock / 1000).toFixed(1)} מ')`); break; } const q = at[c]! + 0.2 * (at[c + 1]! - at[c]!); el(keys[m]!, a, q); a = q; m = c; }
    el(keys[m]!, a, end);
  };
  zs.forEach((z, k) => {
    for (const r of S.runs) if (r.k === k) run(r);
    if (o.joist && o.joistStep) {
      const P = S.plan, drop = o.drop ?? 0, zj = z - drop, cell = (i: number, j: number) => { const c = P.cells[floorKey(zk[k]!, xk[i]!, yk[j]!)]; return c && !c.none && S.held(k, i, j, c.dir ?? 'Y') ? c : undefined; }, plain = (i: number, j: number) => { const c = cell(i, j); return !!c && c.dir !== 'X' && !c.step; };
      const put = (id: string, p: string, c: 'X' | 'Y', q: number, a: number, e: number) => { const h = sec(p).h; b.el(id, 'beam', p, c === 'Y' ? v3(q, a, zj - h / 2) : v3(a, q, zj - h / 2), c === 'Y' ? v3(q, e, zj - h / 2) : v3(e, q, zj - h / 2)); };
      xs.slice(1).forEach((x, i) => {
        const list = ys.slice(1).map((_, j) => j); if (list.some((j) => plain(i, j))) {
          const qs = divide(xs[i]!, x, o.joistStep!).slice(1, -1), jk = b.ids(`J${zk[k]!}.${xk[i]!}`, qs.map((q) => q - xs[i]!), 'none');
          qs.forEach((q, m) => list.forEach((j) => { if (plain(i, j)) put(`J${zk[k]!}.${xk[i]!}.${jk[m]!}.${yk[j]!}`, cell(i, j)!.p ?? o.joist!, 'Y', q, ys[j]!, ys[j + 1]!); }));
        }
        for (const j of list) { const c = cell(i, j); if (!c || plain(i, j)) continue; const X = c.dir === 'X', lo = X ? ys[j]! : xs[i]!, hi = X ? ys[j + 1]! : x, qs = divide(lo, hi, c.step ?? o.joistStep!).slice(1, -1), tag = `${X ? 'K' : 'J'}${zk[k]!}.${xk[i]!}-${yk[j]!}`, ids = b.ids(tag, qs.map((q) => q - lo), 'none'); qs.forEach((q, m) => put(`${tag}.${ids[m]!}`, c.p ?? o.joist!, c.dir ?? 'Y', q, X ? xs[i]! : ys[j]!, X ? x : ys[j + 1]!)); }
      });
      const bare: Bare[] = [], W = xs[xs.length - 1]!, L = ys[ys.length - 1]!; let any = false; xs.slice(1).forEach((x, i) => ys.slice(1).forEach((y, j) => { if (P.deck[floorKey(zk[k]!, xk[i]!, yk[j]!)] && S.held(k, i, j)) any = true; else bare.push({ x0: i ? xs[i]! : -1e5, x1: x < W ? x : 1e5, z0: j ? ys[j]! : -1e5, z1: y < L ? y : 1e5 }); }));
      if (any) b.surface(`floor.${k}`, 'floor', `משטח מפלס ${m2(z)}`, [v3(xs[0]!, ys[0]!, zj), v3(W, ys[0]!, zj), v3(W, L, zj), v3(xs[0]!, L, zj)], v3(0, 0, 1), bare);
    }
    if (o.brace) {
      const z0 = k ? zs[k - 1]! + 300 : 350, z1 = z - Math.max(hx, hy) - 300;
      if (z1 - z0 > 800) {
        for (const [e, y] of [[0, ys[0]!], [1, ys[ys.length - 1]!]] as const) b.cross(`BX${zk[k]!}.${e}`, o.brace, v3(xs[0]!, y, z0), v3(xs[1]!, y, z1), v3(xs[0]!, y, z1), v3(xs[1]!, y, z0));
        for (const [e, x] of [[0, xs[0]!], [1, xs[xs.length - 1]!]] as const) b.cross(`BY${zk[k]!}.${e}`, o.brace, v3(x, ys[0]!, z0), v3(x, ys[1]!, z1), v3(x, ys[0]!, z1), v3(x, ys[1]!, z0));
      }
    }
  });
  if (br?.error) b.problem('BRACING', br.error); else if (cfg) skeletonBracing(b, { ...o, brace: o.braceP!, ...(cfg.plan ? { solved: S } : {}) }, cfg);
  b.axes(xs, ys, [0, ...zs]);
}

const common = (d: { bx: number[]; by: number[]; col: string; mx: string; my: string; brace: string }): ParamDef[] => [
  { key: 'bx', label: 'מפתחים לרוחב', kind: 'spans', def: d.bx, min: 800, max: 15000, group: 'מידות' },
  { key: 'by', label: 'מפתחים לאורך', kind: 'spans', def: d.by, min: 800, max: 15000, group: 'מידות' },
  { key: 'column', label: 'עמוד', kind: 'profile', def: d.col, families: [...I, ...H], group: 'שלד' },
  { key: 'beamX', label: 'קורה לרוחב', kind: 'profile', def: d.mx, families: [...I, 'UPN', 'UPE', ...H], group: 'שלד' },
  { key: 'beamY', label: 'קורה לאורך', kind: 'profile', def: d.my, families: [...I, 'UPN', 'UPE', ...H], group: 'שלד' },
  { key: 'braced', label: 'קשירות', kind: 'bool', def: true, group: 'ייצוב', when: (p) => !p.bracing },
  { key: 'brace', label: 'אלכסון', kind: 'profile', def: d.brace, families: ['L', ...H], group: 'ייצוב', when: (p) => p.braced !== false || !!p.bracing },
  { key: 'bracing', label: 'חיזוקים שסומנו על המודל', kind: 'select', def: '', options: [], group: 'ייצוב', when: () => false },
];
const joists = (def: string, step: number): ParamDef[] => [
  { key: 'joist', label: 'קורת משנה', kind: 'profile', def, families: [...I, 'UPN', 'UPE', 'RHS'], group: 'שלד' },
  { key: 'joistStep', label: 'מרווח קורות משנה', kind: 'm', def: step, min: 300, max: 6000, group: 'שלד' },
  { key: 'joistDrop', label: 'ירידת קורות המשנה', kind: 'mm', def: 0, min: 0, max: 400, group: 'שלד', hint: 'מפני הקורה הראשית ועד פני קורת המשנה, כדי להשאיר מקום לרצפה. 0: באותו מפלס' },
];
const base = (p: Reader) => ({ xs: cum(p.spans('bx')), ys: cum(p.spans('by')), xk: p.keys('bx'), yk: p.keys('by'), column: p.str('column'), beamX: p.str('beamX'), beamY: p.str('beamY'), bracing: p.str('bracing'), braceP: p.str('brace'), ...(p.bool('braced') && !p.str('bracing') ? { brace: p.str('brace') } : {}) });

export const building: Generator = {
  key: 'building', name: 'בניין קומות', desc: 'שלד עמודים וקורות בכל מספר קומות, עם קורות משנה וקשירות',
  params: [{ key: 'levels', label: 'גובהי קומות', kind: 'spans', def: [3600, 3200], min: 2000, max: 9000, group: 'מידות' }, ...common({ bx: [6000, 6000], by: [5000, 5000, 5000], col: 'HEB200', mx: 'IPE300', my: 'IPE240', brace: 'L80x8' }), ...joists('IPE180', 2000)],
  build(b, p) { skeleton(b, { ...base(p), zs: cum(p.spans('levels')).slice(1), zk: p.levels('levels'), joist: p.str('joist'), joistStep: p.num('joistStep'), drop: p.num('joistDrop') }); },
};

export const platform: Generator = {
  key: 'platform', name: 'גלריה / פלטפורמה', desc: 'משטח עבודה על עמודים, עם קורות משנה ומעקה היקפי',
  params: [
    { key: 'height', label: 'גובה המשטח', kind: 'm', def: 3000, min: 600, max: 12000, group: 'מידות' },
    ...common({ bx: [4000, 4000], by: [4000], col: 'SHS120x5', mx: 'IPE200', my: 'IPE200', brace: 'L60x6' }), ...joists('IPE140', 1000),
    { key: 'rail', label: 'מעקה', kind: 'bool', def: true, group: 'תוספות' },
    { key: 'railH', label: 'גובה מעקה', kind: 'mm', def: 1100, min: 900, max: 1500, group: 'תוספות', when: (p) => p.rail !== false },
    { key: 'open', label: 'פתח במעקה בצד הקדמי (לגרם מדרגות)', kind: 'mm', def: 1200, min: 0, max: 4000, group: 'תוספות', when: (p) => p.rail !== false },
  ],
  build(b, p) {
    const g = base(p), z = p.num('height');
    skeleton(b, { ...g, zk: ['0'], zs: [z], joist: p.str('joist'), joistStep: p.num('joistStep'), drop: p.num('joistDrop') });
    if (!p.bool('rail')) return;
    const X = g.xs[g.xs.length - 1]!, Y = g.ys[g.ys.length - 1]!, h = p.num('railH'), w = p.num('open'), cs = sec(g.column), r = Math.max(cs.h, cs.b) / 2 + 60;
    railing(b, 'RB', v3(0, Y, z), v3(X, Y, z), h, { at: g.xs, r });
    railing(b, 'RL', v3(0, 0, z), v3(0, Y, z), h, { at: g.ys, r });
    railing(b, 'RR', v3(X, 0, z), v3(X, Y, z), h, { at: g.ys, r });
    if (X - w > 700) railing(b, 'RF', v3(w, 0, z), v3(X, 0, z), h, { at: g.xs.map((x) => x - w), r });
  },
};

export const rack: Generator = {
  key: 'rack', name: 'גשר צנרת / קונסטרוקציית ציוד', desc: 'מסגרות חוזרות במפלסים, קורות אורך וקשירות',
  params: [{ key: 'levels', label: 'הפרשי מפלסים', kind: 'spans', def: [4500, 1500, 1500], min: 700, max: 9000, group: 'מידות' }, ...common({ bx: [4000], by: [6000, 6000, 6000], col: 'HEA200', mx: 'HEA160', my: 'IPE180', brace: 'L70x7' })],
  build(b, p) { skeleton(b, { ...base(p), zs: cum(p.spans('levels')).slice(1), zk: p.levels('levels'), stub: 200 }); },
};

export const tower: Generator = {
  key: 'tower', name: 'מגדל', desc: 'ארבע רגליים, אופקיים וקשירות בכל צד. ישר או מצטמצם כלפי מעלה',
  params: [
    { key: 'base', label: 'רוחב למטה', kind: 'm', def: 3000, min: 800, max: 12000, group: 'מידות' },
    { key: 'topW', label: 'רוחב למעלה', kind: 'm', def: 2000, min: 600, max: 12000, group: 'מידות' },
    { key: 'panels', label: 'גובהי תאים', kind: 'spans', def: [3000, 3000, 2500, 2500], min: 900, max: 6000, group: 'מידות' },
    { key: 'column', label: 'רגל', kind: 'profile', def: 'SHS120x6', families: [...H, ...I], group: 'שלד' },
    { key: 'beam', label: 'אופקי', kind: 'profile', def: 'SHS80x4', families: [...H, 'L', ...I], group: 'שלד' },
    { key: 'brace', label: 'אלכסון', kind: 'profile', def: 'L60x6', families: ['L', ...H], group: 'ייצוב' },
  ],
  build(b, p) {
    const zs = cum(p.spans('panels')), zk = p.keys('panels'), lk = p.levels('panels'), H0 = zs[zs.length - 1]!, B = p.num('base'), T = p.num('topW');
    const leg = (i: number, z: number) => { const w = B + ((T - B) * z) / H0, c = B / 2; return v3(c + [-1, 1, 1, -1][i % 4]! * w / 2, c + [-1, -1, 1, 1][i % 4]! * w / 2, z); };
    for (let i = 0; i < 4; i++) {
      const cuts = [0];
      zs.slice(1).forEach((z, k) => { const n = zs[k + 2]; if (n && n + 500 - cuts[cuts.length - 1]! > b.stock) cuts.push(z + 500); });
      cuts.push(H0); const ck = b.ids(`L${i}`, between(cuts), 'none');
      cuts.slice(1).forEach((z, k) => b.el(`L${i}.${ck[k]!}`, 'column', p.str('column'), leg(i, cuts[k]!), leg(i, z), v3(0, 1, 0)));
      zs.slice(1).forEach((z, k) => b.el(`H${i}.${lk[k]!}`, 'beam', p.str('beam'), leg(i, z), leg(i + 1, z)));
      zs.slice(1).forEach((z, k) => {
        const lo = zs[k]! + (k ? 260 : 320), hi = z - 260;
        if (hi - lo > 500) b.cross(`B${i}.${zk[k]!}`, p.str('brace'), leg(i, lo), leg(i + 1, hi), leg(i, hi), leg(i + 1, lo));
      });
    }
    b.axes([0, B], [0, B], zs);
  },
};

/** קווי השלד של מבנה קומות, לסימון חיזוקים על המודל. null: מבנה בלי שלד כזה */
export function skeletonOf(o: StructObj): (Skeleton & { brace: string; bracing: string; braced: boolean }) | null {
  const g = [building, platform, rack].find((x) => x.key === o.gen); if (!g) return null;
  const p = new Reader(o, g.params), flat = g === platform, s = { ...base(p), zs: flat ? [p.num('height')] : cum(p.spans('levels')).slice(1), zk: flat ? ['0'] : p.levels('levels'), ...(g === rack ? {} : { joist: p.str('joist') }), brace: p.str('brace'), bracing: p.str('bracing'), braced: p.bool('braced') }, c = s.bracing ? bracingOf(s.bracing) : null;
  return c && !c.error && c.cfg.plan ? { ...s, solved: solve(s, c.cfg.plan, c.cfg.over) } : s;
}
