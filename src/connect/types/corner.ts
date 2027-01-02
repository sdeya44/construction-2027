import { add, dot, scale, sub, type Vec3 } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import type { ConnParams } from '../../model/types';
import { hull, rect, type JointBuilder, type PlateRef, type Pt } from '../builder';
import { bolt, edge, holeD, mm, pitch, rows, thick, throat, up5, type CheckCtx, type ConnType, type P } from '../conntype';
import { faceOf, view, type Site } from '../site';
import { braceDefaults, braceSide, geo as flat, lapped, planeFit } from './braces';
import { supportFace } from './fin';

/*
 * פלטת קשר בפינה: מרותכת גם לנושא וגם לאלמנט השני שנפגש איתו.
 *
 * חלוקת הכוח (EN 1993-1-8 2.5: כל חלוקה שנמצאת בשיווי משקל ושכל רכיב עומד בה): הרכיב שלאורך כל אלמנט עובר בריתוך שלאורכו, כגזירה.
 * הגזירה פועלת בפאה ולא בציר, ולכן כל ריתוך נושא גם מומנט: הכוח שלו כפול המרחק מהפאה לציר. כך כל אלמנט מקבל כוח צירי בלבד,
 * כמו במודל האנליזה, והמחבר שבין הקורה לעמוד אינו מקבל גזירה נוספת.
 *
 * צירים: X החוצה מפאת הנושא, W לאורך הנושא, בכיוון שאליו הולך האלכסון. הראשית היא מפגש ציר האלכסון עם פאת הנושא.
 */
function geo(s: Site, p: P) {
  const q = flat(s, p), m = view(s.mate!), sg = Math.sign(q.s) || 1, W = scale(q.Y, sg), sn = Math.abs(q.s), c = q.c, f = faceOf(s.mate!, W);
  const ym = dot(sub(m.m.start, q.j.O), W), yb = ym + f.off, half = q.lap ? q.half : Math.max(q.e, q.rod ? q.S.h : q.S.h / 2 + 10);
  // קצה האלכסון או הלשון: הפינה הקרובה רחוקה gap משתי הפאות. הפאה הקרובה קובעת
  const fromMain = (q.gp + half * sn) / c, fromMate = (yb + q.gp + half * c) / sn, s0 = Math.max(fromMain, fromMate), s2 = s0 + 2 * q.e + (q.n - 1) * q.pt, off = q.lap ? dot(q.j.s.f.v, add(scale(q.X, -q.s), scale(q.Y, q.c))) * q.g : 0;
  const lb = p.n('lb'), lc = p.n('lc'), k = p.n('q'), Lx: Vec3 = add(scale(q.X, -sn), scale(W, c)), hg = q.lap ? Math.max(q.e, 1.3 * holeD(q.d)) : half, o2 = off * sg;
  // הזזה של ציר האלכסון ממפגש שני הצירים
  const ec = q.j.face.off, ecc = Math.abs(-ec * sn - ym * c), byMain = fromMain > fromMate;
  return { ...q, m, f, W, sn, ym, yb, half, s0, s2, lb, lc, k, Lx, hg, o2, ec, eb: f.off, ecc, byMain };
}
type Geo = ReturnType<typeof geo>;
const at = (q: Geo, s: number, l: number): Pt => [s * q.c - l * q.sn, s * q.sn + l * q.c];
function outline(q: Geo): Pt[] {
  const strip = [at(q, q.s0, q.o2 - q.hg), at(q, q.s0, q.o2 + q.hg), at(q, q.s2, q.o2 - q.hg), at(q, q.s2, q.o2 + q.hg)], c = hull([[0, q.yb], [q.lb, q.yb], [0, q.yb + q.lc], ...strip]), i = c.findIndex((x) => Math.hypot(x[0], x[1] - q.yb) < 0.01);
  if (i < 0 || !(q.k > 0)) return c; const next = c[(i + 1) % c.length]!, a: Pt = [q.k, q.yb], b: Pt = [0, q.yb + q.k]; return [...c.slice(0, i), ...(Math.abs(next[1] - q.yb) < 0.01 ? [b, a] : [a, b]), ...c.slice(i + 1)];
}
function gusset(b: JointBuilder, q: Geo, o: Vec3, a: number): PlateRef {
  if (q.lb < q.k + 40 || q.lc < q.k + 40) throw new Error('הפלטה קצרה מדי לריתוך לאורך אחד האלמנטים');
  const pl = b.plate({ key: 'g', desc: 'פלטת קשר פינתית', o, x: q.X, y: q.W, t: q.t, contour: outline(q) }), s = b.site;
  b.weld(s.main!.id, pl.id, a, b.at(pl, 0, q.yb + q.k), b.at(pl, 0, q.yb + q.lc), 2 * (q.lc - q.k)); b.weld(s.mate!.id, pl.id, a, b.at(pl, q.k, q.yb), b.at(pl, q.lb, q.yb), 2 * (q.lb - q.k)); return pl;
}
const defaults = (s: Site): ConnParams => {
  const d = braceDefaults(s), p = { ...d, gap: 20, q: 25, lb: 200, lc: 200 }, q = geo(s, { n: (k: string) => Number((p as ConnParams)[k]) } as P), ends = [at(q, q.s2, q.o2 - q.hg), at(q, q.s2, q.o2 + q.hg)];
  // האורך על כל אלמנט מגיע עד קצה אזור הברגים
  return { ...p, lb: Math.max(100, up5(Math.max(...ends.map((x) => x[0])))), lc: Math.max(100, up5(Math.max(...ends.map((x) => x[1])) - q.yb)) };
};
function fit(s: Site): string | null {
  if (!s.mate) return 'האלכסון לא מגיע לפינה בין שני אלמנטים ניצבים'; const why = planeFit(s); if (why) return why;
  const q = flat(s, { n: () => 20 } as unknown as P); if (Math.abs(q.s) < 0.2 || q.c < 0.2) return 'הזווית חדה מדי לפלטה פינתית'; const m = view(s.mate), W = scale(q.Y, Math.sign(q.s)), f = faceOf(s.mate, W);
  if (f.kind === 'round' || q.j.face.kind === 'round') return 'אחד האלמנטים הוא צינור עגול'; if (dot(f.N, W) < 0.999) return 'שני האלמנטים של הפינה אינם ניצבים';
  // הפלטה יושבת על פס האגף ולא באוויר
  const S = q.S, off = Math.abs(dot(sub(q.j.O, m.m.start), q.nv)), /** הפלטה צמודה לגב הזוויתן, או ללשון מהצד של הציר */ plate = Math.max(0, off - (lapped(S) ? S.b / 2 + 5 : 10)), wide = (f.kind === 'flange' ? m.s.b : m.s.h) / 2 - 8; return plate > wide ? `האלכסון מוסט ${off.toFixed(0)} מ"מ מציר האלמנט השני, והפלטה לא נשענת עליו` : null;
}
const more = [mm('gap', 'מרווח מהקורה ומהעמוד', 10, 300), mm('lb', 'אורך הפלטה על האלמנט השני', 60, 1200), mm('lc', 'אורך הפלטה על הנושא', 60, 1200), mm('q', 'קיטום הפינה', 0, 80)];
const lines: ConnType['lines'] = (s, p) => {
  const q = geo(s, p), pt = ([x, y]: Pt): Vec3 => add(q.j.O, add(scale(q.X, x), scale(q.W, y))), near = at(q, q.s0, (q.lap ? 0 : 0) + (q.byMain ? q.half : -q.half)), foot: Pt = q.byMain ? [0, near[1]] : [near[0], q.yb];
  return [{ key: 'gap', a: pt(foot), b: pt(near), out: q.byMain ? q.W : q.X, group: 'cut' }, { key: 'lb', a: pt([0, q.yb]), b: pt([q.lb, q.yb]), out: scale(q.W, -1), group: 'plate' }, { key: 'lc', a: pt([0, q.yb]), b: pt([0, q.yb + q.lc]), out: scale(q.X, -1), group: 'plate' }, { key: 'q', a: pt([0, q.yb]), b: pt([q.k, q.yb]), out: q.W, group: 'plate' }];
};

/** שיווי המשקל של הפלטה. הכוח באלכסון חיובי; סימנו אינו משנה את גודל הכוחות בריתוכים */
export function split(q: Pick<Geo, 'c' | 'sn' | 'yb' | 'ec' | 'eb'>, F: number) {
  const H = F * q.c, V = F * q.sn, Mc = V * q.ec, Mb = H * q.yb + V * q.ec; return { /** גזירה ומומנט בריתוך לנושא */ V, Mc, /** ובריתוך לאלמנט השני */ H, Mb: Math.abs(Mb), /** מה שנשאר לאלמנט השני כשהצירים לא נפגשים */ rest: Math.abs(H * q.eb - Mb) };
}
function check(ctx: CheckCtx, kind: 'lap' | 'tongue') {
  const { site, p, loads, steel } = ctx, r = new Report(), q = geo(site, p), mp = C.steel(steel, q.t), a = p.n('a');
  // האורך החופשי: מכניסת הציר לפלטה ועד הבורג הראשון
  const enter = Math.max(0, q.yb / q.sn); if (!braceSide(r, { ...q }, ctx, kind, q.s0 + q.e - enter)) return r.done();
  const F = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3, w = split(q, F), fw = 2 * a * C.fvw(mp);
  for (const [name, T, M, L0, wall] of [['לנושא', w.V, w.Mc, q.lc - q.k, 'main'], ['לאלמנט השני', w.H, w.Mb, q.lb - q.k, 'mate']] as const) {
    // 4.5.1(1): האורך היעיל קצר בגרון בכל קצה
    const L = Math.max(1, L0 - 2 * a), sig = (6 * M) / L ** 2, tau = T / L; r.add(`ריתוך הפלטה ${name}`, Math.hypot(sig, tau) / fw, 1, 'EN 1993-1-8 2.5, 4.5.3.3', '', `גזירה ${(T / 1e3).toFixed(1)} kN ומומנט ${(M / 1e6).toFixed(2)} kNm`);
    r.add(`פלטת הקשר ליד הריתוך ${name}`, Math.sqrt(((6 * M) / (q.t * L0 ** 2)) ** 2 + 3 * (T / (q.t * L0)) ** 2), mp.fy / C.GAMMA.M0, 'EN 1993-1-1 6.2.1(5)', '');
    // המומנט הוא צמד כוחות ניצבים לפאה, על חצי האורך כל אחד
    const face = wall === 'main' ? q.j : { ...q.j, m: q.m, face: q.f }; supportFace(r, face, { t: q.t, H: L0 / 2, N: (2 * M) / L0, steel });
  }
  const lean = Math.max(0, Math.abs(dot(sub(q.j.O, q.m.m.start), q.nv)) - (kind === 'lap' ? q.S.b / 2 + q.t / 2 : q.rod ? 0 : q.t)); if (lean > q.m.s.tw / 2 + q.t / 2) r.open(`הפלטה מוסטת ${lean.toFixed(0)} מ"מ מגוף האלמנט השני: כיפוף האגף שלו לא נבדק`);
  if (view(site.sec).s.angle) r.open('קריסת האלכסון עצמו והמומנט מאקסצנטריות הרגל');
  if (loads.V === undefined) r.open('המחבר שבין הקורה לעמוד מקבל גם את הרכיב הצירי של האלכסון. עם כוחות מהאנליזה הוא נבדק שם, ובהזנה ידנית יש להוסיף אותו');
  const out = r.done(); // צירים שלא נפגשים יוצרים מומנט באלמנט, והוא אינו באנליזה
  return q.ecc > 5 && w.rest ? { ...out, status: out.status === 'fail' ? ('fail' as const) : ('none' as const), uncovered: [`מומנט ${(w.rest / 1e6).toFixed(2)} kNm באלמנט השני, כי הצירים מוסטים ${q.ecc.toFixed(0)} מ"מ`] } : out;
}

export const cornerBolt: ConnType = {
  key: 'cornerBolt', corner: true, carries: 'TC', name: 'פלטה פינתית מוברגת', desc: 'פלטה אחת מרותכת לעמוד ולקורה. הזוויתן מוברג אליה.', families: ['brace'],
  params: [bolt, rows(1, 8), pitch, edge, thick(), ...more, throat], defaults, lines, fits: (s) => (!lapped(view(s.sec).s) ? 'מיועד לזוויתן או לפרופיל U' : view(s.sec).s.h < 40 ? 'הרגל קטנה מדי לבורג M12' : fit(s)),
  build(b, p) {
    const q = geo(b.site, p), { j, S, d, t, e, n, pt, s0 } = q, f = j.s.f, D = j.dir, r = sub(j.s.m.start, j.O), back = -S.b / 2, o = add(j.O, scale(f.u, back - t / 2 + dot(sub(r, scale(D, dot(r, D))), f.u))), pl = gusset(b, q, o, p.n('a'));
    for (let i = 0; i < n; i++) b.bolt(`B${i + 1}`, add(add(add(o, scale(D, s0 + e + i * pt)), scale(q.Lx, q.o2)), scale(f.u, -t / 2)), f.u, d, t + S.tw, [pl.id, j.s.m.id]);
    b.cut(j.s.m, b.site.end, add(j.O, scale(D, s0)), D);
  },
  check: (c) => check(c, 'lap'),
};
export const cornerTongue: ConnType = {
  key: 'cornerTongue', corner: true, carries: 'TC', name: 'לשון ופלטה פינתית', desc: 'פלטה אחת מרותכת לעמוד ולקורה. לשון בחריץ בצינור מוברגת אליה.', families: ['brace'],
  params: [bolt, rows(1, 6), pitch, edge, thick(), ...more, mm('Lw', 'אורך הלשון בתוך הצינור', 40, 600), throat], defaults, lines, fits: (s) => { const S = view(s.sec).s; return S.hollow || S.p.family === 'RD' ? fit(s) : 'מיועד לצינור או למוט עגול'; },
  build(b, p) {
    const q = geo(b.site, p), { j, S, d, t, e, n, pt, rod, s0, s2, half } = q, D = j.dir, a = p.n('a'), Lw = p.n('Lw'), sT = s2 + 10;
    const sd = dot(sub(b.site.p, j.O), q.nv) > 1 ? 1 : -1, nv = scale(q.nv, -sd), oT = add(j.O, scale(nv, rod ? -(S.h / 2 + t / 2) : 0)), tg = b.plate({ key: 't', desc: 'לשון', o: oT, x: D, y: q.Lx, t, contour: rect(s0, -half, sT + Lw, half) }), pl = gusset(b, q, add(oT, scale(nv, -t)), a);
    for (let i = 0; i < n; i++) b.bolt(`B${i + 1}`, add(add(oT, scale(D, s0 + e + i * pt)), scale(nv, t / 2)), scale(nv, -1), d, 2 * t, [tg.id, pl.id]);
    b.cut(j.s.m, b.site.end, add(j.O, scale(D, sT)), D); if (!rod) b.slots.push({ memberId: j.s.m.id, p: add(j.O, scale(D, sT)), axis: D, nrm: q.nv, L: Lw, w: t + 2 });
    b.weld(j.s.m.id, tg.id, a, b.at(tg, sT, 0), b.at(tg, sT + Lw, 0), (rod ? 2 : 4) * Lw); if (!rod) b.notes.push('קצה הצינור נאטם אחרי הריתוך, או נקדח לניקוז לפני גלוון');
  },
  check: (c) => check(c, 'tongue'),
};
