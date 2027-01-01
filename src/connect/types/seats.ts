import { add, dot, norm, scale, sub, type Vec3 } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import type { ConnParams, Member, SideForce } from '../../model/types';
import { localFrame } from '../../geometry/frame';
import { freeSide, sec as secOf } from '../../profiles/sec';
import { rect, type JointBuilder } from '../builder';
import { bolt, clamp, edgeFor, gaugeRange, mm, P, pitchFor, thick, throat, up5, type ConnType } from '../conntype';
import { faceOf, view, type Site } from '../site';

/** פטה או מסילה שמונחת על נושא: N ניצב לפאה, T לאורך הפטה, U לרוחב */
function seatGeo(s: Site) {
  const q = view(s.sec), m = view(s.main!), N0 = faceOf(s.main!, s.dir), N = N0.N, T = q.f.ex;
  const O = add(s.p, scale(N, N0.off)), top = Math.abs(dot(q.f.v, N)) > 0.7, S = q.s;
  // המרחק בין תחתית הפטה לפאה
  const c = add(s.p, scale(N, dot(sub(add(q.m.start, scale(T, dot(sub(s.p, q.m.start), T))), s.p), N))), half = (top ? S.h : S.b) / 2, lift = dot(sub(c, O), N) - half;
  const U = q.f.u, vN = dot(q.f.v, N) >= 0 ? 1 : -1;
  return { q, m, N, T, U, O, S, top, lift, half, kind: N0.kind, vN };
}
/** ציר הפטה בנקודת הסמך */
const axisAt = (s: Site, m: Member): Vec3 => { const f = localFrame(m); return add(m.start, scale(f.ex, dot(sub(s.p, m.start), f.ex))); };
const cols = (s: Site, e: number, gp: number): number[] => (s.sec2 ? [-(gp / 2 + e), gp / 2 + e] : [0]);

const plateDefaults = (s: Site): ConnParams => {
  const { S, m, kind } = seatGeo(s), d = S.h > 220 ? 16 : 12, e = edgeFor(d);
  // אותה פלטה בקצה ובאמצע. תושבת קצה צרה נכשלה בכפיפה מכוח לאורך הפטה, שהאנליזה מוצאת בכל קו פטות. 130 הוא רוחב הפלטה האחידה במדריך Steadmans, עמ' 35
  // על הגוף הפלטה נכנסת בין האגפים ומחוץ לעיגול שבפינה
  const room = s.main?.twin ? 130 : kind === 'flange' ? m.s.b : kind === 'web' ? m.s.h - 2 * (m.s.tf + m.s.r) : 130, w = Math.max(60, Math.min(130, Math.floor(room / 10) * 10));
  return { w, d, t: d >= 16 ? 10 : 8, rows: S.h - 2 * e - 30 >= pitchFor(d) ? 2 : 1, p: Math.max(pitchFor(d), Math.min(100, up5(S.h * 0.45))), e, a: 4, gap: 10 };
};
const seatPair = (b: JointBuilder, s: Site, T: Vec3, gp: number) => {
  // שתי היחידות נפגשות מעל הסמך עם מרווח קטן
  if (!s.sec2) return;
  for (const m of [s.sec, s.sec2]) {
    const f = localFrame(m), L = f.length, t = dot(sub(s.p, m.start), f.ex), end = t < L / 2 ? 'a' : 'b', inw = scale(f.ex, end === 'a' ? 1 : -1);
    b.cut(m, end, add(axisAt(s, m), scale(inw, gp / 2)), T);
  }
};
const owner = (s: Site, x: number, T: Vec3): Member => {
  if (!s.sec2) return s.sec;
  const mid = (m: Member) => dot(sub(scale(add(m.start, m.end), 0.5), s.p), T);
  return Math.sign(mid(s.sec)) === Math.sign(x || 1) ? s.sec : s.sec2;
};
const coldFit = (s: Site) => {
  const { S, top } = seatGeo(s);
  if (!(S.cold || (S.open && !S.isI))) return 'מיועד לפרופיל C, Z או U';
  return !top ? 'הפטה שוכבת: אין גוף ניצב לפאה' : null;
};
const SEAT_TAKES: SideForce[] = ['Vy', 'Mx', 'A', 'Me'];
/** תושבת זקופה: הכוח הניצב לגג, ובנוסף כוח לאורך השיפוע שמכופף את התושבת בציר החלש, וכוח לאורך הפטה */
const check: ConnType['check'] = ({ site, p, loads, steel, grade }) => {
  const r = new Report(), { S } = seatGeo(site), d = p.n('d'), n = p.n('rows'), angle = p.v.t === undefined, t = angle ? secOf(p.s('angle')).tw : p.n('t'), e = p.n('e');
  if (loads.V === undefined && loads.T === undefined) return r.need('כוח ניצב לגג: V (כלפי מטה) או T (עילוי)').done();
  const q = layout(site, p), W = q.We, R = Math.max(loads.V ?? 0, loads.T ?? 0) * 1e3, H = Math.abs(loads.Vy ?? 0) * 1e3, A = Math.abs(loads.A ?? 0) * 1e3, Mx = Math.abs(loads.Mx ?? 0) * 1e6, Me = Math.abs(loads.Me ?? 0) * 1e6, arm = (n - 1) * p.n('p');
  // מומנט בקצה הפטה, ובשורה אחת אין לו זרוע
  if (Me && !arm) return { ...r.done(), status: 'none', uncovered: ['מומנט בקצה הפטה, בשורת ברגים אחת'] };
  const F = Math.hypot(R, A) / n + (Me ? Me / arm : 0), mp = C.steel(steel, t), fu = C.steel(site.sec.material || steel, S.tw).fu, weak = S.tw <= 3;
  r.add('לחץ דופן בגוף הפטה הדק', F, weak ? C.FbThin(d, S.tw, fu, e) : C.Fb(d, grade, S.tw, fu, e, null, e, null), 'EN 1993-1-3 טבלה 8.4', 'kN', `לפי fu=${fu}; יש לאמת מול תעודת הפטה`);
  const T = H / n + (Mx ? Mx / (arm || e) : 0), Ft = C.Ft(d, grade);
  r.add('גזירת ברגים', F, C.FvWithTension(C.Fv(d, grade), T, Ft), 'EN 1993-1-8 טבלה 3.4');
  r.add('לחץ דופן בתושבת', F, C.Fb(d, grade, t, mp.fu, e, null, e, null), 'EN 1993-1-8 טבלה 3.4');
  if (T) r.add('מתיחת ברגים ומשיכת הראש דרך הפח', T, Math.min(Ft, C.Bp(d, S.tw, fu), C.Bp(d, t, mp.fu)), 'EN 1993-1-8 טבלה 3.4', 'kN', 'בלי כוח חיטוט');
  // כוח לאורך הפטה פועל בציר שלה. כוח לאורך השיפוע נכנס מהפח שעל האגף העליון, ולכן נלקח הבורג העליון
  const ax = q.lift + S.h / 2, y = Math.max(...q.ys, ax), Mw = H * y + Mx, Mi = A * ax + Me, fw = p.n('a') * C.fvw(mp);
  if (Mw || Mi) r.add('כיפוף התושבת בבסיס', (4 * Mw) / (W * t * t * mp.fy) + (4 * Mi) / (t * W * W * mp.fy) + R / (W * t * mp.fy), 1, 'EN 1993-1-1 6.2.9.1', '', 'חיבור ליניארי של כל הרכיבים');
  r.add('ריתוך התושבת לנושא', q.k * Math.hypot(R / (2 * W) + Mw / (t * W) + (3 * Mi) / (W * W), Math.hypot(H, A) / (2 * W)), fw, 'EN 1993-1-8 4.5.3.3', '', 'N/mm לאורך הריתוך');
  if (loads.Vy === undefined) r.open('כוח לאורך השיפוע: כיפוף התושבת בציר החלש');
  else if (Mw) r.open('כיפוף מקומי של אגף הנושא מתחת לתושבת');
  // 6.1.7.1(3): תושבת שמונעת עיוות של הגוף ונושאת את כל התגובה. שורה אחת אינה מונעת סיבוב
  if (n < 2) r.open('קריסה מקומית של הפטה מעל הסמך (EN 1993-1-3)');
  return r.done();
};
const seatParams = [bolt, { key: 'rows', label: 'ברגים בגובה', kind: 'int' as const, min: 1, max: 3 }, mm('p', 'מרווח ברגים בגובה', 25, 250), mm('e', 'מרחק בורג מהקצה', 10, 80), mm('w', 'רוחב התושבת', 50, 300), throat, mm('gap', 'מרווח בין יחידות הפטה', 2, 60, 1)];
const layout = (s: Site, p: P) => {
  const g = seatGeo(s), { S } = g, e = p.n('e'), n = p.n('rows'), pt = p.n('p'), xs = cols(s, Math.max(e, 25), p.n('gap')), W = 2 * (Math.max(...xs) + e), sd = freeSide(g.q.m.profile, g.vN);
  const mid = g.lift + S.h / 2, ys = Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * pt), H = Math.min(g.lift + S.h - S.tw - 14, ys[n - 1]! + Math.max(e, 25));
  // על מיתר כפול הפלטה מגשרת מעל המרווח ומרותכת לשני האגפים בלבד, 50 מ"מ על כל אחד לפחות
  const gp = s.main?.twin?.gap ?? 0, full = Math.max(W, 60, p.n('w') || 0, gp ? gp + 100 : 0);
  // ריתוך וכיפוף נספרים רק על מה שיושב על האגף
  const on = g.kind === 'flange' ? gp + (gp ? 2 : 1) * g.m.s.b : Infinity, We = Math.min(full, on);
  return { ...g, e, n, pt, xs, W: full, We, k: We / (We - gp), sd, ys, H };
};
export const cleatPlate: ConnType = {
  key: 'cleatPlate', carries: 'VT', takes: SEAT_TAKES, name: 'תושבת פלטה', desc: 'פלטה עומדת מרותכת לנושא במפעל, וברגים דרך גוף הפטה.', families: ['seat'],
  params: [...seatParams, thick()], defaults: plateDefaults, fits: coldFit,
  build(b, p) {
    const q = layout(b.site, p), t = p.n('t'), { sd, U, T, N, O } = q, u = sd.web + sd.side * (sd.t / 2 + t / 2), ax = axisAt(b.site, q.q.m), o = add(add(O, scale(U, u + dot(sub(ax, O), U))), scale(T, 0));
    const pl = b.plate({ key: 'c', desc: 'תושבת פטה', o, x: T, y: N, t, contour: rect(-q.W / 2, 0, q.W / 2, q.H) });
    b.weld(q.m.m.id, pl.id, p.n('a'), b.at(pl, -q.W / 2, 0), b.at(pl, q.W / 2, 0), (2 * q.W) / q.k);
    q.xs.forEach((x, i) => q.ys.forEach((y, k) => b.bolt(`B${i * q.n + k + 1}`, add(b.at(pl, x, y), scale(U, sd.side * t / 2)), scale(U, -sd.side), p.n('d'), t + sd.t, [pl.id, owner(b.site, x, T).id])));
    seatPair(b, b.site, T, p.n('gap'));
  }, check,
};
const ANG = ['L50x5', 'L60x6', 'L70x7', 'L80x8', 'L100x10', 'L120x12', 'L150x15'];
export const cleatAngle: ConnType = {
  key: 'cleatAngle', carries: 'VT', takes: SEAT_TAKES, name: 'תושבת זוויתן', desc: 'זוויתן מרותך לנושא, וברגים דרך גוף הפטה.', families: ['seat'],
  params: [...seatParams, { key: 'angle', label: 'זוויתן', kind: 'profile', profiles: ANG }],
  defaults(s) { const d = plateDefaults(s), { S } = seatGeo(s); const angle = ANG.find((a) => secOf(a).h >= Math.min(140, S.h * 0.6)) ?? 'L150x15'; return { ...d, angle, rows: secOf(angle).h >= Number(d.p) + 2 * Number(d.e) + 10 ? d.rows! : 1, p: d.p!, t: secOf(angle).tw }; },
  fits: (s) => coldFit(s) ?? (seatGeo(s).kind === 'round' ? 'הנושא עגול: אין משטח לזוויתן' : null),
  build(b, p) {
    const q = layout(b.site, p), L = secOf(p.s('angle')), { sd, U, T, N, O } = q, ax = axisAt(b.site, q.q.m), du = dot(sub(ax, O), U), face = sd.web + (sd.side * sd.t) / 2;
    // הרגל העומדת צמודה לגוף הפטה, הרגל השוכבת על הנושא ופונה החוצה
    const c = add(add(O, scale(U, du + face + (sd.side * L.b) / 2)), scale(N, L.h / 2)), W = q.W;
    const s0 = add(c, scale(T, -W / 2)), s1 = add(c, scale(T, W / 2)), f = localFrame({ start: s0, end: s1, refUp: N, rollDeg: 0, mirror: false });
    const m = b.cleat('c', 'תושבת זוויתן', p.s('angle'), s0, s1, N, dot(f.u, scale(U, sd.side)) < 0);
    b.weld(q.m.m.id, m.id, p.n('a'), add(s0, scale(N, -L.h / 2)), add(s1, scale(N, -L.h / 2)), 2 * W);
    const n = p.n('rows'), top = L.h - p.n('e'), ys = Array.from({ length: n }, (_, i) => top - (n - 1 - i) * p.n('p'));
    q.xs.forEach((x, i) => ys.forEach((y, k) => b.bolt(`B${i * n + k + 1}`, add(add(add(O, scale(U, du + face + sd.side * L.tw)), scale(T, x)), scale(N, y)), scale(U, -sd.side), p.n('d'), L.tw + sd.t, [m.id, owner(b.site, x, T).id])));
    seatPair(b, b.site, T, p.n('gap'));
  }, check,
};
/** פטה מסוג I או צינור: ברגים באגף או ריתוך */
export const seatBolts: ConnType = {
  key: 'seatBolts', carries: 'T', name: 'ברגים באגף', desc: 'אגף הפטה מוברג ישירות לאגף הנושא.', families: ['seat'], params: [bolt, mm('gap', 'מרווח בין יחידות הפטה', 2, 60, 1)],
  defaults: (s) => { const { S, m } = seatGeo(s); let d = S.h > 180 ? 16 : 12; while (d > 12 && (gaugeRange(S, d)[0] > gaugeRange(S, d)[1] || gaugeRange(m.s, d)[0] > gaugeRange(m.s, d)[1])) d = 12; return { d, gap: 10 }; },
  fits(s) {
    const { S, m, top, kind } = seatGeo(s);
    if (!S.isI || !top) return 'מיועד לפרופיל I או H עומד';
    if (!m.s.isI || kind !== 'flange') return 'דורש אגף פתוח בנושא';
    return gaugeRange(S, 12)[0] > gaugeRange(S, 12)[1] || gaugeRange(m.s, 12)[0] > gaugeRange(m.s, 12)[1] ? 'האגף צר מדי לברגים' : null;
  },
  build(b, p) {
    const s = b.site, { q, m, N, T, U, S } = seatGeo(s), d = p.n('d'), gr = gaugeRange(S, d), gm = gaugeRange(m.s, d), g = clamp(up5(gr[0]), Math.ceil(gr[0]), Math.floor(gr[1])), ax = axisAt(s, q.m);
    const x = clamp(Math.max(gm[0] / 2, s.sec2 ? p.n('gap') / 2 + edgeFor(d) : 0), gm[0] / 2, Math.max(gm[0] / 2, gm[1] / 2)), bot = add(ax, scale(N, -S.h / 2 + S.tf));
    const pts: [number, number][] = [[x, g / 2], [x, -g / 2], [-x, g / 2], [-x, -g / 2]];
    pts.filter((_, i) => s.sec2 || i === 0 || i === 3).forEach(([a, c], i) => b.bolt(`B${i + 1}`, add(add(bot, scale(T, a)), scale(U, c)), scale(N, -1), d, S.tf + m.s.tf, [owner(s, a, T).id, m.m.id]));
    seatPair(b, s, T, p.n('gap'));
  },
  check: ({ site, p, loads, grade }) => { const r = new Report(), n = site.sec2 ? 4 : 2, d = p.n('d'); if (loads.T === undefined) return r.need('עילוי T').done(); r.add('מתיחת ברגים, בלי כוח חיטוט', (loads.T * 1e3) / n, C.Ft(d, grade), 'EN 1993-1-8 טבלה 3.4'); return r.open('כיפוף האגפים').done(); },
};
export const seatWeld: ConnType = {
  key: 'seatWeld', carries: 'VT', name: 'ריתוך לנושא', desc: 'הפטה מונחת על הנושא ומרותכת משני הצדדים. מתאים לצינורות.', families: ['seat'], params: [throat, mm('gap', 'מרווח בין יחידות הפטה', 0, 60, 1)],
  defaults: (s) => ({ a: Math.max(3, Math.ceil(0.7 * Math.min(6, view(s.sec).s.tw))), gap: 5 }),
  fits: (s) => (view(s.sec).s.cold ? 'פח דק מגולוון: ריתוך פוגע בציפוי. עדיפה תושבת מוברגת' : null),
  build(b, p) {
    const s = b.site, { q, m, N, T, U, S, top } = seatGeo(s), w = Math.min(m.s.b, 200) * 0.45, ax = axisAt(s, q.m), h = (top ? S.h : S.b) / 2, wd = (top ? S.b : S.h) / 2, side = norm(top ? U : q.f.v);
    for (const [i, o] of (s.sec2 ? [s.sec, s.sec2] : [s.sec]).entries()) { const c = add(ax, scale(N, -h)); b.weld(o.id, m.m.id, p.n('a'), add(c, add(scale(side, wd), scale(T, s.sec2 && i ? 0 : -w))), add(c, add(scale(side, wd), scale(T, w))), 4 * w); }
    seatPair(b, s, T, p.n('gap'));
  },
  check: ({ p, loads, steel, site }) => { const r = new Report(), { m, S } = seatGeo(site), w = Math.min(m.s.b, 200) * 0.45; if (loads.T === undefined && loads.V === undefined) return r.need('עילוי T או כוח V').done(); return r.add('ריתוך', Math.hypot(loads.T ?? 0, loads.V ?? 0) * 1e3, 4 * w * p.n('a') * C.fvw(C.steel(steel, S.tw)), 'EN 1993-1-8 4.5.3.3').done(); },
};
