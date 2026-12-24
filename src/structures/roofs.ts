import { add, dist, lerp, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import { sec } from '../profiles/sec';
import { between, cum, divide, mids, type Generator } from './kit';

const I = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'] as const, H = ['RHS', 'SHS', 'CHS'] as const;

/** גג אגדים על עמודים */
export const truss: Generator = {
  key: 'truss', name: 'גג אגדים', desc: 'אגד מקבילי או משופע בין עמודים, אלכסונים מסוג וורן, פראט או האו',
  params: [
    { key: 'span', label: 'מפתח', kind: 'm', def: 18000, min: 3000, max: 60000, group: 'מידות' },
    { key: 'bays', label: 'מרווחי אגדים', kind: 'spans', def: [6000, 6000, 6000], min: 1500, max: 12000, group: 'מידות' },
    { key: 'height', label: 'גובה נקי מתחת לאגד', kind: 'm', def: 5500, min: 2200, max: 20000, group: 'מידות' },
    { key: 'depth', label: 'גובה האגד בקצה', kind: 'm', def: 1400, min: 400, max: 5000, group: 'מידות' },
    { key: 'slope', label: 'שיפוע חגורה עליונה', kind: 'pct', def: 6, min: 0, max: 40, group: 'מידות' },
    { key: 'panels', label: 'מספר תאים', kind: 'int', def: 12, min: 4, max: 40, group: 'מידות', hint: 'מעוגל למספר זוגי' },
    { key: 'pattern', label: 'סוג אלכסונים', kind: 'select', def: 'pratt', options: [{ v: 'pratt', label: 'פראט' }, { v: 'howe', label: 'האו' }, { v: 'warren', label: 'וורן' }], group: 'מידות' },
    { key: 'column', label: 'עמוד', kind: 'profile', def: 'HEA240', families: [...I, ...H], group: 'שלד' },
    { key: 'chord', label: 'חגורות', kind: 'profile', def: 'SHS120x6', families: [...H, 'HEA', 'HEB', 'IPE'], group: 'שלד' },
    { key: 'web', label: 'אלכסונים וזקפים', kind: 'profile', def: 'SHS70x4', families: [...H, 'L'], group: 'שלד' },
    { key: 'purlin', label: 'פטה', kind: 'profile', def: 'Z200x80x20x2', families: ['Z', 'C', 'IPE', 'RHS'], group: 'גג וקירות' },
    { key: 'tie', label: 'קורת קשר בין אגדים', kind: 'profile', def: 'SHS100x4', families: [...H, ...I], group: 'ייצוב' },
    { key: 'braced', label: 'קשירות קיר', kind: 'bool', def: true, group: 'ייצוב' },
    { key: 'brace', label: 'אלכסון קשירה', kind: 'profile', def: 'L70x7', families: ['L', ...H], group: 'ייצוב', when: (p) => p.braced !== false },
  ],
  build(b, p) {
    const S = p.num('span'), ys = cum(p.spans('bays')), fk = p.keys('bays'), n = Math.max(4, 2 * Math.round(p.num('panels') / 2)), sl = p.num('slope') / 100;
    const ch = p.str('chord'), web = p.str('web'), sh = sec(ch), sw = sec(web), sc = sec(p.str('column'));
    const zb = p.num('height') + sh.h / 2, D = p.num('depth') - sh.h;
    const zt = (x: number) => zb + D + Math.min(x, S - x) * sl, xs = Array.from({ length: n + 1 }, (_, i) => (S * i) / n);
    const lo = xs.map((x) => v3(x, 0, zb)), hi = xs.map((x) => v3(x, 0, zt(x)));
    const at = (q: Vec3, y: number) => v3(q.x, y, q.z), up = v3(0, 1, 0);
    // הרחקת קצוות האלכסונים בצומת כדי שיישאר מרווח לריתוך
    const node = (c: Vec3, other: Vec3, share: number): Vec3 => {
      const d = norm(sub(other, c)), sin = Math.max(0.35, Math.abs(d.z));
      const foot = sw.h / 2 / sin, need = share + 20 + foot - (sh.h / 2) * (Math.abs(d.x) / sin);
      const e = Math.min(sh.h * 0.55, Math.max(0, need));
      return add(c, v3(Math.sign(d.x) * e, 0, Math.abs(c.z - zb) < 1 ? 0 : Math.sign(d.x) * e * (c.x <= S / 2 ? sl : -sl)));
    };
    const pat = p.str('pattern'), nk = b.ids('N', xs, 'sym'), dk = b.ids('D', mids(0, S, n), 'none');
    ys.forEach((y, f) => {
      for (const [e, x] of [[0, 0], [1, S]] as const) b.el(`C${fk[f]!}.${e}`, 'column', p.str('column'), v3(x, y, 0), v3(x, y, zt(x)));
      // חגורה תחתונה מפוצלת ברבע תא כשהיא ארוכה מחומר הגלם
      const cutsB = S > b.stock ? divide(0, S, b.stock).slice(1, -1).map((x) => { const k = Math.round((x / S) * n); return ((k + 0.5) * S) / n; }) : [];
      const cb = b.ids(`B${fk[f]!}`, between([0, ...cutsB, S]), 'none');
      [0, ...cutsB, S].slice(1).forEach((x, k, l) => b.el(`B${fk[f]!}.${cb[k]!}`, 'chord', ch, v3(k ? l[k - 1]! : 0, y, zb), v3(x, y, zb)));
      const half = Math.hypot(S / 2, (S / 2) * sl);
      for (const [e, dir] of [[0, 1], [1, -1]] as const) {
        const m = Math.ceil(half / b.stock), ks = Array.from({ length: m - 1 }, (_, i) => (Math.round(((i + 1) / m) * (n / 2)) + 0.5) * (S / n));
        const ct = b.ids(`T${fk[f]!}.${e}`, between([0, ...ks, S / 2]), 'none');
        [0, ...ks, S / 2].slice(1).forEach((x, k, l) => { const X = (q: number) => (dir > 0 ? q : S - q), a = X(k ? l[k - 1]! : 0); b.el(`T${fk[f]!}.${e}.${ct[k]!}`, 'chord', ch, v3(a, y, zt(a)), v3(X(x), y, zt(X(x)))); });
      }
      const vert = pat !== 'warren', share = vert ? sw.h / 2 : 0;
      if (vert) for (let i = 1; i < n; i++) b.el(`V${fk[f]!}.${nk[i]!}`, 'web', web, at(lo[i]!, y), at(hi[i]!, y), up);
      for (let i = 0; i < n; i++) {
        const left = i < n / 2;
        const down = pat === 'pratt' ? left : pat === 'howe' ? !left : i % 2 === 0;
        const A = down ? hi[i]! : lo[i]!, B = down ? lo[i + 1]! : hi[i + 1]!;
        // בתא הקצה האלכסון נפגש עם החגורה ולא עם העמוד
        const a = i === 0 ? lerp(A, down ? hi[1]! : lo[1]!, (sc.h / 2 + 90 + sw.h) / (S / n)) : node(A, B, share);
        const c = i === n - 1 ? lerp(B, down ? lo[i]! : hi[i]!, (sc.h / 2 + 90 + sw.h) / (S / n)) : node(B, A, share);
        b.el(`D${fk[f]!}.${dk[i]!}`, 'web', web, at(a, y), at(c, y), up);
      }
    });
    // פטות מעל צמתי החגורה העליונה
    const pur = p.str('purlin'), sp = sec(pur);
    xs.forEach((x, i) => {
      const sg = i < n / 2 ? 1 : i > n / 2 ? -1 : 0, nr = norm(v3(-sg * sl, 0, 1));
      const off = sec(p.str('column')).h / 2 + 120, xx = i === 0 ? x + off : i === n ? x - off : i === n / 2 ? x - 150 : x;
      const s2 = i === n / 2 ? norm(v3(-sl, 0, 1)) : nr, c = add(v3(xx, 0, zt(xx)), scale(s2, sh.h / 2 + sp.h / 2));
      b.line(`P${nk[i]!}`, 'purlin', pur, ys.map((y) => v3(c.x, y, c.z)), s2, 150, fk);
      if (i === n / 2 && sl > 0) { const m = S - xx, r = norm(v3(sl, 0, 1)), q = add(v3(m, 0, zt(m)), scale(r, sh.h / 2 + sp.h / 2)); b.line(`P${nk[i]!}b`, 'purlin', pur, ys.map((y) => v3(q.x, y, q.z)), r, 150, fk); }
    });
    const zTie = zb + D / 2;
    for (const [e, x] of [[0, 0], [1, S]] as const) ys.slice(1).forEach((y, f) => b.el(`E${e}.${fk[f]!}`, 'beam', p.str('tie'), v3(x, ys[f]!, zTie), v3(x, y, zTie)));
    if (p.bool('braced')) for (const [e, x] of [[0, 0], [1, S]] as const) {
      const z1 = zTie - 400, w = ys[1]!, m = Math.max(1, Math.round((z1 - 350) / w)), bk = b.ids(`BW${e}`, mids(350, z1, m), 'none');
      for (let k = 0; k < m; k++) { const a = 350 + ((z1 - 350) * k) / m + (k ? 160 : 0), c = 350 + ((z1 - 350) * (k + 1)) / m - (k < m - 1 ? 160 : 0); b.cross(`BW${e}.${bk[k]!}`, p.str('brace'), v3(x, 0, a), v3(x, w, c), v3(x, 0, c), v3(x, w, a)); }
    }
    const Y = ys[ys.length - 1]!, h = sh.h / 2 + sp.h, zr = zt(S / 2) + h, ze = zt(0) + h;
    b.surface('roof.L', 'roof', 'גג, שיפוע שמאל', [v3(-200, Y + 150, ze - 200 * sl), v3(-200, -150, ze - 200 * sl), v3(S / 2, -150, zr), v3(S / 2, Y + 150, zr)], v3(-sl, 0, 1));
    b.surface('roof.R', 'roof', 'גג, שיפוע ימין', [v3(S + 200, -150, ze - 200 * sl), v3(S + 200, Y + 150, ze - 200 * sl), v3(S / 2, Y + 150, zr), v3(S / 2, -150, zr)], v3(sl, 0, 1));
    b.axes([0, S], ys, [0, p.num('height')]);
  },
};

/** גגון או סככה זיזית על שורת עמודים */
export const canopy: Generator = {
  key: 'canopy', name: 'גגון / סככת חניה', desc: 'שורת עמודים עם קורה זיזית משופעת, חד-צדדית או דו-צדדית',
  params: [
    { key: 'front', label: 'זיז קדמי', kind: 'm', def: 5000, min: 500, max: 12000, group: 'מידות' },
    { key: 'back', label: 'זיז אחורי', kind: 'm', def: 1000, min: 200, max: 12000, group: 'מידות' },
    { key: 'bays', label: 'מרווחי עמודים', kind: 'spans', def: [5000, 5000], min: 1500, max: 12000, group: 'מידות' },
    { key: 'height', label: 'גובה מעל העמוד', kind: 'm', def: 2800, min: 2000, max: 12000, group: 'מידות' },
    { key: 'slope', label: 'שיפוע לאחור', kind: 'pct', def: 6, min: 1, max: 40, group: 'מידות' },
    { key: 'column', label: 'עמוד', kind: 'profile', def: 'HEB200', families: [...I, ...H], group: 'שלד' },
    { key: 'beam', label: 'קורה זיזית', kind: 'profile', def: 'IPE270', families: [...I, ...H], group: 'שלד' },
    { key: 'purlin', label: 'פטה', kind: 'profile', def: 'C150x50x20x2', families: ['Z', 'C', 'IPE', 'RHS'], group: 'גג וקירות' },
    { key: 'purlinStep', label: 'מרווח פטות', kind: 'm', def: 1200, min: 400, max: 3000, group: 'גג וקירות' },
  ],
  build(b, p) {
    const F = p.num('front'), B = p.num('back'), ys = cum(p.spans('bays')), fk = p.keys('bays'), z0 = p.num('height'), sl = p.num('slope') / 100;
    const bm = p.str('beam'), hb = sec(bm).h, cos = 1 / Math.hypot(1, sl), z = (x: number) => z0 + x * sl;
    const pur = p.str('purlin'), sp = sec(pur), nr = norm(v3(-sl, 0, 1));
    ys.forEach((y, f) => {
      b.el(`C${fk[f]!}`, 'column', p.str('column'), v3(0, y, 0), v3(0, y, z0 - hb / 2 / cos));
      b.el(`R${fk[f]!}`, 'rafter', bm, v3(-B, y, z(-B) - hb / 2 / cos), v3(F, y, z(F) - hb / 2 / cos));
    });
    const px = divide(-B + 60, F - 60, p.num('purlinStep')), pk = b.ids('P', px.map((x) => x + B), 'both');
    px.forEach((x, i) => {
      const c = add(v3(x, 0, z(x)), scale(nr, sp.h / 2));
      b.line(`P${pk[i]!}`, 'purlin', pur, ys.map((y) => v3(c.x, y, c.z)), nr, 250, fk);
    });
    const Y = ys[ys.length - 1]!, h = sp.h;
    b.surface('roof', 'roof', 'גג', [v3(-B - 80, Y + 250, z(-B) + h), v3(-B - 80, -250, z(-B) + h), v3(F + 80, -250, z(F) + h), v3(F + 80, Y + 250, z(F) + h)], nr);
    b.axes([0], ys, [0, z0]);
  },
};

/** גג קשתי ממקטעים ישרים */
export const arch: Generator = {
  key: 'arch', name: 'מבנה קשתי', desc: 'קשתות ממקטעים ישרים מהקרקע או על עמודים, עם פטות',
  params: [
    { key: 'span', label: 'מפתח', kind: 'm', def: 15000, min: 3000, max: 50000, group: 'מידות' },
    { key: 'rise', label: 'גובה הקשת', kind: 'm', def: 5000, min: 600, max: 25000, group: 'מידות' },
    { key: 'column', label: 'גובה עמודים מתחת לקשת', kind: 'm', def: 0, min: 0, max: 12000, group: 'מידות', hint: '0 = הקשת יושבת על הקרקע' },
    { key: 'segs', label: 'מספר מקטעים', kind: 'int', def: 8, min: 4, max: 24, group: 'מידות', hint: 'מעוגל למספר זוגי' },
    { key: 'bays', label: 'מרווחי קשתות', kind: 'spans', def: [5000, 5000, 5000], min: 1500, max: 12000, group: 'מידות' },
    { key: 'rib', label: 'קשת', kind: 'profile', def: 'IPE240', families: [...I, ...H], group: 'שלד' },
    { key: 'col', label: 'עמוד', kind: 'profile', def: 'HEA240', families: [...I, ...H], group: 'שלד', when: (p) => Number(p.column) > 0 },
    { key: 'purlin', label: 'פטה', kind: 'profile', def: 'C150x50x20x2', families: ['Z', 'C', 'IPE', 'RHS'], group: 'גג וקירות' },
  ],
  build(b, p) {
    const S = p.num('span'), R0 = p.num('rise'), n = 2 * Math.round(p.num('segs') / 2), ys = cum(p.spans('bays')), fk = p.keys('bays'), Hc = p.num('column');
    const R = (S * S / 4 + R0 * R0) / (2 * R0), zc = R0 - R, a0 = Math.asin(Math.min(1, S / 2 / R)), ang = R0 > S / 2 ? Math.PI - a0 : a0;
    const pts = Array.from({ length: n + 1 }, (_, i) => { const t = -ang + (2 * ang * i) / n; return v3(S / 2 + R * Math.sin(t), 0, Hc + zc + R * Math.cos(t)); });
    if (Hc < 1) { pts[0] = v3(pts[0]!.x, 0, 0); pts[n] = v3(pts[n]!.x, 0, 0); }
    const sk = b.ids('A', mids(0, 2 * ang * R, n), 'none'), rib = p.str('rib'), sr = sec(rib), pur = p.str('purlin'), sp = sec(pur);
    ys.forEach((y, f) => {
      if (Hc > 0) [pts[0]!, pts[n]!].forEach((q, e) => b.el(`C${fk[f]!}.${e}`, 'column', p.str('col'), v3(q.x, y, 0), v3(q.x, y, q.z)));
      pts.slice(1).forEach((q, i) => b.el(`A${fk[f]!}.${sk[i]!}`, 'rafter', rib, v3(pts[i]!.x, y, pts[i]!.z), v3(q.x, y, q.z)));
    });
    const Y = ys[ys.length - 1]!;
    pts.slice(1).forEach((q, i) => {
      const a = pts[i]!, d = norm(sub(q, a)), nr = v3(-d.z, 0, d.x), L = dist(a, q), off = sr.h / 2 + sp.h / 2, on = Math.max(1, Math.round(L / 1500)), pk = b.ids(`P${sk[i]!}`, mids(0, L, on), 'none');
      for (let k = 0; k < on; k++) { const t = (k + 0.5) / on, c = add(lerp(a, q, t), scale(nr, off)); if (c.z > 300) b.line(`P${sk[i]!}.${pk[k]!}`, 'purlin', pur, ys.map((y) => v3(c.x, y, c.z)), nr, 150, fk); }
      const e = add(a, scale(nr, sr.h / 2 + sp.h)), g = add(q, scale(nr, sr.h / 2 + sp.h)), l = e.z <= g.z;
      const [u, w] = l ? [e, g] : [g, e], A = l ? Y + 150 : -150, B = l ? -150 : Y + 150;
      b.surface(`roof.${sk[i]!}`, 'roof', `קטע גג ${i + 1}`, [v3(u.x, A, u.z), v3(u.x, B, u.z), v3(w.x, B, w.z), v3(w.x, A, w.z)], nr);
    });
    b.axes([0, S], ys, [0, Hc]);
  },
};
