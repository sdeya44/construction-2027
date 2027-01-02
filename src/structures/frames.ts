import { v3 } from '../core/vec';
import { sec } from '../profiles/sec';
import type { StructObj } from '../model/types';
import { bracingOf, skeletonBracing, type Skeleton } from './bracing';
import { between, cum, divide, railing, Reader, type Builder, type Generator, type ParamDef } from './kit';

const I = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'] as const, H = ['RHS', 'SHS', 'CHS'] as const;

/** שלד עמודים וקורות בקומות: משותף לבניין, גלריה וגשר צנרת */
function skeleton(b: Builder, o: { xs: number[]; ys: number[]; zs: number[]; xk: string[]; yk: string[]; zk: string[]; column: string; beamX: string; beamY: string; joist?: string; joistStep?: number; brace?: string; stub?: number; bracing?: string; braceP?: string }): void {
  const { xs, ys, zs, xk, yk, zk } = o, hx = sec(o.beamX).h, hy = sec(o.beamY).h, top = zs[zs.length - 1]! + (o.stub ?? 0);
  for (const [i, x] of xs.entries()) for (const [j, y] of ys.entries()) {
    // עמוד ארוך מחומר הגלם מפוצל 600 מ"מ מעל מפלס
    const cuts = [0];
    zs.slice(0, -1).forEach((z, k) => { const next = zs[k + 1]! + 600; if (Math.min(next, top) - cuts[cuts.length - 1]! > b.stock) cuts.push(z + 600); });
    cuts.push(top); const ck = b.ids(`C${xk[i]!}.${yk[j]!}`, between(cuts), 'none');
    cuts.slice(1).forEach((z, k) => b.el(`C${xk[i]!}.${yk[j]!}.${ck[k]!}`, 'column', o.column, v3(x, y, cuts[k]!), v3(x, y, z)));
  }
  zs.forEach((z, k) => {
    ys.forEach((y, j) => xs.slice(1).forEach((x, i) => b.el(`X${zk[k]!}.${yk[j]!}.${xk[i]!}`, 'beam', o.beamX, v3(xs[i]!, y, z - hx / 2), v3(x, y, z - hx / 2))));
    xs.forEach((x, i) => ys.slice(1).forEach((y, j) => b.el(`Y${zk[k]!}.${xk[i]!}.${yk[j]!}`, 'beam', o.beamY, v3(x, ys[j]!, z - hy / 2), v3(x, y, z - hy / 2))));
    if (o.joist && o.joistStep) {
      const h = sec(o.joist).h;
      xs.slice(1).forEach((x, i) => {
        const qs = divide(xs[i]!, x, o.joistStep!).slice(1, -1), jk = b.ids(`J${zk[k]!}.${xk[i]!}`, qs.map((q) => q - xs[i]!), 'none');
        qs.forEach((q, m) => ys.slice(1).forEach((y, j) => b.el(`J${zk[k]!}.${xk[i]!}.${jk[m]!}.${yk[j]!}`, 'beam', o.joist!, v3(q, ys[j]!, z - h / 2), v3(q, y, z - h / 2))));
      });
      b.surface(`floor.${k}`, 'floor', `משטח מפלס ${(z / 1000).toFixed(2)}`, [v3(xs[0]!, ys[0]!, z), v3(xs[xs.length - 1]!, ys[0]!, z), v3(xs[xs.length - 1]!, ys[ys.length - 1]!, z), v3(xs[0]!, ys[ys.length - 1]!, z)], v3(0, 0, 1));
    }
    if (o.brace) {
      const z0 = k ? zs[k - 1]! + 300 : 350, z1 = z - Math.max(hx, hy) - 300;
      if (z1 - z0 > 800) {
        for (const [e, y] of [[0, ys[0]!], [1, ys[ys.length - 1]!]] as const) b.cross(`BX${zk[k]!}.${e}`, o.brace, v3(xs[0]!, y, z0), v3(xs[1]!, y, z1), v3(xs[0]!, y, z1), v3(xs[1]!, y, z0));
        for (const [e, x] of [[0, xs[0]!], [1, xs[xs.length - 1]!]] as const) b.cross(`BY${zk[k]!}.${e}`, o.brace, v3(x, ys[0]!, z0), v3(x, ys[1]!, z1), v3(x, ys[0]!, z1), v3(x, ys[1]!, z0));
      }
    }
  });
  if (o.bracing) { const r = bracingOf(o.bracing); if (r.error) b.problem('BRACING', r.error); else skeletonBracing(b, { ...o, brace: o.braceP! }, r.cfg); }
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
];
const base = (p: Reader) => ({ xs: cum(p.spans('bx')), ys: cum(p.spans('by')), xk: p.keys('bx'), yk: p.keys('by'), column: p.str('column'), beamX: p.str('beamX'), beamY: p.str('beamY'), bracing: p.str('bracing'), braceP: p.str('brace'), ...(p.bool('braced') && !p.str('bracing') ? { brace: p.str('brace') } : {}) });

export const building: Generator = {
  key: 'building', name: 'בניין קומות', desc: 'שלד עמודים וקורות בכל מספר קומות, עם קורות משנה וקשירות',
  params: [{ key: 'levels', label: 'גובהי קומות', kind: 'spans', def: [3600, 3200], min: 2000, max: 9000, group: 'מידות' }, ...common({ bx: [6000, 6000], by: [5000, 5000, 5000], col: 'HEB200', mx: 'IPE300', my: 'IPE240', brace: 'L80x8' }), ...joists('IPE180', 2000)],
  build(b, p) { skeleton(b, { ...base(p), zs: cum(p.spans('levels')).slice(1), zk: p.levels('levels'), joist: p.str('joist'), joistStep: p.num('joistStep') }); },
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
    skeleton(b, { ...g, zk: ['0'], zs: [z], joist: p.str('joist'), joistStep: p.num('joistStep') });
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
  const p = new Reader(o, g.params), flat = g === platform;
  return { ...base(p), zs: flat ? [p.num('height')] : cum(p.spans('levels')).slice(1), zk: flat ? ['0'] : p.levels('levels'), ...(g === rack ? {} : { joist: p.str('joist') }), brace: p.str('brace'), bracing: p.str('bracing'), braced: p.bool('braced') };
}
