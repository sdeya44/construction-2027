import { add, cross, dot, norm, scale, sub, type Vec3 } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import type { ConnParams } from '../../model/types';
import { down5, hull, rect, type JointBuilder, type PlateRef, type Pt } from '../builder';
import { bolt, edge, edgeFor, faceJoint, holeD, mm, P, pitch, pitchFor, rows, thick, throat, up5, type CheckCtx, type ConnType } from '../conntype';
import { clearWeb } from '../../profiles/sec';
import { faceOf, view, type Site } from '../site';
import { supportFace } from './fin';

/**
 * פלטת קשר: מישור הפלטה מכיל את ציר האלכסון, והמתאר הוא המעטפת של קו הריתוך ואזור הברגים.
 * n = ניצב לפלטה; X = החוצה מהפאה; Y = לאורך הנושא.
 */
export interface Gus { nv: Vec3; X: Vec3; Y: Vec3; j: ReturnType<typeof faceJoint>; /** זווית האלכסון במישור הפלטה */ c: number; s: number; w: number }
export function plane(s: Site): Gus {
  const j = faceJoint(s), S = j.s.s, f = j.s.f;
  let n: Vec3;
  if (S.angle || (S.open && !S.isI)) n = f.u; // הרגל או הגוף צמודים לפלטה
  else { n = cross(j.face.N, j.dir); if (s.family === 'beamColumn' || s.family === 'beamBeam') n = f.u; else if (Math.hypot(n.x, n.y, n.z) < 0.15) n = cross(j.face.N, j.m.f.ex); n = norm(n); }
  const X = norm(sub(j.face.N, scale(n, dot(j.face.N, n)))), Y = cross(n, X);
  const c = dot(j.dir, X), sn = dot(j.dir, Y);
  // קו הברגים בזוויתן: על הרגל המחוברת, מעט מתחת לאמצע
  const w = S.h / 2;
  return { nv: n, X, Y, j, c, s: sn, w };
}
const gaugeOf = (S: { h: number; angle: boolean }) => (S.angle ? down5(0.56 * S.h) - S.h / 2 : 0);
export const lapped = (S: { angle: boolean; open: boolean; isI: boolean }) => S.angle || (S.open && !S.isI);

export const geo = (s: Site, p: P) => {
  const q = plane(s), S = q.j.s.s, d = p.n('d'), t = p.n('t'), e = p.n('e'), n = p.n('rows'), pt = p.n('p'), gp = p.n('gap');
  const lap = lapped(S), rod = S.p.family === 'RD', half = lap ? S.h / 2 : Math.max(S.round ? S.h / 2 : S.h / 2, e);
  // קצה האלכסון ניצב לצירו; הפינה הקרובה במרחק gap מהפאה
  const s0 = (gp + half * Math.abs(q.s)) / Math.max(0.2, q.c);
  const g = gaugeOf(S), wt = lap ? 0 : S.hollow || rod ? 2 * e : S.h;
  return { ...q, S, d, t, e, n, pt, gp, lap, rod, half, s0, g, wt };
};
/** חצי הרוחב שיש לפלטה: בין רדיוסי השורש של גוף נושא, או בחלק השטוח של דופן צינור */
function roomFor(q: ReturnType<typeof plane>): { web: number; half: number } {
  const M0 = q.j.m.s, along = Math.abs(dot(q.Y, q.j.m.f.v)) > 0.7, web = along && q.j.face.kind === 'web' ? clearWeb(M0) / 2 - 2 : along && q.j.face.kind === 'side' && M0.hollow ? M0.h / 2 - 1.5 * M0.tw : Infinity;
  return { web, half: web - Math.abs(q.j.ym) };
}
/** המתאר: מעטפת של רצועת הברגים ושל קו המגע עם הנושא */
function contour(q: ReturnType<typeof geo>, s1: number, s2: number, off: number, half0: number): { c: Pt[]; y0: number; y1: number } {
  // מול גוף של קורה נושאת: הפלטה נשארת בין רדיוסי השורש
  // על דופן של צינור נושא: הפלטה נשארת בחלק השטוח של הדופן
  const { web, half: free } = roomFor(q), half = Math.min(half0, Math.max(20, free));
  const D: Pt = [q.c, q.s], L: Pt = [-q.s, q.c], at = (s: number, l: number): Pt => [s * D[0] + l * L[0], s * D[1] + l * L[1]];
  const strip = [at(s1, off - half), at(s1, off + half), at(s2, off - half), at(s2, off + half)];
  const yEnd = at(s2, off)[1], sg = Math.sign(yEnd) || 1, near = Math.max(half, 40);
  let y0 = Math.abs(q.s) < 0.05 ? off - near * 1.3 : sg > 0 ? -near * 0.9 : yEnd * 0.75, y1 = Math.abs(q.s) < 0.05 ? off + near * 1.3 : sg > 0 ? yEnd * 0.75 : near * 0.9;
  if (y1 - y0 < 100) { const m = (y0 + y1) / 2; y0 = m - 50; y1 = m + 50; }
  // קו הריתוך נשאר על הנושא גם בקצהו
  const k = dot(q.Y, q.j.m.f.ex), M = Math.hypot(...(Object.values(sub(q.j.m.m.end, q.j.m.m.start)) as [number, number, number]));
  if (Math.abs(k) > 0.8) { const t0 = dot(sub(q.j.O, q.j.m.m.start), q.j.m.f.ex), a = (10 - t0) / k, b = (M - 10 - t0) / k; y0 = Math.max(y0, Math.min(a, b)); y1 = Math.min(y1, Math.max(a, b)); }
  if (Number.isFinite(web)) { /* הציר במקום הצומת: בנושא משופע תחילת האלמנט נמצאת בגובה אחר */ const ex = q.j.m.f.ex, yc = dot(add(sub(q.j.m.m.start, q.j.O), scale(ex, dot(sub(q.j.O, q.j.m.m.start), ex))), q.Y); y0 = Math.max(y0, yc - web); y1 = Math.min(y1, yc + web); }
  return { c: hull([[0, y0], [0, y1], ...strip]), y0, y1 };
}
function gusset(b: JointBuilder, q: ReturnType<typeof geo>, o: Vec3, s1: number, s2: number, off: number, half: number, a: number): PlateRef {
  const k = contour(q, s1, s2, off, half);
  const pl = b.plate({ key: 'g', desc: 'פלטת קשר', o, x: q.X, y: q.Y, t: q.t, contour: k.c });
  b.weld(q.j.m.m.id, pl.id, a, b.at(pl, 0, k.y0), b.at(pl, 0, k.y1), 2 * (k.y1 - k.y0));
  return pl;
}
export const braceDefaults = (s: Site): ConnParams => {
  const S = view(s.sec).s, d = lapped(S) ? (S.h < 60 ? 12 : S.h < 90 ? 16 : S.h < 150 ? 20 : 24) : S.h < 70 ? 16 : S.h < 140 ? 20 : 24;
  const t = lapped(S) ? 10 : Math.max(10, up5(S.tw * 2)), e = Math.max(edgeFor(d), lapped(S) ? 0 : 30);
  return { d, rows: 2, p: pitchFor(d), e, t, gap: beamGap(s), a: Math.max(3, Math.ceil(0.5 * t)), ...(lapped(S) ? {} : { Lw: up5(Math.max(60, S.h * 1.2)) }) };
};
/** בקורה שנכנסת לקורה אחרת הצינור נעצר לפני אגפי הנושא */
function beamGap(s: Site): number { const f = faceJoint(s).face; return s.main?.twin || s.family === 'beamBeam' || s.family === 'beamColumn' ? Math.ceil(f.tip - f.off) + 15 : 20; }
export const planeFit = (s: Site): string | null => {
  const q = plane(s);
  if (Math.abs(dot(q.j.face.N, q.nv)) > 0.25) return 'האלכסון מסובב ביחס לפאה: הרגל אינה במישור פלטת קשר אפשרית';
  if (q.c < 0.12) return 'האלכסון כמעט מקביל לנושא';
  if (q.j.face.kind === 'side' || q.j.face.kind === 'round') return null;
  return null;
};
/** פלטה על הנושא בלבד עולה לפחות 36 מ"מ מעבר לציר האלכסון. כשהאלמנט השני של הפינה קרוב מזה, היא נכנסת אליו */
const oneFace = (s: Site): string | null => {
  const why = planeFit(s); if (why || !s.mate) return why; const q = plane(s), W = scale(q.Y, Math.sign(q.s) || 1), m = view(s.mate), f = faceOf(s.mate, W);
  return dot(sub(m.m.start, q.j.O), W) + f.off > -36 ? 'הפלטה נכנסת לאלמנט השני של הפינה. מתאימה פלטה פינתית' : null;
};
export const gussetBolt: ConnType = {
  key: 'gussetBolt', carries: 'TC', name: 'פלטת קשר מוברגת', desc: 'פלטה מרותכת לנושא, והאלכסון מוברג אליה ברגל או בגוף.',
  families: ['brace', 'web'], params: [bolt, rows(1, 8), pitch, edge, thick(), mm('gap', 'מרחק האלכסון מהנושא', 10, 800), throat], defaults: braceDefaults,
  fits: (s) => (!lapped(view(s.sec).s) ? 'מיועד לזוויתן או לפרופיל U' : view(s.sec).s.h < 40 ? 'הרגל קטנה מדי לבורג M12' : oneFace(s)),
  build(b, p) {
    const q = geo(b.site, p), { j, S, d, t, e, n, pt, s0, g } = q, f = j.s.f;
    // גב הרגל (או הגוף) בצד u שלילי; הפלטה צמודה לו מבחוץ
    const back = -S.b / 2, o = add(j.O, scale(f.u, back - t / 2 + dot(sub(j.s.m.start, j.O), f.u) - dot(scale(j.dir, dot(sub(j.s.m.start, j.O), j.dir)), f.u)));
    const Lx: Vec3 = add(scale(q.X, -q.s), scale(q.Y, q.c)), gs = dot(f.v, Lx) * g, s2 = s0 + 2 * e + (n - 1) * pt;
    const pl = gusset(b, q, o, s0, s2, gs, Math.max(e, 1.3 * holeD(d)), p.n('a'));
    const tb = S.tw, D = j.dir;
    for (let i = 0; i < n; i++) b.bolt(`B${i + 1}`, add(add(add(o, scale(D, s0 + e + i * pt)), scale(Lx, gs)), scale(f.u, -t / 2)), f.u, d, t + tb, [pl.id, j.s.m.id]);
    b.cut(j.s.m, b.site.end, add(j.O, scale(D, s0)), D);
  },
  check: (c) => braceCheck(c, 'lap'),
};
export const gussetTongue: ConnType = {
  key: 'gussetTongue', carries: (s) => (s.family === 'beamBeam' ? 'VTC' : 'TC'), takes: (s) => (s.family === 'beamBeam' ? ['Vy'] : []), name: 'לשון ופלטת קשר', desc: 'לשון בחריץ בצינור (ריתוך במפעל) וברגים לפלטת קשר. מתאים לצינור ולמוט עגול.',
  families: ['brace', 'web', 'beamColumn', 'beamBeam'], params: [bolt, rows(1, 6), pitch, edge, thick(), mm('gap', 'מרחק האלכסון מהנושא', 10, 800), mm('Lw', 'אורך הלשון בתוך הצינור', 40, 600), throat],
  defaults(s) {
    // צינור שפניו במפלס הנושא קרוב לרדיוס השורש: הפלטה צרה, והבורג קטן בהתאם
    const p = braceDefaults(s); if (s.family !== 'beamBeam' && s.family !== 'beamColumn') return p; const room = roomFor(plane(s)).half; let d = Number(p.d); while (d > 12 && 1.2 * holeD(d) - 0.6 > room) d = d === 24 ? 20 : d === 20 ? 16 : 12;
    return d === p.d ? p : { ...p, d, p: pitchFor(d) };
  },
  fits: (s) => { const S = view(s.sec).s; return S.hollow || S.p.family === 'RD' ? oneFace(s) : 'מיועד לצינור או למוט עגול'; },
  build(b, p) {
    const q = geo(b.site, p), { j, S, d, t, e, n, pt, rod } = q, D = j.dir, a = p.n('a'), Lw = p.n('Lw'), Lx: Vec3 = add(scale(q.X, -q.s), scale(q.Y, q.c));
    // הברגים בין הנושא לקצה הצינור
    const half = Math.max(e, rod ? S.h : S.h / 2 + 10), sB = (q.gp + e * Math.abs(q.s)) / Math.max(0.2, q.c), s1 = sB, s2 = s1 + 2 * e + (n - 1) * pt, sT = s2 + 10;
    // פלטת הקשר בצד הקרוב לציר הנושא
    const sd = dot(sub(b.site.p, j.O), q.nv) > 1 ? 1 : -1, nv = scale(q.nv, -sd), on = rod ? -(S.h / 2 + t / 2) : 0, oT = add(j.O, scale(nv, on)), oG = add(oT, scale(nv, -t));
    const tg = b.plate({ key: 't', desc: 'לשון', o: oT, x: D, y: Lx, t, contour: rect(s1, -half, sT + Lw, half) });
    const pl = gusset(b, q, oG, s1, s2, 0, Math.max(e, half * 0.9), a);
    for (let i = 0; i < n; i++) b.bolt(`B${i + 1}`, add(add(oT, scale(D, s1 + e + i * pt)), scale(nv, t / 2)), scale(nv, -1), d, 2 * t, [tg.id, pl.id]);
    b.cut(j.s.m, b.site.end, add(j.O, scale(D, sT)), D);
    if (!rod) b.slots.push({ memberId: j.s.m.id, p: add(j.O, scale(D, sT)), axis: D, nrm: q.nv, L: Lw, w: t + 2 });
    b.weld(j.s.m.id, tg.id, a, b.at(tg, sT, 0), b.at(tg, sT + Lw, 0), (rod ? 2 : 4) * Lw);
    if (!rod) b.notes.push('קצה הצינור נאטם אחרי הריתוך, או נקדח לניקוז לפני גלוון');
  },
  lines(s, p) { const q = geo(s, p), D = q.j.dir, Lx = add(scale(q.X, -q.s), scale(q.Y, q.c)), s1 = (q.gp + q.e * Math.abs(q.s)) / Math.max(0.2, q.c), b = add(add(q.j.O, scale(D, s1)), scale(Lx, q.e * (Math.sign(q.s) || 1))); return [{ key: 'gap', a: sub(b, scale(q.X, dot(sub(b, q.j.O), q.X))), b, out: scale(q.Y, Math.sign(q.s) || 1), group: 'cut' }]; },
  check: (c) => braceCheck(c, 'tongue'),
};
/** כל מה שבין האלכסון לפלטה: ברגים, חתך נטו, קריעת גוש, פלטה, קריסה ולשון. free: אורך הפלטה החופשי עד הבורג הראשון */
export function braceSide(r: Report, q: ReturnType<typeof geo>, { p, loads, steel, grade }: CheckCtx, kind: 'lap' | 'tongue', free?: number): boolean {
  const { S, d, t, e, n, pt } = q, d0 = holeD(d), mp = C.steel(steel, t), ms = C.steel(steel, S.tw), A = S.p.props.area;
  if (loads.T === undefined && loads.C === undefined) { r.need('כוח באלכסון: מתיחה T או לחיצה C'); return false; }
  const N = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3, T = (loads.T ?? 0) * 1e3, pp = n > 1 ? pt : null, beta = C.longJoint((n - 1) * pt, d);
  const e2s = kind === 'lap' ? S.h / 2 - Math.abs(q.g) : e, ts = kind === 'lap' ? S.tw : t;
  r.add('ברגים: גזירה ולחץ דופן', N / n, Math.min(C.Fv(d, grade, 1, beta), C.Fb(d, grade, t, mp.fu, e, pp, null, null), C.Fb(d, grade, ts, kind === 'lap' ? ms.fu : mp.fu, e, pp, e2s, null)), 'EN 1993-1-8 טבלה 3.4');
  if (T) {
    if (kind === 'lap' && S.angle) {
      r.add('זוויתן מחובר ברגל אחת, חתך נטו', T, C.angleNet(n, A - d0 * S.tw, S.tw, d0, e2s, pt, ms.fu), 'EN 1993-1-8 3.10.3');
      r.add('קריעת גוש בזוויתן', T, C.blockGroup(n, 1, pt, 0, e, e2s, d0, S.tw, ms, true), 'EN 1993-1-8 3.10.2');
    } else if (kind === 'lap') r.add('חתך נטו באלכסון', T, C.tensionNet(A - d0 * S.tw, ms.fu), 'EN 1993-1-1 6.2.3');
    r.add('חתך האלכסון, כניעה', T, C.tensionGross(A, ms.fy), 'EN 1993-1-1 6.2.3');
  }
  const wh = C.whitmore((n - 1) * pt);
  r.add('פלטת הקשר ברוחב האפקטיבי', N, Math.min(C.tensionGross(Math.max(wh, 2 * e) * t, mp.fy), C.tensionNet((Math.max(wh, 2 * e) - d0) * t, mp.fu)), 'EN 1993-1-1 6.2.3, רוחב Whitmore 30°');
  r.add('קריעת גוש בפלטה', N, C.blockGroup(n, 1, pt, 0, e, e, d0, t, mp, true), 'EN 1993-1-8 3.10.2');
  if (loads.C) { const Lf = free ?? (kind === 'lap' ? q.s0 : q.gp / Math.max(0.2, q.c)) + e; r.add('קריסת פלטת הקשר, K=1.2', loads.C * 1e3, C.stripBuckling(t, 1.2 * Lf, Math.max(wh, 2 * e), mp.fy), 'EN 1993-1-1 6.3.1'); }
  if (kind === 'tongue') {
    const Lw = p.n('Lw'), k = q.rod ? 2 : 4;
    r.add('ריתוך הלשון', N, k * Lw * p.n('a') * C.fvw(ms), 'EN 1993-1-8 4.5.3.3');
    if (!q.rod) { r.add('גזירת דופן הצינור ליד הריתוך', N, 4 * C.shearGross(Lw * S.tw, ms.fy), 'EN 1993-1-1 6.2.6'); if (T) { const xb = S.round ? S.h / Math.PI : (S.h * S.h + 2 * S.h * S.b) / (4 * (S.h + S.b)), U = Math.max(0.5, Math.min(0.9, 1 - xb / Lw)); r.add('חתך נטו בקצה החריץ (shear lag)', T, U * C.tensionNet(A - 2 * (t + 2) * S.tw, ms.fu), 'EN 1993-1-1 6.2.3 עם מקדם AISC D3.1'); } }
    r.open('אקסצנטריות של חפיפה חד-צדדית: הלשון והפלטה זזות זו מזו בעובי אחד');
  }
  return true;
}
function braceCheck(ctx: CheckCtx, kind: 'lap' | 'tongue') {
  const { site, p, loads, steel } = ctx, r = new Report(), q = geo(site, p), { S, t, e, n, pt, j } = q, mp = C.steel(steel, t); if (!braceSide(r, q, ctx, kind)) return r.done(); const N = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3;
  const k = contour(q, q.s0, q.s0 + 2 * e + (n - 1) * pt, 0, Math.max(e, 40)), Lc = k.y1 - k.y0, Nn = N * q.c, Nt = N * Math.abs(q.s), ecc = Math.abs((k.y0 + k.y1) / 2);
  // מוט שנושא גם את משקלו ואת הרוח עליו: הפרק במרכז קבוצת הברגים, והפלטה והריתוך נושאים את המומנט עד שם
  const V = kind === 'tongue' && site.family === 'beamBeam' ? (loads.V ?? 0) * 1e3 : 0, Vy = kind === 'tongue' && site.family === 'beamBeam' ? (loads.Vy ?? 0) * 1e3 : 0, x = q.gp + e + ((n - 1) * pt) / 2;
  if (V || Vy) {
    const H = Math.min(Lc, 2 * Math.max(e, Math.max(e, S.h / 2 + 10) * 0.9)), d = p.n('d');
    r.add('ברגים: כוח צירי עם גזירה', Math.hypot(N, V) / n, Math.min(C.Fv(d, ctx.grade, 1), C.Fb(d, ctx.grade, t, mp.fu, e, n > 1 ? pt : null, e, null)), 'EN 1993-1-8 טבלה 3.4');
    r.add('פלטת הקשר בכיפוף', N / (H * t) + (6 * V * x) / (t * H * H) + (6 * Vy * x) / (H * t * t), mp.fy, 'EN 1993-1-1 6.2.9.2', '', `N/mm², מרחק ${x.toFixed(0)} מ"מ מהברגים לנושא`);
  }
  const fw = 2 * p.n('a') * C.fvw(mp), sig = Nn / Lc + (6 * Nn * ecc) / Lc ** 2 + (6 * V * x) / Lc ** 2 + (Vy * x) / (Lc * t);
  r.add('ריתוך פלטת הקשר לנושא', Math.hypot(sig, (Nt + V) / Lc) / fw, 1, 'EN 1993-1-8 4.5.3.3', '');
  supportFace(r, j, { t, H: Lc, N: Nn, steel });
  if (S.angle) r.open('קריסת האלכסון עצמו והמומנט מאקסצנטריות הרגל');
  return r.done();
}

/** זוויתנים מצטלבים: לוחית מרווח ובורג אחד */
export const crossBolt: ConnType = {
  key: 'crossBolt', name: 'בורג בהצטלבות', desc: 'לוחית בעובי המרווח ובורג אחד בין שני הזוויתנים.', families: ['cross'],
  params: [bolt], defaults: (s) => ({ d: view(s.sec).s.h < 60 ? 12 : 16 }),
  fits: (s) => { const a = view(s.sec), b = view(s.main!), u = dot(a.f.u, b.f.u); return !a.s.angle || !b.s.angle ? 'מיועד לשני זוויתנים' : u > -0.98 ? 'הזוויתנים אינם גב אל גב' : null; },
  build(b, p) {
    const A = view(b.site.sec), B = view(b.site.main!), d = p.n('d'), n = A.f.u, ga = gaugeOf(A.s), gb = gaugeOf(B.s);
    // נקודת החיתוך של קווי הברגים במישור הרגליים
    const pa = add(A.m.start, scale(A.f.v, ga)), pb = add(B.m.start, scale(B.f.v, gb)), w = sub(pb, pa), da = A.f.ex, db = sub(B.f.ex, scale(n, dot(B.f.ex, n)));
    const wa = sub(w, scale(n, dot(w, n))), k = dot(da, db), D = 1 - k * k, t = (dot(wa, da) - k * dot(wa, db)) / D, at = add(pa, scale(da, t));
    const back = add(at, scale(n, -A.s.b / 2)), other = add(pb, scale(B.f.u, -B.s.b / 2)), gapT = Math.round(dot(sub(back, other), n) * 10) / 10;
    const ids = [A.m.id], s = 2 * up5(1.5 * holeD(d));
    if (gapT >= 3) { const pl = b.plate({ key: 'p', desc: 'לוחית מרווח', o: add(back, scale(n, -gapT / 2)), x: da, y: A.f.v, t: gapT, contour: rect(-s / 2, -s / 2, s / 2, s / 2) }); ids.push(pl.id); }
    ids.push(B.m.id);
    b.bolt('B1', add(back, scale(n, A.s.tw)), scale(n, -1), d, A.s.tw + B.s.tw + Math.max(0, gapT), ids);
  },
  check: () => new Report().open('הבורג בהצטלבות אינו נושא כוח מחושב; משמש לתמיכה הדדית בקריסה').done(),
};
