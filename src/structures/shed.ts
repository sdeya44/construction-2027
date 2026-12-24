import { add, cross, norm, scale, v3, type Vec3 } from '../core/vec';
import { freeSide, sec } from '../profiles/sec';
import { between, cum, divide, mids, type Generator } from './kit';

const I = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'] as const, H = ['RHS', 'SHS', 'CHS'] as const;

const cold = (n: unknown) => /^[CZ]\d/.test(String(n));

/** סככה או האנגר: מסגרות פורטל, מפתח אחד או יותר, גג דו-שיפועי או חד-שיפועי */
export const shed: Generator = {
  key: 'shed', name: 'סככה / האנגר', desc: 'מסגרות פורטל במפתח אחד או יותר, עם פטות, קשירות וחזיתות',
  params: [
    { key: 'span', label: 'מפתח', kind: 'm', def: 18000, min: 3000, max: 60000, group: 'מידות' },
    { key: 'nspan', label: 'מספר מפתחים', kind: 'int', def: 1, min: 1, max: 6, group: 'מידות' },
    { key: 'bays', label: 'מרווחי מסגרות', kind: 'spans', def: [6000, 6000, 6000, 6000], min: 1500, max: 12000, group: 'מידות' },
    { key: 'height', label: 'גובה בציר העמוד (פני קורה)', kind: 'm', def: 6000, min: 2200, max: 20000, group: 'מידות' },
    { key: 'roof', label: 'צורת גג', kind: 'select', def: 'gable', options: [{ v: 'gable', label: 'דו-שיפועי' }, { v: 'mono', label: 'חד-שיפועי' }], group: 'מידות' },
    { key: 'slope', label: 'שיפוע', kind: 'pct', def: 10, min: 2, max: 60, group: 'מידות' },
    { key: 'column', label: 'עמוד', kind: 'profile', def: 'HEA240', families: [...I, ...H], group: 'שלד' },
    { key: 'rafter', label: 'קורת גג', kind: 'profile', def: 'IPE330', families: [...I, ...H], group: 'שלד' },
    { key: 'eave', label: 'קורת קשר בראש העמודים', kind: 'profile', def: 'HEA140', families: [...I, ...H], group: 'שלד' },
    { key: 'purlin', label: 'פטת גג', kind: 'profile', def: 'Z200x80x20x2', families: ['Z', 'C', 'IPE', 'RHS'], group: 'גג וקירות' },
    { key: 'purlinStep', label: 'מרווח פטות גג', kind: 'm', def: 1500, min: 400, max: 3000, group: 'גג וקירות' },
    { key: 'girts', label: 'פטות קיר', kind: 'bool', def: true, group: 'גג וקירות' },
    { key: 'girt', label: 'פטת קיר', kind: 'profile', def: 'C150x50x20x2', families: ['C', 'Z', 'RHS'], group: 'גג וקירות', when: (p) => p.girts !== false },
    { key: 'girtStep', label: 'מרווח פטות קיר', kind: 'm', def: 1500, min: 400, max: 3000, group: 'גג וקירות', when: (p) => p.girts !== false },
    { key: 'gable', label: 'עמודי חזית', kind: 'bool', def: true, group: 'גג וקירות' },
    { key: 'post', label: 'עמוד חזית', kind: 'profile', def: 'IPE240', families: [...I, ...H], group: 'גג וקירות', when: (p) => p.gable !== false },
    { key: 'postStep', label: 'מרווח מרבי בין עמודי חזית', kind: 'm', def: 6000, min: 1500, max: 12000, group: 'גג וקירות', when: (p) => p.gable !== false },
    { key: 'over', label: 'בליטת גג בחזיתות', kind: 'mm', def: 150, min: 0, max: 1500, group: 'גג וקירות' },
    { key: 'braced', label: 'קשירות', kind: 'select', def: 'ends', options: [{ v: 'none', label: 'ללא' }, { v: 'first', label: 'מפתח ראשון' }, { v: 'ends', label: 'שני מפתחי הקצה' }], group: 'ייצוב' },
    { key: 'brace', label: 'אלכסון', kind: 'profile', def: 'L70x7', families: ['L', 'RHS', 'SHS', 'CHS'], group: 'ייצוב', when: (p) => p.braced !== 'none' },
    { key: 'strut', label: 'מוט לחיצה בגג', kind: 'profile', def: 'HEA140', families: [...I, ...H], group: 'ייצוב', when: (p) => p.braced !== 'none', hint: 'ממשיך את עמודי החזית אל קשירת הגג' },
    { key: 'fly', label: 'תמיכה לאגף הפנימי בקורת הגג, כל כמה פטות', kind: 'int', def: 0, min: 0, max: 12, group: 'ייצוב', hint: '0: ללא. מוט אלכסוני מהפטה לאגף הפנימי. דורש פטות C או Z וקורה מסוג I', when: (p) => cold(p.purlin ?? 'Z200x80x20x2') },
    { key: 'flyCol', label: 'תמיכה לאגף הפנימי בעמודים, כל כמה פטות קיר', kind: 'int', def: 0, min: 0, max: 12, group: 'ייצוב', hint: '0: ללא. גם בעמודי החזית. המוט מעביר לחיצה לפטת הקיר, ופטה חלשה כמו C150x50 אינה עומדת בה', when: (p) => p.girts !== false && cold(p.girt ?? 'C150x50x20x2') },
    { key: 'flyP', label: 'זוויתן התמיכה', kind: 'profile', def: 'L50x5', families: ['L'], group: 'ייצוב', when: (p) => Number(p.fly) > 0 || Number(p.flyCol) > 0 },
  ],
  build(b, p) {
    const span = p.num('span'), n = p.num('nspan'), ys = cum(p.spans('bays')), fk = p.keys('bays'), Hh = p.num('height'), sl = p.num('slope') / 100;
    const mono = p.str('roof') === 'mono', col = p.str('column'), raf = p.str('rafter');
    const sc = sec(col), sr = sec(raf), cos = 1 / Math.hypot(1, sl), xs = Array.from({ length: n + 1 }, (_, i) => i * span);
    // פני עליון של קורת הגג כפונקציה של x
    const top = (x: number): number => {
      if (mono) return Hh + x * sl;
      const u = ((x % span) + span) % span;
      return Hh + (x >= n * span - 1e-6 ? 0 : Math.min(u, span - u) * sl);
    };
    const drop = sr.h / 2 / cos;
    const planes: { key: string; name: string; a: number; b: number }[] = mono
      ? [{ key: 'S', name: 'שיפוע', a: 0, b: n * span }]
      : xs.slice(0, -1).flatMap((x, i) => [{ key: `L${i}`, name: n > 1 ? `שיפוע שמאל ${i + 1}` : 'שיפוע שמאל', a: x, b: x + span / 2 }, { key: `R${i}`, name: n > 1 ? `שיפוע ימין ${i + 1}` : 'שיפוע ימין', a: x + span, b: x + span / 2 }]);

    ys.forEach((y, f) => {
      xs.forEach((x, i) => b.el(`F${fk[f]!}.C${i}`, 'column', col, v3(x, y, 0), v3(x, y, top(x) - drop)));
      if (mono) xs.slice(0, -1).forEach((x, i) => b.el(`F${fk[f]!}.R${i}`, 'rafter', raf, v3(x, y, top(x) - drop), v3(x + span, y, top(x + span) - drop)));
      else planes.forEach((q) => b.el(`F${fk[f]!}.R${q.key}`, 'rafter', raf, v3(q.a, y, top(q.a) - drop), v3(q.b, y, Hh + (span / 2) * sl - drop)));
    });

    // מוט תמיכה לאגף הפנימי: מגוף הפטה אל הפינה שבין הגוף לאגף הפנימי של הנושא, ב-45 מעלות. באותו צד של גוף הפטה שבו עומדת התושבת.
    // at: ציר הנושא מול הפטה. n: מהנושא אל הפטה. T: כיוון הפטה. to: הצד שאליו המוט פונה
    const flyP = p.str('flyP'), sf = sec(flyP), late: (() => void)[] = [], struts: { f: number; at: Vec3 }[] = [], fly = (key: string, at: Vec3, n: Vec3, T: Vec3, to: 1 | -1, main: string, pur: string) => {
      const M = sec(main), Q = sec(pur); if (!M.isI || !Q.cold || !sf.angle) return;
      const w = freeSide(pur, 1), u = cross(n, T), m = scale(u, w.side), k = (25 + sf.h / 2) / Math.SQRT2 + 6, up = M.h - M.tf - k + Q.h / 2;
      const low = add(at, add(scale(n, k + M.tf - M.h / 2), add(scale(T, to * (M.tw / 2 + k)), scale(u, w.web + w.side * (w.t / 2 + sf.b / 2))))), high = add(low, add(scale(n, up), scale(T, to * up)));
      b.el(key, 'fly', flyP, high, low, cross(norm(add(scale(n, -1), scale(T, -to))), m));
    };
    /** מוט לחיצה שמגיע לקורה באותו מקום תופס את המקום ומחזיק את הקורה בעצמו */
    const taken = (bay: number, at: Vec3) => struts.some((q) => q.f === bay && Math.hypot(q.at.x - at.x, q.at.z - at.z) < 180);
    /** הצד שאליו פונה המוט: לתוך המבנה, ולמפתח בלי קשירה כשאפשר */
    const tied = p.str('braced') === 'none' ? [] : p.str('braced') === 'first' ? [0] : [0, ys.length - 2], side = (f: number): 1 | -1 => (f === ys.length - 1 || (f > 0 && tied.includes(f) && !tied.includes(f - 1)) ? -1 : 1);

    // קורות קשר בראש העמודים
    xs.forEach((x, i) => ys.slice(0, -1).forEach((y, f) => {
      const z = top(x) - drop;
      b.el(`E${i}.${fk[f]!}`, 'beam', p.str('eave'), v3(x, y, z), v3(x, ys[f + 1]!, z));
    }));

    // פטות גג
    const pur = p.str('purlin'), sp = sec(pur), over = p.num('over');
    for (const q of planes) {
      const dir = Math.sign(q.b - q.a), nrm = norm(v3(-dir * sl, 0, 1));
      // הפטה הראשונה על קורת הגג עצמה, אחרי פלטת הקצה שבפני העמוד
      const x0 = q.a + dir * (sc.h / 2 + 100), x1 = q.b - dir * (mono ? sc.h / 2 + 100 : 160);
      const px = divide(x0, x1, p.num('purlinStep') * cos), pk = b.ids(`P${q.key}`, px.map((x) => Math.abs(x - q.a)), 'both');
      px.forEach((x, k) => {
        const c = add(v3(x, 0, Hh + Math.abs(x - q.a) * sl), scale(nrm, sp.h / 2));
        b.line(`P${q.key}.${pk[k]!}`, 'purlin', pur, ys.map((y) => v3(c.x, y, c.z)), nrm, over, fk);
        // נספר מהרכס: שם האגף הפנימי לחוץ ביותר בעילוי. הפטה שליד העמוד צמודה לברך ואינה נספרת
        const n = p.num('fly'); if (n && k && (px.length - 1 - k) % n === 0) late.push(() => ys.forEach((y, f) => {
          const at = add(v3(c.x, y, c.z), scale(nrm, -(sp.h + sr.h) / 2)), to = [side(f), -side(f) as 1 | -1].find((s) => (s > 0 ? f < ys.length - 1 : f > 0) && !taken(s > 0 ? f : f - 1, at)); if (to) fly(`FB${q.key}.${pk[k]!}.${fk[f]!}`, at, nrm, v3(0, 1, 0), to, raf, pur);
        }));
      });
    }

    // עמודי חזית
    const last = ys.length - 1, W = n * span, sg = sec(p.str('girt')), posts: number[] = []; let gk: string[] = [];
    if (p.bool('gable')) {
      const ps = sec(p.str('post'));
      xs.slice(0, -1).forEach((x) => posts.push(...divide(x, x + span, p.num('postStep')).slice(1, -1)));
      gk = b.ids('G', posts, 'none');
      for (const [e, y, out] of [[0, 0, -1], [1, ys[last]!, 1]] as const) {
        const yc = y + out * (sc.b / 2 - ps.h / 2);
        posts.forEach((x, i) => b.el(`G${e}.C${gk[i]!}`, 'column', p.str('post'), v3(x, yc, 0), v3(x, yc, top(x) - drop), v3(0, 1, 0)));
      }
    }
    // פטות קיר
    if (p.bool('girts')) {
      const nf = p.num('flyCol'), step = p.num('girtStep'), g = p.str('girt'), zMax = Math.max(...xs.map(top), mono ? 0 : Hh + (span / 2) * sl);
      const levels = (lim: number) => { const l: number[] = []; for (let z = Math.min(step, 1200); z < lim; z += step) l.push(z); return l; };
      for (const [e, x, out] of [[0, 0, -1], [1, W, 1]] as const) {
        const xf = x + out * (sc.h / 2 + sg.h / 2);
        const zs = levels(top(x) - drop - sr.h / 2 - 150), wk = b.ids(`W${e}`, zs, 'start');
        zs.forEach((z, k) => {
          b.line(`W${e}.${wk[k]!}`, 'girt', g, ys.map((y) => v3(xf, y, z)), v3(out, 0, 0), over, fk);
          if (nf && (k + 1) % nf === 0) ys.forEach((y, f) => fly(`FC${e}.${wk[k]!}.${fk[f]!}`, v3(x, y, z), v3(out, 0, 0), v3(0, 1, 0), side(f), col, g));
        });
      }
      if (p.bool('gable')) for (const [e, y, out] of [[0, 0, -1], [1, ys[last]!, 1]] as const) {
        const yf = y + out * (sc.b / 2 + sg.h / 2), sup = [...xs, ...posts].sort((a, c) => a - c);
        const zs = levels(zMax), hk = b.ids(`H${e}`, zs, 'start');
        zs.forEach((z, k) => {
          // רק בין סמכים שמגיעים לגובה הזה
          let run: Vec3[] = []; const runs: Vec3[][] = [];
          const flush = () => { if (run.length > 1) runs.push(run); run = []; };
          for (const x of sup) { if (top(x) - drop - sr.h / 2 > z + sg.b) run.push(v3(x, yf, z)); else flush(); }
          flush();
          const rk = b.ids(`H${e}.${hk[k]!}:r`, runs.map((l) => (l[0]!.x + l[l.length - 1]!.x) / 2), 'none');
          runs.forEach((l, r) => {
            b.line(`H${e}.${hk[k]!}.${rk[r]!}`, 'girt', g, l, v3(0, out, 0), 60);
            if (nf && (k + 1) % nf === 0) l.forEach((c, i) => { const n = posts.indexOf(c.x); if (n >= 0) fly(`FP${e}.${hk[k]!}.${gk[n]!}`, v3(c.x, y + out * (sc.b / 2 - sec(p.str('post')).h / 2), z), v3(0, out, 0), v3(1, 0, 0), i < l.length - 1 ? 1 : -1, p.str('post'), g); });
          });
        });
      }
    }
    // קשירות: קיר בין עמודים חיצוניים, וגג בין קורות
    const br = p.str('braced');
    if (br !== 'none') {
      const bays = [...new Set(br === 'first' ? [0] : [0, last - 1])], prof = p.str('brace');
      for (const f of bays) {
        const y0 = ys[f]!, y1 = ys[f + 1]!;
        for (const [i, x] of [[0, 0], [n, W]] as const) {
          const z0 = 350, z1 = top(x) - drop - sr.h / 2 - 350;
          const m = Math.max(1, Math.round((z1 - z0) / (y1 - y0))), bk = b.ids(`BW${i}.${fk[f]!}`, mids(z0, z1, m), 'none');
          for (let k = 0; k < m; k++) {
            const a = z0 + ((z1 - z0) * k) / m + (k ? 160 : 0), c = z0 + ((z1 - z0) * (k + 1)) / m - (k < m - 1 ? 160 : 0);
            b.cross(`BW${i}.${fk[f]!}.${bk[k]!}`, prof, v3(x, y0, a), v3(x, y1, c), v3(x, y0, c), v3(x, y1, a));
          }
        }
      }
      // קשירת גג: צומת בכל עמוד חזית, כדי שהרוח על החזית תעבור ישר לקשירה ולא תכופף ותפתל את קורת הגג
      const strut = p.str('strut'), far = br === 'first' ? ys.slice(1).map((_, f) => f) : bays;
      for (const q of planes) {
        const dir = Math.sign(q.b - q.a), z = (x: number) => Hh + Math.abs(x - q.a) * sl - drop, w = Math.min(...bays.map((f) => ys[f + 1]! - ys[f]!));
        const s0 = sc.h / 2 + 550, s1 = Math.abs(q.b - q.a) - 550, at: number[] = [s0];
        for (const x of posts.map((x) => (x - q.a) * dir).filter((x) => x > s0 && x < s1).sort((c, d) => c - d)) if (x - at[at.length - 1]! >= 1800) at.push(x);
        // עמוד קרוב לרכס מחליף את צומת הרכס
        if (s1 - at[at.length - 1]! >= 1800 || at.length === 1) at.push(s1);
        // בין הצמתים, תאים קרובים לריבוע
        const nodes = at.flatMap((c, i) => (i ? divide(at[i - 1]!, c, w * 1.5).slice(1) : [c])), nk = b.ids(`N${q.key}`, nodes, 'both'), bk = b.ids(`BR${q.key}`, between(nodes), 'none');
        for (const f of bays) nodes.slice(1).forEach((c, k) => {
          const y0 = ys[f]!, y1 = ys[f + 1]!, u = q.a + dir * (nodes[k]! + (k ? 200 : 0)), v = q.a + dir * (c - 200);
          b.cross(`BR${q.key}.${fk[f]!}.${bk[k]!}`, prof, v3(u, y0, z(u)), v3(v, y1, z(v)), v3(v, y0, z(v)), v3(u, y1, z(u)));
        });
        // מוט לחיצה בכל צומת. בצומת הנמוך זו קורת הקשר שבראש העמודים.
        for (const f of far) nodes.slice(1).forEach((c, k) => { const x = q.a + dir * c; struts.push({ f, at: v3(x, 0, z(x)) }); b.el(`ST${q.key}.${nk[k + 1]!}.${fk[f]!}`, 'beam', strut, v3(x, ys[f]!, z(x)), v3(x, ys[f + 1]!, z(x))); });
      }
    }

    late.forEach((g) => g());

    // מעטפת
    const ph = sp.h, yA = -over, yB = ys[last]! + over, wx = sc.h / 2 + (p.bool('girts') ? sg.h : 0);
    for (const q of planes) {
      const dir = Math.sign(q.b - q.a), edge = (mono || q.a === 0 || q.a === W) ? wx + 60 : 0;
      const nrm = norm(v3(-dir * sl, 0, 1)), at = (x: number, y: number) => add(v3(x, y, Hh + (x - q.a) * dir * sl), scale(nrm, ph));
      const xl = q.a - dir * edge, xh = q.b + (mono ? wx + 60 : 0);
      const lo: [Vec3, Vec3] = dir > 0 ? [at(xl, yB), at(xl, yA)] : [at(xl, yA), at(xl, yB)];
      const hi: [Vec3, Vec3] = dir > 0 ? [at(xh, yA), at(xh, yB)] : [at(xh, yB), at(xh, yA)];
      b.surface(`roof.${q.key}`, 'roof', `גג, ${q.name}`, [...lo, ...hi], nrm);
    }
    const zt = (x: number) => top(x) + ph / cos, wy = sc.b / 2 + (p.bool('girts') ? sg.h : 0);
    const x0 = -wx, x1 = W + wx, y0 = -wy, y1 = ys[last]! + wy;
    b.surface('wall.L', 'wall', 'קיר שמאל', [v3(x0, y1, 0), v3(x0, y0, 0), v3(x0, y0, zt(0) - wx * sl), v3(x0, y1, zt(0) - wx * sl)], v3(-1, 0, 0));
    b.surface('wall.R', 'wall', 'קיר ימין', [v3(x1, y0, 0), v3(x1, y1, 0), v3(x1, y1, zt(W) + (mono ? wx : -wx) * sl), v3(x1, y0, zt(W) + (mono ? wx : -wx) * sl)], v3(1, 0, 0));
    const prof = mono ? [0, W] : xs.flatMap((x, i) => (i < n ? [x, x + span / 2] : [x]));
    const ridge = [...prof].reverse().map((x) => ({ x, z: mono ? zt(x) : Hh + (Math.round((x % span) / (span / 2)) % 2 ? (span / 2) * sl : 0) + ph / cos }));
    b.surface('wall.F', 'wall', 'חזית קדמית', [v3(0, y0, 0), v3(W, y0, 0), ...ridge.map((q) => v3(q.x, y0, q.z))], v3(0, -1, 0));
    b.surface('wall.B', 'wall', 'חזית אחורית', [v3(W, y1, 0), v3(0, y1, 0), ...[...ridge].reverse().map((q) => v3(q.x, y1, q.z))], v3(0, 1, 0));
    b.axes(xs, ys, [0, Hh]);
  },
};
