import { add, cross, dot, norm, scale, sub } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import { clearWeb, sec as secOf } from '../../profiles/sec';
import { down5, spread, type JointBuilder } from '../builder';
import { bolt, boltFor, edge, edgeFor, faceJoint, flag, gap, HW, holeD, P, pitch, pitchFor, rows, thick, throat, up5, type CheckCtx, type ConnType, type FaceJoint } from '../conntype';
import type { Site } from '../site';
import type { CopeEnd } from '../../model/types';

/** תחום הגוף הפנוי המשותף לאלמנט ולנושא, לאורך Y */
export function webZone(j: FaceJoint): { c: number; h: number } {
  const hs = clearWeb(j.s.s) / 2;
  let lo = -hs, hi = hs;
  if (j.face.kind === 'web' && Math.abs(dot(j.m.f.v, j.ax.Y)) > 0.7) {
    const hm = clearWeb(j.m.s) / 2;
    lo = Math.max(lo, j.ym - hm); hi = Math.min(hi, j.ym + hm);
  }
  return { c: (lo + hi) / 2, h: Math.max(0, hi - lo) };
}

/** קיטום אגפים כדי שהאלמנט ייכנס בין אגפי הנושא עד מרחק end מהפאה */
export function copeFor(j: FaceJoint, end: number): CopeEnd | null {
  if (j.enters || j.face.kind !== 'web' || Math.abs(j.slope) > 10) return null;
  const hs = j.s.s.h / 2, hm = j.m.s.h / 2, c = Math.ceil(j.face.tip - j.face.off + 10 - end), clear = j.m.s.tf + Math.max(3, j.m.s.r * 0.6);
  if (c <= 0) return null;
  const top = hs - (j.ym + hm - clear), bot = j.ym - hm + clear + hs, out: CopeEnd = { r: 10 };
  // קיטום יורד לפחות עד מתחת לרדיוס השורש
  const depth = (x: number) => Math.ceil(Math.max(x, j.s.s.tf + 2));
  if (top > 0) out.top = { c, d: depth(top) };
  if (bot > 0) out.bottom = { c, d: depth(bot) };
  return out.top || out.bottom ? out : null;
}

/** מהבורג הקיצוני עד השפה הקרובה של הגוף. בקיטום השפה היא תחתית הקיטום */
const cutEdge = (S: FaceJoint['s']['s'], cope: CopeEnd | null, n: number, p: number, c: number) => Math.max(0, S.h / 2 - ((n - 1) / 2) * p - Math.max((cope?.top?.d ?? 0) + c, (cope?.bottom?.d ?? 0) - c));
/** בדיקות הגוף של קורה מקוטמת. x: מרחק מפני הנושא עד סוף הקיטום; pull: קבוצת ברגים בגוף, e1 מהשפה הקטומה */
export function notchRows(r: Report, S: FaceJoint['s']['s'], cope: CopeEnd, i: { V: number; gap: number; steel: string; group?: { n: number; p: number; /** מקצה הקורה */ e: number; d0: number; /** מרכז הקבוצה מעל ציר הקורה */ c: number } }): void {
  const top = cope.top?.d ?? 0, bot = cope.bottom?.d ?? 0, c = Math.max(cope.top?.c ?? 0, cope.bottom?.c ?? 0), m = C.steel(i.steel, S.tw), q = C.notched(C.iSec(S), top, bot, m.fy), src = 'SCI P358 בדיקה';
  r.add('גזירת הגוף באזור הקיטום', i.V, q.V, `${src} 4`);
  r.add('כפיפת הקורה בסוף הקיטום', i.V * (i.gap + c), q.M(i.V), `${src} 5`, 'kNm');
  const g = i.group; if (g) {
    const e1 = cutEdge(S, cope, g.n, g.p, g.c), n = g.n * g.d0 * S.tw;
    r.add('גזירת הגוף בקיטום, חתך נטו', i.V, C.shearNet(q.Av - n, m.fu), `${src} 4`);
    r.add('קריעת גוש בגוף הקורה', i.V, C.blockGroup(g.n, 1, g.p, 0, Math.max(0, e1), g.e, g.d0, S.tw, m, true), `EN 1993-1-8 3.10.2; ${src} 4`);
  }
  if (c > q.L) r.open(`יציבות הגוף בקיטום: האורך ${c} מ"מ, וללא חישוב נוסף מותר עד ${Math.floor(q.L)}`);
  r.open('קריסה צידית-פיתולית של קורה מקוטמת שאינה נתמכת לצד (SCI P358 בדיקה 7)');
}

const layout = (s: Site, p: P) => {
  const j = faceJoint(s), coped = p.b('cope') && copeFor(j, p.n('gap')) !== null, enters = j.enters || coped;
  const reach = enters ? p.n('gap') : j.face.tip - j.face.off + p.n('gap');
  const Y = j.ax.Y, X = norm(sub(j.dir, scale(Y, dot(j.dir, Y)))), k = Math.max(0.3, dot(X, j.face.N));
  const xe = reach / k, xb = xe + p.n('e'), W = xb + p.n('e'), H = 2 * p.n('e') + (p.n('rows') - 1) * p.n('p');
  return { j, coped, reach, X, Y, xe, xb, W, H, tan: dot(j.dir, Y) / Math.max(0.2, dot(j.dir, X)), zone: webZone(j) };
};

export const fin: ConnType = {
  key: 'fin', carries: 'VTC', takes: ['Vy'], pinned: true, name: 'פלטת גוף', desc: 'פלטה מרותכת לנושא במפעל, ברגים בגוף הקורה באתר. פשוט ומהיר, חיבור פרקי.',
  families: ['beamColumn', 'beamBeam'],
  params: [bolt, rows(1, 9), pitch, edge, thick(), gap, throat, flag('cope', 'קיטום אגף הקורה', 'הקורה נכנסת בין אגפי הקורה הנושאת ומקצרת את הפלטה'), flag('inner', 'פלטה בצד הפתוח', 'בפרופיל U או C: כשגב הפרופיל תפוס, למשל במדרך')],
  defaults(s) {
    const j = faceJoint(s), z = webZone(j), h = j.s.s.h;
    let d = boltFor(h);
    while (d > 12 && 2 * edgeFor(d) + pitchFor(d) > z.h) d = d === 24 ? 20 : d === 20 ? 16 : 12;
    const e = edgeFor(d), pt = pitchFor(d), n = Math.max(1, Math.min(6, Math.floor((z.h - 2 * e) / pt) + 1)), t = d >= 20 ? 10 : 8;
    return { d, rows: h < 300 ? Math.min(n, 3) : n, p: pt, e, t, gap: 10, a: Math.max(3, Math.ceil(0.5 * t)), cope: false, inner: false };
  },
  fits(s) {
    const j = faceJoint(s), S = j.s.s;
    if (!S.open && !S.cold) return S.hollow ? 'לקורה חלולה אין גוף פתוח לברגים' : 'דורש פרופיל עם גוף ישר';
    if (j.face.kind === 'round' && j.m.s.h < 60) return 'הצינור הנושא קטן מדי';
    if (Math.abs(j.skew) > 50) return 'הזווית חדה מדי לפלטה ישרה';
    if (webZone(j).h < 2 * edgeFor(12)) return 'אין גובה גוף משותף לבורג אחד';
    return null;
  },
  build(b, p) {
    const { j, coped, reach, X, Y, xb, W, H, tan, zone } = layout(b.site, p), t = p.n('t'), d = p.n('d'), S = j.s.s;
    const n = cross(X, Y), sg = Math.sign(dot(j.s.f.u, n)) || 1, u = S.isI ? 1 : -1;
    // צד הפלטה: בפרופיל U או C על גב הגוף
    const inner = !S.isI && p.b('inner'), web = S.isI ? S.tw / 2 : S.b / 2, back = sg * u, z = back * (inner ? web - S.tw - t / 2 : web + t / 2), side = inner ? -back : back;
    const o = add(j.O, add(scale(Y, zone.c), scale(n, z)));
    const pl = b.plate({ key: 'fin', desc: 'פלטת גוף', o, x: X, y: Y, t, contour: [[0, -H / 2], [W, -H / 2 + W * tan], [W, H / 2 + W * tan], [0, H / 2]] });
    spread(p.n('rows'), p.n('p')).forEach((y, i) => b.bolt(`B${i + 1}`, add(b.at(pl, xb, y + xb * tan), scale(n, side * (t / 2))), scale(n, -side), d, t + S.tw, [pl.id, j.s.m.id]));
    b.weld(j.m.m.id, pl.id, p.n('a'), b.at(pl, 0, -H / 2), b.at(pl, 0, H / 2), 2 * H);
    b.cut(j.s.m, b.site.end, add(j.O, scale(j.face.N, reach)), j.face.N);
    const cp = coped ? copeFor(j, reach) : null;
    if (cp) b.cope(j.s.m, b.site.end, cp);
  },
  check: ({ site, p, loads, steel, grade }) => {
    const r = new Report(), { j, coped, xb, H, zone } = layout(site, p), cut = coped ? copeFor(j, p.n('gap')) : null, S = j.s.s, t = p.n('t'), d = p.n('d'), n = p.n('rows'), e = p.n('e'), pt = p.n('p'), d0 = holeD(d);
    const mp = C.steel(steel, t), lim = (steel === 'S355' ? 0.42 : 0.5) * d;
    r.rule('משיכות הפלטה', t <= lim, `t=${t}, מומלץ עד ${lim.toFixed(1)}`, 'SCI P358 5.3');
    r.rule('גובה הפלטה', H >= 0.6 * S.h, `H=${H}, מומלץ לפחות ${(0.6 * S.h).toFixed(0)}`, 'SCI P358 5.3');
    if (loads.V === undefined && loads.T === undefined) return r.need('גזירה V').done();
    if (loads.V === undefined) r.need('גזירה V');
    const V = (loads.V ?? 0) * 1e3, N = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3, z = xb;
    finGroup(r, { V, N, z, n, pt, e, d, grade, t, tw: S.tw, h: 2 * cutEdge(S, cut, n, pt, zone.c) + (n - 1) * pt, steel });
    r.add('גזירת הפלטה, חתך מלא', V, C.shearGross(H * t, mp.fy) / 1.27, 'SCI P358 בדיקה 3');
    r.add('גזירת הפלטה, חתך נטו', V, C.shearNet((H - n * d0) * t, mp.fu), 'EN 1993-1-8 3.10');
    r.add('קריעת גוש בפלטה', V, C.blockGroup(n, 1, pt, 0, e, e, d0, t, mp, true), 'EN 1993-1-8 3.10.2');
    r.add('כיפוף הפלטה', V * z, ((t * H * H) / 6) * mp.fy, 'EN 1993-1-1 6.2.5', 'kNm');
    // רוח על קורה חשופה: הפלטה נכפפת בציר החלש שלה, עד קו הברגים
    if (loads.Vy) r.add('כיפוף הפלטה ממישורה', N / (H * t) + (6 * V * z) / (t * H * H) + (6 * loads.Vy * 1e3 * z) / (H * t * t), mp.fy, 'EN 1993-1-1 6.2.9.2', '', 'N/mm², סיכום אלסטי');
    const mb = C.steel(steel, S.tw), Av = S.open ? C.iSec(S).Avz : S.h * S.tw;
    r.add('גזירת גוף הקורה', V, C.shearGross(Av, mb.fy), 'EN 1993-1-1 6.2.6');
    r.add('גזירת גוף הקורה בקו הברגים', V, C.shearNet((H - n * d0) * S.tw, mb.fu), 'SCI P358 בדיקה 4');
    if (N) {
      r.add('מתיחה בפלטה, חתך נטו', N, C.tensionNet((H - n * d0) * t, mp.fu), 'EN 1993-1-1 6.2.3');
      const T = (loads.T ?? 0) * 1e3; if (T) r.add('מתיחה בגוף הקורה, חתך נטו', T, C.tensionNet((H - n * d0) * S.tw, mb.fu), 'SCI P358 בדיקה 12');
      if (T && n > 1) { r.add('קריעת גוש בפלטה ממתיחה', T, C.blockPull(n, pt, e, d0, t, mp), 'EN 1993-1-8 3.10.2; SCI P358 בדיקה 11'); r.add('קריעת גוש בגוף ממתיחה', T, C.blockPull(n, pt, e, d0, S.tw, mb), 'EN 1993-1-8 3.10.2; SCI P358 בדיקה 12'); }
    }
    const fw = 2 * p.n('a') * C.fvw(mp), tau = V / (H * fw), sig = N / (H * fw);
    r.add('ריתוך הפלטה לנושא', Math.hypot(tau, sig), 1, 'EN 1993-1-8 4.5.3.3', '');
    r.rule('גרון ריתוך', p.n('a') >= (steel === 'S355' ? 0.6 : 0.5) * t, `a=${p.n('a')}, מומלץ ${((steel === 'S355' ? 0.6 : 0.5) * t).toFixed(1)}`, 'SCI P358 בדיקה 8');
    const ts = j.face.kind === 'flange' && !j.m.s.hollow ? j.m.s.tf : j.m.s.tw;
    r.add('גזירה מקומית בדופן הנושא', V, C.shearGross(H * ts, C.steel(steel, ts).fy), 'SCI P358 בדיקה 10');
    supportFace(r, j, { t, H, N, steel });
    if (t / z < 0.15) r.open('כפיפה-פיתול של פלטה ארוכה (t/z קטן מ-0.15)');
    if (cut) notchRows(r, S, cut, { V, gap: p.n('gap'), steel, group: { n, p: pt, e, d0, c: zone.c } });
    if (loads.M) r.open('מומנט: פלטת גוף היא חיבור פרקי ואינה מיועדת להעביר מומנט');
    return r.done();
  },
};

/** קבוצת ברגים בגוף קורה עם אקסצנטריות z */
export function finGroup(r: Report, i: { V: number; N: number; z: number; n: number; pt: number; e: number; d: number; grade: string; t: number; tw: number; h: number; steel: string; planes?: number; /** מרחק אופקי משפת הפלטה ומקצה הקורה */ eh?: number }): void {
  const eh = i.eh ?? i.e, pl = i.planes ?? 1, mp = C.steel(i.steel, i.t), mb = C.steel(i.steel, i.tw);
  const g = C.boltGroup(spread(i.n, i.pt).map((y) => [0, y]), i.N, -i.V, -i.V * i.z), F = Math.max(...g.map((b) => b.F));
  r.add('גזירת ברגים עם אקסצנטריות', F, C.Fv(i.d, i.grade, pl), 'EN 1993-1-8 טבלה 3.4');
  const pp = i.n > 1 ? i.pt : null;
  const vec = (t: number, fu: number, e1v: number | null) => Math.max(...g.map((b) => Math.hypot(
    Math.abs(b.Fy) / (C.Fb(i.d, i.grade, t, fu, e1v, pp, eh, null)), Math.abs(b.Fx) / (C.Fb(i.d, i.grade, t, fu, eh, null, e1v, pp)))));
  r.add('לחץ דופן בפלטה', vec(i.t * pl, mp.fu, i.e), 1, 'EN 1993-1-8 טבלה 3.4; SCI P358 בדיקה 2', '');
  const yMax = ((i.n - 1) / 2) * i.pt;
  r.add('לחץ דופן בגוף הקורה', vec(i.tw, mb.fu, i.h / 2 - yMax), 1, 'EN 1993-1-8 טבלה 3.4; SCI P358 בדיקה 2', '');
}

/** כוח ניצב על דופן הנושא */
export function supportFace(r: Report, j: FaceJoint, i: { t: number; H: number; N: number; steel: string }): void {
  if (!i.N) return;
  const s = j.m.s;
  if (s.hollow) {
    const fy = C.steel(i.steel, s.tw).fy, R = s.round ? C.chsFacePlate(s.h, s.tw, fy, i.H) : C.rhsFacePlate(j.face.kind === 'flange' ? s.b : s.h, s.tw, fy, i.t, i.H);
    if (R === null) r.open('כשל פני הצינור: מחוץ לתחום התוקף של טבלה 7.13');
    else r.add('כשל פני הצינור הנושא', i.N, R, `EN 1993-1-8 טבלה ${s.round ? '7.2' : '7.13'}`);
  } else r.open('כיפוף מקומי של גוף או אגף הנושא מכוח ניצב');
}

const ANGLES = ['L60x6', 'L70x7', 'L80x8', 'L90x9', 'L100x10', 'L120x12'];
const cleatGeo = (s: Site, p: P) => {
  const j = faceJoint(s), S = j.s.s, L = secOf(p.s('angle')), H = 2 * p.n('e') + (p.n('rows') - 1) * p.n('p');
  const coped = copeFor(j, p.n('gap')), g = down5(L.h * 0.56);
  return { j, S, L, H, coped, g, zone: webZone(j) };
};
export const cleats: ConnType = {
  key: 'cleats', carries: 'V', pinned: true, name: 'זוג זוויתנים', desc: 'שני זוויתנים בברגים בלבד, בלי ריתוך. נוח כשאין גישה לריתוך בנושא.',
  families: ['beamColumn', 'beamBeam'],
  params: [bolt, rows(1, 9), pitch, edge, { key: 'angle', label: 'זוויתן', kind: 'profile', profiles: ANGLES }, gap],
  defaults(s) {
    const f = fin.defaults(s);
    const d = Math.min(20, Number(f.d));
    const j = faceJoint(s), need = j.face.kind === 'flange' ? j.m.s.tw / 2 + j.m.s.r + HW[d]!.D / 2 + 2 - j.s.s.tw / 2 : 0;
    const angle = ANGLES.find((a) => { const L = secOf(a); return down5(L.h * 0.56) >= Math.max(need, L.tw + HW[d]!.D / 2 + 6) && L.h - down5(L.h * 0.56) >= 1.2 * holeD(d); }) ?? 'L120x12';
    return { d, rows: Number(f.rows), p: pitchFor(d), e: edgeFor(d), angle, gap: 10 };
  },
  fits(s) {
    const j = faceJoint(s);
    if (!j.s.s.isI) return 'דורש קורה מסוג I או H';
    if (!j.m.s.open || (j.face.kind === 'web' && !j.m.s.isI)) return 'דורש נושא פתוח, כדי להדק אומים בצד השני';
    if (Math.abs(j.skew) > 5) return 'מתאים רק לזווית ישרה בתכנית';
    if (Math.abs(j.slope) > 8) return 'מתאים לקורה כמעט אופקית';
    if (j.face.kind === 'flange' && secOf('L60x6').h * 2 + j.s.s.tw > j.m.s.b + 10) return 'אגף הנושא צר מדי לשני זוויתנים';
    return fin.fits(s);
  },
  build(b, p) {
    const { j, S, L, H, coped, g, zone } = cleatGeo(b.site, p), { X, Y, Z } = j.ax, d = p.n('d'), reach = p.n('gap');
    const tM = j.face.kind === 'flange' ? j.m.s.tf : j.m.s.tw, c0 = add(j.O, scale(Y, zone.c)), ids: string[] = [];
    for (const s of [1, -1] as const) {
      const c = add(c0, add(scale(X, L.h / 2), scale(Z, s * (S.tw / 2 + L.b / 2))));
      const up = X, probe = localFrame({ start: add(c, scale(Y, -H / 2)), end: add(c, scale(Y, H / 2)), refUp: up, rollDeg: 0, mirror: false });
      const m = b.cleat(`L${s > 0 ? 1 : 2}`, 'זוויתן חיבור', p.s('angle'), add(c, scale(Y, -H / 2)), add(c, scale(Y, H / 2)), up, dot(probe.u, scale(Z, s)) < 0);
      ids.push(m.id);
      spread(p.n('rows'), p.n('p')).forEach((y, i) => b.bolt(`S${s > 0 ? 1 : 2}.${i + 1}`, add(c0, add(scale(X, L.tw), add(scale(Y, y), scale(Z, s * (S.tw / 2 + g))))), scale(X, -1), d, L.tw + tM, [m.id, j.m.m.id]));
    }
    const xb = Math.max(g, reach + 1.3 * holeD(d));
    spread(p.n('rows'), p.n('p')).forEach((y, i) => b.bolt(`B${i + 1}`, add(c0, add(scale(X, xb), add(scale(Y, y), scale(Z, S.tw / 2 + L.tw)))), scale(Z, -1), d, S.tw + 2 * L.tw, [ids[0]!, j.s.m.id, ids[1]!]));
    b.cut(j.s.m, b.site.end, add(j.O, scale(X, reach)), X);
    if (coped) b.cope(j.s.m, b.site.end, coped);
  },
  check: ({ site, p, loads, steel, grade }) => {
    const r = new Report(), { j, S, L, H, coped, g, zone } = cleatGeo(site, p), n = p.n('rows'), d = p.n('d'), e = p.n('e'), pt = p.n('p'), t = L.tw, d0 = holeD(d);
    if (loads.V === undefined) return r.need('גזירה V').done();
    const V = loads.V * 1e3, m = C.steel(steel, t), mb = C.steel(steel, S.tw), pp = n > 1 ? pt : null;
    const F = Math.max(...C.boltGroup(spread(n, pt).map((y) => [0, y]), 0, -V, -V * g).map((q) => q.F));
    r.add('ברגים בגוף הקורה (שני מישורי גזירה)', F, C.Fv(d, grade, 2), 'EN 1993-1-8 טבלה 3.4');
    r.add('לחץ דופן בגוף הקורה', F, C.Fb(d, grade, S.tw, mb.fu, null, pp, null, null), 'EN 1993-1-8 טבלה 3.4');
    r.add('לחץ דופן בזוויתנים', F, 2 * C.Fb(d, grade, t, m.fu, e, pp, L.b - g, null), 'EN 1993-1-8 טבלה 3.4');
    r.add('ברגים בנושא', V / (2 * n), Math.min(C.Fv(d, grade), C.Fb(d, grade, t, m.fu, e, pp, L.b - g, null)), 'EN 1993-1-8 טבלה 3.4');
    r.add('גזירת הזוויתנים, חתך מלא', V, 2 * C.shearGross(H * t, m.fy), 'EN 1993-1-1 6.2.6');
    r.add('גזירת הזוויתנים, חתך נטו', V, 2 * C.shearNet((H - n * d0) * t, m.fu), 'EN 1993-1-8');
    r.add('קריעת גוש בזוויתנים', V, 2 * C.blockGroup(n, 1, pt, 0, e, L.b - g, d0, t, m, true), 'EN 1993-1-8 3.10.2');
    r.add('גזירת גוף הקורה', V, C.shearGross(C.iSec(S).Avz, mb.fy), 'EN 1993-1-1 6.2.6');
    const ts = j.face.kind === 'flange' ? j.m.s.tf : j.m.s.tw;
    r.add('לחץ דופן בנושא', V / (2 * n), C.Fb(d, grade, ts, C.steel(steel, ts).fu, null, pp, null, null), 'EN 1993-1-8 טבלה 3.4');
    if (loads.T || loads.C) r.open('כוח צירי בקורה: זוויתנים לא נבדקו לכיפוף ממתיחה');
    if (coped) notchRows(r, S, coped, { V, gap: p.n('gap'), steel, group: { n, p: pt, e: Math.max(0, g - p.n('gap')), d0, c: zone.c } });
    return r.done();
  },
};
export type { CheckCtx, JointBuilder };
export { up5 };
