import { add, cross, dot, len, linePlaneT, norm, scale, sub, v3 } from '../../core/vec';
import * as C from '../../checks/ec3';
import { design } from '../../checks/code';
import { baseStiffness, cantilever, flangeArea, split } from '../../checks/base';
import { padRows, rockLimit, soilRotation, type Pad, type PadLoad } from '../../checks/footing';
import { pileRows } from '../../checks/pile';
import { concreteRows, edges, headT, type Block } from '../../checks/anchor';
import { Report } from '../../checks/report';
import { down5, rect, type JointBuilder, type PlateRef, type Pt } from '../builder';
import { bolt, clamp, edgeFor, faceJoint, flag, gaugeRange, HW, holeD, mm, P, thick, throat, up5, wrench, type CheckCtx, type ConnType } from '../conntype';
import { view, type Site } from '../site';
import type { Sec } from '../../profiles/sec';
import type { ConnParams, JointLoads } from '../../model/types';

// ───────── בסיס ─────────
const DOWN = v3(0, 0, -1);
/** שכבת הדיס מתחת לפלטה, מ"מ. עומק העיגון נמדד מתחתית הפלטה, והעומק האפקטיבי מפני הבטון */
const GROUT = 30;
/** טביעת הרגל של העמוד על מישור אופקי */
function footprint(s: Site, z: number) {
  const m = view(s.sec), ex = m.f.ex, k = Math.max(0.25, Math.abs(ex.z)), pl = { point: v3(0, 0, z), normal: v3(0, 0, 1) };
  const O = add(s.sec.start, scale(ex, linePlaneT(s.sec.start, ex, pl) ?? 0));
  const tilt = v3(ex.x, ex.y, 0), tl = Math.hypot(tilt.x, tilt.y);
  let X = v3(m.f.v.x, m.f.v.y, 0);
  if (Math.hypot(X.x, X.y) < 0.3) X = tl > 0.05 ? tilt : v3(1, 0, 0);
  X = norm(X);
  // באלמנט משופע כיוון הגובה מתארך על המישור האופקי
  const a = tl > 0.05 && Math.abs(dot(norm(tilt), X)) > 0.9 ? m.s.h / k : m.s.h, b = tl > 0.05 && Math.abs(dot(norm(tilt), X)) < 0.1 ? m.s.b / k : m.s.b;
  return { m, O, X, Y: cross(v3(0, 0, 1), X), h: a, b, k };
}
/** מיקומי עוגנים סביב מרכז העמוד */
function anchors(h: number, d: number, n: number, inside: boolean, g: number, tilt: number): Pt[] {
  // אלמנט נטוי (לחי מדרגות): העוגנים לצדדים, כדי שלא יהיו מתחתיו
  if (tilt) return (n <= 2 ? [0] : [h / 4, -h / 4]).flatMap((x) => [1, -1].map((s): Pt => [x, s * tilt]));
  if (inside) return n <= 2 ? [[0, g / 2], [0, -g / 2]] : [1, -1].flatMap((sx) => [1, -1].map((sy): Pt => [(sx * Math.max(3 * holeD(d), h * 0.5)) / 2, (sy * g) / 2]));
  const x = h / 2 + wrench(d) + 8, rows = n <= 4 ? [1, -1] : [1, 0, -1];
  return [1, -1].flatMap((sx) => rows.map((sy): Pt => [sx * x, (sy * g) / 2]));
}
/** פלטת מרכוז מתחת לפלטת הבסיס, בבסיס פרקי בלבד. רחבה מספיק לקדחים של העוגנים */
const strip = (p: P) => { const s = 'cs' in p.v ? p.n('cs') : 0; return s ? { s: Math.max(s, up5(3 * (p.n('d') + 6))), t: p.n('ct') } : { s: 0, t: 0 }; };
const baseGeo = (s: Site, p: P) => {
  const t = p.n('t'), f = footprint(s, s.p.z + t + strip(p).t), d = p.n('d'), e = up5(1.5 * (d + 6)), g = p.n('g'), inside = p.b('inside'), pts = anchors(f.h, d, p.n('n'), inside, g, f.k < 0.95 ? f.b / 2 + wrench(d) + 8 : 0);
  const L = up5(Math.max(f.h + 2 * p.n('m'), 2 * Math.max(...pts.map((q) => q[0])) + 2 * e)), W = up5(Math.max(f.b + 2 * p.n('m'), 2 * Math.max(...pts.map((q) => q[1])) + 2 * e));
  return { t, ...f, d, e, g, pts, L, W, inside };
};
function baseBuild(b: JointBuilder, p: P): void {
  const q = baseGeo(b.site, p), { m, O, X, Y, t, L, W, d } = q;
  const pl = b.plate({ key: 'bp', desc: 'פלטת בסיס', o: add(O, v3(0, 0, -t / 2)), x: X, y: Y, t, contour: rect(-L / 2, -W / 2, L / 2, W / 2) });
  const z = strip(p), cs = z.s ? b.plate({ key: 'cp', desc: 'פלטת מרכוז', o: add(O, v3(0, 0, -t - z.t / 2)), x: X, y: Y, t: z.t, contour: rect(-z.s / 2, -W / 2, z.s / 2, W / 2) }) : null;
  if (cs) b.weld(cs.id, pl.id, 4, b.at(cs, z.s / 2, -W / 2), b.at(cs, z.s / 2, W / 2), 2 * W);
  q.pts.forEach((pt, i) => b.anchor(`A${i + 1}`, b.at({ o: O, x: X, y: Y }, pt[0], pt[1]), DOWN, d, HW[d]!.m + HW[d]!.w + 20, p.n('emb'), d + 6, pl, '8.8', { dh: p.n('dh'), t: headT(d, p.n('dh')) }, cs ? [cs] : []));
  b.cut(m.m, b.site.end, O, v3(0, 0, 1));
  b.weld(m.m.id, pl.id, p.n('a'), b.at({ o: O, x: X, y: Y }, -q.h / 2, 0), b.at({ o: O, x: X, y: Y }, q.h / 2, 0), m.s.round ? Math.PI * q.h : 2 * q.h + (m.s.isI ? 4 : 2) * q.b);
  if (p.b('ribs')) ribs(b, q, pl, p.n('ribH'));
  b.notes.push(cs ? `דיס ${GROUT} מ"מ מתחת לפלטת המרכוז בלבד. הרווח שבצדדים נשאר פנוי, ואוטמים אותו בחומר גמיש, כדי שהבסיס יסתובב` : `דיס מתחת לפלטה: ${GROUT} מ"מ, לא מתכווץ`);
}
function ribs(b: JointBuilder, q: ReturnType<typeof baseGeo>, pl: PlateRef, H: number): void {
  const t = Math.max(8, Math.ceil(q.t / 2 / 2) * 2), w = q.L / 2 - q.h / 2 - 5;
  if (w < 40) return;
  ([1, -1] as const).forEach((sg) => {
    const r = b.plate({ key: sg > 0 ? 'r1' : 'r2', desc: 'צלע', o: add(q.O, scale(q.X, (sg * q.h) / 2)), x: scale(q.X, sg), y: v3(0, 0, 1), t, contour: [[15, 0], [w, 0], [w, 25], [25, H], [0, H], [0, 15]] });
    b.weld(r.id, pl.id, 4, b.at(r, 15, 0), b.at(r, w, 0), 2 * (w - 15));
    b.weld(r.id, q.m.m.id, 4, b.at(r, 0, 15), b.at(r, 0, H), 2 * (H - 15));
  });
}
function baseDefaults(s: Site, kind: 'out' | 'in' | 'ribs'): ConnParams {
  const f = footprint(s, s.p.z), S = f.m.s, big = S.h;
  const light = big < 90, d = kind === 'in' ? (big > 220 ? 20 : 16) : light ? 12 : big < 150 ? 16 : big < 320 ? 20 : 24;
  const t = light ? 10 : big < 150 ? 15 : big < 260 ? 20 : big < 380 ? 25 : 30, emb = Math.max(100, 10 * d);
  const g = kind === 'in' ? down5(clamp(0.55 * S.b, gaugeRange(S, d)[0] + 6, Math.max(gaugeRange(S, d)[0] + 6, S.b))) : up5(Math.max(f.b * 0.75, 3 * (d + 6) + (kind === 'ribs' ? 30 : 0)));
  return { d, n: kind === 'in' ? (S.h > 180 ? 4 : 2) : big > 420 ? 6 : 4, t, g, m: 15, emb, a: Math.max(4, Math.min(10, Math.ceil(0.5 * Math.max(S.tf, S.tw)))), inside: kind === 'in', ribs: kind === 'ribs', ribH: up5(Math.max(120, S.h * 0.6)), dh: up5(3 * d), fL: 0, fW: 0, fH: 0, rebar: false };
}
/** ה-T-stub של הפלטה בצד המתוח: כמה צדדים, מרחק מהריתוך ואורך אפקטיבי */
const pullStub = (q: ReturnType<typeof baseGeo>, p: P) => {
  const S = q.m.s, n = q.pts.length, m = q.inside ? (q.g - S.tw) / 2 - 0.8 * Math.SQRT2 * p.n('a') : wrench(q.d) + 8 - 0.8 * Math.SQRT2 * p.n('a'), e = q.inside ? (q.W - q.g) / 2 : q.e, side = q.inside && n <= 2 ? 1 : 2;
  return { m, side, L: q.inside ? C.leffRow(m, e) : C.leffExt(m, e, (q.W - q.g) / 2, q.g, q.W) };
};
const tension = (r: Report, q: ReturnType<typeof baseGeo>, p: P, T: number, steel: string) => {
  const n = q.pts.length, d = q.d, mp = C.steel(steel, q.t);
  r.add('מתיחת פלדת העוגן', T / n, 0.85 * C.Ft(d, '8.8'), 'EN 1993-1-8 טבלה 3.4; 0.85 לתבריג חתוך');
  const { m, side, L } = pullStub(q, p), nb = n / side;
  // בבסיס אין כוח חיטוט כשהעוגן ארוך: מנגנון 1 ו-2 מוחלף ב-2Mpl/m (6.2.4.1, טבלה 6.2)
  r.add('כיפוף פלטת הבסיס בעקירה', T / side, Math.min((2 * 0.25 * L.l1 * q.t ** 2 * mp.fy) / m, nb * 0.85 * C.Ft(d, '8.8')), 'EN 1993-1-8 טבלה 6.2, ללא כוח חיטוט');
};
/** זרימת גזירה בריתוך היקפי מפיתול, N/mm. בפרופיל I: צמד כוחות באגפים. */
const twist = (S: Sec, Mx: number) => (!Mx ? 0 : S.round ? (2 * Mx) / (Math.PI * S.h ** 2) : S.isI ? Mx / ((S.h - S.tf) * 2 * S.b) : Mx / (2 * S.h * S.b));
function baseCheck({ site, p, loads, steel, fck }: CheckCtx) {
  const r = new Report(), q = baseGeo(site, p), S = q.m.s, mp = C.steel(steel, q.t), f = C.fjd(fck), n = q.pts.length;
  if (loads.C === undefined) r.need('לחיצה C (אם אין, כתבו 0)');
  if (loads.V === undefined) r.need('גזירה V');
  if (loads.T === undefined) r.need('עקירה T (אם אין, כתבו 0)');
  const load = padLoad(loads), pad = padOf(p), D = design(), known = D.found === 'pad' && pad.L && pad.W && pad.H, cap = loads.rocks && known ? rockLimit(pad, load, D.ground, D.factors.Gsup) : Infinity, M = Math.min(cap, load.M), N = ((loads.C ?? 0) - (loads.T ?? 0)) * 1e3, zT = Math.max(...q.pts.map((x) => x[0])), zC = (q.h - S.tf) / 2, k = M && S.isI && !tilted(q) ? split(N, M, zT, zC) : null, row = q.pts.filter((x) => x[0] > zT - 1);
  if (M && !k) r.open('מומנט בבסיס: נבדק לעמוד I או H אנכי בלבד. נדרש תכן בסיס רתום');
  if (k) {
    const A = flangeArea({ h: q.h, b: q.b, tf: S.tf, t: q.t, L: q.L, W: q.W, fy: mp.fy, fjd: f });
    if (k.C) r.add('לחיצת בטון מתחת לאגף, עם מומנט', k.C, A.beff * A.leff * f, 'EN 1993-1-8 6.2.8, 6.2.5', 'kN', `בליטה אפקטיבית ${cantilever(q.t, mp.fy, f).toFixed(0)} מ"מ`);
    // כוח באגף: צמד המומנט ועוד חלקו בכוח הצירי
    r.add('ריתוך האגף לפלטה, מומנט', M / (S.h - S.tf) + Math.max(0, -N) / 2, (2 * S.b - S.tw - 2 * S.r) * p.n('a') * C.fvw(C.steel(steel, S.tf)), 'EN 1993-1-8 4.5.3.3');
  }
  /** המתיחה כאילו שתי השורות מתוחות כמו החזקה מביניהן */ const T = k ? (row.length === q.pts.length ? 1 : 2) * k.T : (loads.T ?? 0) * 1e3;
  const cz = strip(p);
  if (cz.s && loads.C !== undefined) {
    const Ns = loads.C * 1e3, c = cantilever(q.t, mp.fy, f); r.add('לחיצת בטון מתחת לפלטת המרכוז', Ns, cz.s * Math.min(q.W, S.tw + 2 * c) * f, 'EN 1993-1-8 6.2.5', 'kN', `רצועה ${cz.s} מ"מ, בליטה אפקטיבית ${c.toFixed(0)} מ"מ מכל צד של הגוף`);
    // האגפים אינם יושבים על הרצועה, ולכן כל הכוח עובר בגוף
    r.add('גוף העמוד מעל פלטת המרכוז', Ns, S.tw * (cz.s + 2 * q.t) * C.steel(steel, S.tw).fy, 'EN 1993-1-1 6.2.4', 'kN', 'פיזור של 1:1 בפלטת הבסיס');
    r.add('ריתוך פלטת המרכוז, גזירה', (loads.V ?? 0) * 1e3, 2 * q.W * 4 * C.fvw(mp), 'EN 1993-1-8 4.5.3.3');
    r.open(`הבסיס מסתובב עד ${((cz.t / (q.L / 2)) * 1000).toFixed(0)} מיליראד לפני שהפלטה נוגעת בדיס. סיבוב העמוד לא הושווה לערך הזה`, 'מעבר הכוח מאגפי העמוד לגוף מעל פלטת המרכוז');
  } else if (loads.C !== undefined && !(k && k.both !== 'c')) {
    const R = S.isI ? C.basePlateAxial({ h: q.h, b: q.b, tw: S.tw, tf: S.tf }, q.W, q.L, q.t, mp.fy, f) : S.hollow ? C.basePlateHollow(q.h, q.b, S.tw, S.round, q.W, q.L, q.t, mp.fy, f) : null;
    if (R === null) r.open('לחיצה: שטח אפקטיבי לחתך זה אינו מחושב');
    else r.add('לחיצת בטון וכיפוף הפלטה', loads.C * 1e3, R, 'EN 1993-1-8 6.2.5');
  }
  if (T) tension(r, q, p, T, steel);
  if (loads.V !== undefined) {
    const V = loads.V * 1e3, Vr = C.anchorShear(q.d, '8.8');
    // פיתול: הכוח בעוגן הרחוק, בכיוון המחמיר
    const Mx = Math.abs(loads.Mx ?? 0) * 1e6, cx = q.pts.reduce((a, x) => a + x[0], 0) / n, cy = q.pts.reduce((a, x) => a + x[1], 0) / n, rr = q.pts.map((x) => Math.hypot(x[0] - cx, x[1] - cy)), Fv = V / n + (Mx * Math.max(...rr)) / rr.reduce((a, x) => a + x * x, 0);
    r.add('גזירת עוגנים', Fv, Vr, 'EN 1993-1-8 6.2.2(7)', 'kN', 'הקדחים גדולים: נדרשות דיסקיות מרותכות או מילוי, אחרת הגזירה בחיכוך בלבד');
    r.add('חיכוך בלבד', V, 0.2 * (loads.C ?? 0) * 1e3 || 1e-9, 'EN 1993-1-8 6.2.2(6)', 'kN', 'מידע: אם עובר, אין צורך בעוגנים לגזירה');
    if (T) r.add('עוגן: גזירה עם מתיחה', Fv / Vr + T / n / (1.4 * 0.85 * C.Ft(q.d, '8.8')), 1, 'EN 1993-1-8 טבלה 3.4', '');
  }
  if (loads.V !== undefined || loads.T) {
    const lw = S.round ? Math.PI * S.h : 2 * S.h + (S.isI ? 4 : 2) * S.b;
    r.add('ריתוך העמוד לפלטה', Math.hypot(loads.V ?? 0, loads.T ?? 0) * 1e3 + lw * twist(S, Math.abs(loads.Mx ?? 0) * 1e6), lw * p.n('a') * C.fvw(C.steel(steel, S.tw)), 'EN 1993-1-8 4.5.3.3');
  }
  const up = Math.max(0, -N); const sound = anchorage(r, q, p, k ? (k.both === 't' ? up : k.T) : (loads.T ?? 0) * 1e3, (loads.V ?? 0) * 1e3, fck, !!loads.Mx, k ? (k.both === 't' ? { p: q.pts, e: M / up } : { p: row, e: 0 }) : undefined);
  if (loads.rocks) { if (cap < load.M) r.rule('היסוד אינו מתרומם בקצה', false, `בצירופים עם קפיץ המומנט ביסוד מוגבל ל-${(cap / 1e6).toFixed(0)} kNm מתוך ${(load.M / 1e6).toFixed(0)}. היסוד מסתובב, והבסיס מתנהג כפרק`, 'שיווי משקל של היסוד'); }
  // בבסיס פרקי הלחיצה יכולה לנדוד עד שפת פלטת המרכוז
  else if (sound) footing(r, q, p, footLoad(p, loads));
  return soften(r);
}
const tilted = (q: ReturnType<typeof baseGeo>) => q.k < 0.98;
/** מידות היסוד: של הצומת, ובלעדיהן של הפרויקט. 0: לא ידוע */
export const padOf = (p: P): Pad => { const F = design().foot; return { L: p.n('fL') || F.L, W: p.n('fW') || F.W, H: p.n('fH') || F.H }; };
/** הכוחות על ראש היסוד. N, N·mm */
export const padLoad = (l: JointLoads): PadLoad => ({ N: ((l.C ?? 0) - (l.T ?? 0)) * 1e3, M: Math.max(l.M ?? 0, l.Mr ?? 0) * 1e6, Hy: (l.Vy ?? 0) * 1e3, Hx: Math.sqrt(Math.max(0, (l.V ?? 0) ** 2 - (l.Vy ?? 0) ** 2)) * 1e3, dN: (l.dN ?? 0) * 1e3 });
/** הכוחות על היסוד מהפרט הזה */
export const footLoad = (p: P, l: JointLoads): PadLoad => { const q = padLoad(l), s = strip(p).s; return s ? { ...q, M: q.M + ((l.C ?? 0) * 1e3 * s) / 2 } : q; };
function footing(r: Report, q: ReturnType<typeof baseGeo>, p: P, l: PadLoad): void {
  const F = padOf(p), D = design(); if (!(F.L && F.W && F.H)) return;
  if (tilted(q)) { r.open('יסוד של אלמנט נטוי: לא נבדק'); return; }
  const pile = D.found === 'pile'; for (const x of pile ? pileRows(F, l, D) : padRows(F, l, D.ground, D.factors.Gsup)) r.add(x.name, x.Ed, x.Rd, x.ref, x.unit, x.note);
  if (D.ground.tie) r.open('הכוח האופקי ביסוד סומן כנישא ברצפה או בקורת קשר. הקשר עצמו לא נבדק');
  if (pile) r.open('כלונס: שקיעה, גזירה וחישוקים, חיבור הזיון לראש, זיון הראש, ומשיכה החוצה מתפיחה. ערכי הקרקע הם ערכי התחלה עד דוח קרקע'); else r.open('יסוד: זיון, שקיעה ותפיחה של חרסית, ודוח קרקע. ערכי הקרקע הם ערכי התחלה');
}
/** הקשיחות של הבסיס: הפרט והקרקע בטור. חסם עליון, למומנט שהעוגנים והיסוד יקבלו */
const baseStiff: ConnType['stiff'] = ({ site, p, steel }) => {
  const q = baseGeo(site, p), S = q.m.s; if (!S.isI || tilted(q) || q.pts.every((x) => Math.abs(x[0]) < 1)) return null;
  const D = design(), zT = Math.max(...q.pts.map((x) => x[0])), s = pullStub(q, p), H = HW[q.d]!, F = padOf(p);
  // אורך ההתארכות, טבלה 6.11: 8d בבטון, הדיס, הפלטה, הדיסקית וחצי האום
  const k = baseStiffness({ h: q.h, b: q.b, tf: S.tf, t: q.t, L: q.L, W: q.W, fy: C.steel(steel, q.t).fy, fjd: C.fjd(D.fck), fck: D.fck, n: q.pts.filter((x) => x[0] > zT - 1).length, d: q.d, zT, leff: s.L.l1, m: s.m, Lb: 8 * q.d + GROUT + q.t + H.w + H.m / 2 }), soil = D.found === 'pile' ? null : soilRotation(F, D.ground), S1 = soil === null ? k.S : 1 / (1 / k.S + 1 / soil), out = { ...k, S: S1, ...(soil === null ? {} : { soil }) };
  return { norm: out, rev: out };
};
/** העיגון בבטון, EN 1992-4. היסוד ממורכז על העמוד. מידה שלא נמסרה: הבטון נחשב רחב, ולכן כשל הוא כשל ועמידה אינה מסקנה */
function anchorage(r: Report, q: ReturnType<typeof baseGeo>, p: P, T: number, V: number, fck: number, twisted: boolean, pull?: { p: Pt[]; e: number }): boolean {
  const { L: fL, W: fW, H: fH } = padOf(p), half = (v: number, s: 1 | -1) => (v ? (s * v) / 2 : null), b: Block = { x0: half(fL, -1), x1: half(fL, 1), y0: half(fW, -1), y1: half(fW, 1), h: fH || null }, hef = p.n('emb') - GROUT, lost = [...(fL ? [] : ['אורך']), ...(fW ? [] : ['רוחב']), ...(fH ? [] : ['גובה'])];
  if ((fL && fL < q.L) || (fW && fW < q.W)) { r.add('פלטת הבסיס חורגת מהיסוד', Math.max(fL ? q.L / fL : 0, fW ? q.W / fW : 0), 1, 'גאומטריה', ''); return false; }
  if (fH && fH < hef + headT(q.d, p.n('dh')) + 50) { r.add('העוגן ארוך מגובה היסוד', (hef + headT(q.d, p.n('dh')) + 50) / fH, 1, 'גאומטריה', '', 'כולל כיסוי של 50 מ"מ מתחת לראש'); return false; }
  if (Math.min(...edges(q.pts, b)) < p.n('dh') / 2 + 25) { r.add('ראש העוגן קרוב מדי לשפת היסוד', (p.n('dh') / 2 + 25) / Math.max(1, Math.min(...edges(q.pts, b))), 1, 'גאומטריה', '', 'כיסוי של 25 מ"מ לפחות'); return false; }
  const all = concreteRows({ d: q.d, dh: p.n('dh'), hef, fck, cracked: true }, q.pts, b, T, V, pull), byBar = /חרוט|השפה|מתיחה עם/;
  for (const x of all) if (!(p.b('rebar') && byBar.test(x.name))) r.add(x.name, x.Ed, x.Rd, x.ref, x.unit, x.note);
  if (p.b('rebar') && all.length) r.open('זיון שמעביר את כוח העוגנים ליסוד, EN 1992-4 7.2.1.9 ו-7.2.2.6: סומן שהוא באחריות מתכנן היסוד. עקירת חרוט ושבירת שפה לא נבדקו כאן');
  if (lost.length && all.length) r.open(`מידות היסוד לא נמסרו (${lost.join(', ')}). הבטון נבדק כאילו הוא רחב ועמוק, ולכן העיגון עדיין לא הוכח`);
  if (twisted && V) r.open('בטון: תוספת הגזירה מפיתול העמוד');
  if (all.length) r.open('סדיקה לאורך (splitting), EN 1992-4 7.2.1.7');
  return true;
}
/** שורת "חיכוך בלבד" היא מידע ואינה כשל */
function soften(r: Report) {
  const d = r.done(), rows = d.rows.filter((x) => x.name !== 'חיכוך בלבד'), fr = d.rows.find((x) => x.name === 'חיכוך בלבד');
  const mx = rows.reduce((m, x) => Math.max(m, x.util), 0), gov = rows.find((x) => x.util === mx);
  return { ...d, rows, rules: fr ? [...d.rules, { name: 'הגזירה עוברת בחיכוך בלבד', ok: fr.util <= 1, detail: `V=${fr.Ed.toFixed(1)}, חיכוך=${fr.Rd.toFixed(1)} kN`, ref: fr.ref }] : d.rules, maxUtil: mx, status: mx > 1 ? 'fail' as const : !rows.length || d.missing.length ? 'none' as const : 'partial' as const, ...(gov ? { governing: gov.name } : {}) };
}
const baseParams = [bolt, { key: 'n', label: 'מספר עוגנים', kind: 'int' as const, min: 2, max: 6, step: 2 }, thick(), mm('g', 'מרחק עוגנים לרוחב', 40, 800), mm('m', 'שוליים סביב העמוד', 5, 200), { ...mm('emb', 'עומק עיגון', 60, 1200, 10), hint: 'מתחתית הפלטה עד ראש העוגן, כולל 30 מ"מ דיס' }, mm('dh', 'קוטר ראש העוגן', 20, 250), throat,
  mm('fL', 'יסוד: אורך, בכיוון גובה העמוד', 0, 10000, 50, '0: לפי ההגדרות ההנדסיות. היסוד ממורכז על העמוד'), mm('fW', 'יסוד: רוחב', 0, 10000, 50, '0: לפי ההגדרות ההנדסיות'), mm('fH', 'יסוד: גובה', 0, 5000, 50, '0: לפי ההגדרות ההנדסיות'), flag('rebar', 'זיון ביסוד נושא את כוח העוגנים', 'באחריות מתכנן היסוד. עקירת חרוט ושבירת שפה לא ייבדקו כאן, ויירשמו כפתוחות')];
const baseFit = (s: Site) => { const S = view(s.sec).s; return S.cold ? 'פרופיל דק: לא מיועד לבסיס' : Math.abs(view(s.sec).f.ex.z) < 0.25 ? 'האלמנט כמעט אופקי' : null; };
export const base4: ConnType = {
  key: 'base4', carries: 'VTCM', takes: ['Mx', 'Vy'], name: 'פלטת בסיס', desc: 'פלטה עם עוגנים מחוץ לעמוד. קלה להרכבה ולפילוס.', families: ['base'],
  params: baseParams, defaults: (s) => baseDefaults(s, 'out'), fits: baseFit, build: baseBuild, check: baseCheck, stiff: baseStiff,
};
export const baseRibs: ConnType = {
  key: 'baseRibs', carries: 'VTCM', takes: ['Mx', 'Vy'], name: 'פלטת בסיס עם צלעות', desc: 'כמו פלטת בסיס, עם צלעות שמקשיחות את הפלטה באזור העוגנים.', families: ['base'],
  params: [...baseParams, mm('ribH', 'גובה צלע', 60, 500)], defaults: (s) => baseDefaults(s, 'ribs'), fits: (s) => baseFit(s) ?? (Math.abs(view(s.sec).f.ex.z) < 0.98 ? 'צלעות מתאימות לעמוד אנכי' : view(s.sec).s.round ? 'צלעות לא נתמכות בצינור עגול' : null), build: baseBuild, check: baseCheck, stiff: baseStiff,
};
export const baseIn: ConnType = {
  key: 'baseIn', carries: 'VTCM', takes: ['Mx', 'Vy'], name: 'בסיס עם עוגנים פנימיים', desc: 'עוגנים בין אגפי העמוד ופלטה קטנה. בסיס פרקי.', families: ['base'],
  params: baseParams, defaults: (s) => baseDefaults(s, 'in'),
  fits: (s) => { const S = view(s.sec).s; return baseFit(s) ?? (!S.isI ? 'דורש עמוד I או H' : gaugeRange(S, 16)[0] + 10 > S.b - 30 ? 'אין מקום לעוגנים בין האגפים' : null); }, build: baseBuild, check: baseCheck, stiff: baseStiff,
};

export const basePin: ConnType = {
  key: 'basePin', carries: 'VTC', takes: ['Mx', 'Vy'], pinned: true, name: 'בסיס פרקי עם פלטת מרכוז', desc: 'שני עוגנים על ציר העמוד, ורצועת פלדה צרה מתחת לפלטה. הבסיס מסתובב ואינו מעביר מומנט ליסוד.', families: ['base'],
  params: [...baseParams.filter((x) => x.key !== 'n'), mm('cs', 'רוחב פלטת המרכוז', 60, 200), { ...thick('עובי פלטת המרכוז'), key: 'ct' }],
  defaults: (s) => ({ ...baseDefaults(s, 'in'), n: 2, inside: true, d: view(s.sec).s.h > 250 ? 24 : 20, emb: view(s.sec).s.h > 250 ? 350 : 300, dh: view(s.sec).s.h > 250 ? 75 : 60, cs: 100, ct: 20 }),
  fits: (s) => (view(s.sec).f.ex.z < 0.98 && view(s.sec).f.ex.z > -0.98 ? 'מיועד לעמוד אנכי' : view(s.sec).s.h < 140 ? 'העמוד קטן מדי לפלטת מרכוז' : baseIn.fits(s)), build: baseBuild, check: baseCheck,
};

// ───────── ראש עמוד מתחת לקורה ─────────
const capGeo = (s: Site, p: P) => {
  const j = faceJoint(s), N = j.face.N, E = j.m.f.ex, W = norm(cross(N, E)), S = j.s.s, along = Math.abs(dot(j.s.f.v, E)) > 0.7;
  const he = (along ? S.h : S.b) / 2 / Math.max(0.4, j.cos), hw = (along ? S.b : S.h) / 2, d = p.n('d'), a = he + wrench(d) + 4, g = p.n('g');
  // הברגים ממורכזים על הקורה, גם כשהעמוד מוסט ממנה
  const c0 = -dot(sub(j.O, j.m.m.start), W), y0 = Math.min(-hw - 5, c0 - g / 2 - edgeFor(d)), y1 = Math.max(hw + 5, c0 + g / 2 + edgeFor(d));
  return { j, N, E, W, S, he, hw, d, a, g, c0, y0, y1, L: 2 * a + 2 * edgeFor(d) };
};
export const cap: ConnType = {
  key: 'cap', carries: 'VTC', takes: ['Mx'], name: 'פלטת ראש', desc: 'פלטה על ראש העמוד וברגים לאגף התחתון של הקורה.', families: ['cap'],
  params: [bolt, thick(), mm('g', 'מרחק בין טורי ברגים', 40, 400), throat, flag('stiff', 'מקשחים בקורה מעל העמוד')],
  defaults(s) {
    const j = faceJoint(s), M = j.m.s;
    let d = j.s.s.h < 100 ? 12 : M.h < 250 ? 16 : 20;
    while (d > 12 && gaugeRange(M, d)[0] > gaugeRange(M, d)[1]) d = d === 20 ? 16 : 12;
    const r = gaugeRange(M, d);
    return { d, t: d >= 20 ? 20 : d >= 16 ? 15 : 10, g: clamp(up5((r[0] + r[1]) / 2), Math.ceil(r[0]), Math.floor(r[1])), a: Math.max(3, Math.ceil(0.5 * j.s.s.tf)), stiff: M.h >= 200 && j.s.s.h >= 100 };
  },
  fits(s) {
    const j = faceJoint(s);
    if (!j.m.s.isI) return 'דורש קורה מסוג I או H, כדי להגיע לאומים באגף';
    if (j.face.kind !== 'flange') return 'העמוד לא מגיע לאגף הקורה';
    const r = gaugeRange(j.m.s, 12);
    return r[0] > r[1] ? 'אגף הקורה צר מדי לשני טורי ברגים' : j.cos < 0.7 ? 'הזווית חדה מדי' : null;
  },
  build(b, p) {
    const q = capGeo(b.site, p), { j, N, E, W, d, a, g } = q, t = p.n('t'), o = add(j.O, scale(N, t / 2));
    const pl = b.plate({ key: 'cp', desc: 'פלטת ראש', o, x: E, y: W, t, contour: rect(-q.L / 2, q.y0, q.L / 2, q.y1) });
    [1, -1].forEach((sx, i) => [1, -1].forEach((sy, k) => b.bolt(`B${2 * i + k + 1}`, b.at({ o: add(j.O, scale(N, t)), x: E, y: W }, sx * a, q.c0 + (sy * g) / 2), scale(N, -1), d, t + j.m.s.tf, [pl.id, j.m.m.id])));
    b.cut(j.s.m, b.site.end, add(j.O, scale(N, t)), N);
    b.weld(j.s.m.id, pl.id, p.n('a'), b.at(pl, -q.he, 0), b.at(pl, q.he, 0), j.s.s.round ? Math.PI * j.s.s.h : 2 * j.s.s.h + (j.s.s.isI ? 4 : 2) * j.s.s.b);
    if (p.b('stiff')) {
      const M = j.m.s, depth = M.h - 2 * M.tf, w = Math.floor((M.b - M.tw) / 2 - 2), k = Math.ceil(M.r + 2), mid = add(j.O, scale(N, -M.h / 2)), ts = Math.max(8, Math.ceil(j.s.s.tf / 2) * 2), xs = j.s.s.isI && dot(j.s.f.v, E) ** 2 > 0.5 ? [q.he - j.s.s.tf / 2, -q.he + j.s.s.tf / 2] : [0];
      // קצה הקורה: מקשח שחורג מהקורה לא נבנה
      const L = Math.hypot(...Object.values(sub(j.m.m.end, j.m.m.start)) as [number, number, number]);
      xs.filter((x) => b.site.t + x > 20 && b.site.t + x < L - 20).forEach((x, i) => ([1, -1] as const).forEach((sg) => {
        const st = b.plate({ key: `S${i + 1}${sg > 0 ? 'a' : 'b'}`, desc: 'מקשח', o: add(add(mid, scale(E, x)), scale(W, q.c0 + (sg * M.tw) / 2)), x: N, y: scale(W, sg), t: ts, contour: [[-depth / 2 + k, 0], [depth / 2 - k, 0], [depth / 2, k], [depth / 2, w], [-depth / 2, w], [-depth / 2, k]] });
        b.weld(j.m.m.id, st.id, 4, b.at(st, -depth / 2, 0), b.at(st, depth / 2, 0), 2 * (depth + 2 * w - 4 * k));
      }));
    }
  },
  check({ site, p, loads, steel, grade }) {
    const r = new Report(), q = capGeo(site, p), { j, d, S } = q, M = C.iSec(j.m.s), t = p.n('t');
    if (loads.C === undefined) r.need('לחיצה C (אם אין, כתבו 0)');
    if (loads.V === undefined) r.need('גזירה V');
    if (loads.C && !p.b('stiff')) {
      // פיזור 1:1 דרך הפלטה, רק עד קצה הקורה
      const L = len(sub(j.m.m.end, j.m.m.start)), lo = Math.max(-site.t, -q.he - t), hi = Math.min(L - site.t, q.he + t), end = Math.max(0, Math.min(site.t + lo, L - site.t - hi));
      r.add('גוף הקורה מעל העמוד', loads.C * 1e3, C.patchLoad(M, hi - lo, C.steel(steel, M.tw).fy, end), 'EN 1993-1-5 6.2');
    }
    if (loads.C && p.b('stiff')) r.open('מקשחים מעל העמוד: קריסת המקשח לא נבדקה');
    const Mx = Math.abs(loads.Mx ?? 0) * 1e6, T = (loads.T ?? 0) * 1e3;
    if (loads.V !== undefined) r.add('גזירת ברגים', (loads.V * 1e3) / 4 + Mx / (4 * Math.hypot(q.a, q.g / 2)), C.FvWithTension(C.Fv(d, grade), ((loads.T ?? 0) * 1e3) / 4, C.Ft(d, grade)), 'EN 1993-1-8 טבלה 3.4');
    if (loads.T) { r.add('מתיחת ברגים, בלי כוח חיטוט', (loads.T * 1e3) / 4, C.Ft(d, grade), 'EN 1993-1-8 טבלה 3.4'); 
      // שני הברגים בכל צד הם T-stub בולט מעבר לעמוד. באגף הקורה כל זוג עומד לבדו.
      const mp = C.steel(steel, t), mf = C.steel(steel, M.tf), Ft = C.Ft(d, grade), W = q.y1 - q.y0, ex = edgeFor(d), m = wrench(d) + 4 - 0.8 * Math.SQRT2 * p.n('a'), mc = (q.g - M.tw) / 2 - 0.8 * M.r, ec = (M.b - q.g) / 2;
      r.add('כיפוף פלטת הראש בעילוי', T / 2, C.tstub(C.leffExt(m, ex, (W - q.g) / 2, q.g, W), t, mp.fy, m, ex, Math.min(Ft, C.Bp(d, t, mp.fu))), 'EN 1993-1-8 6.2.4');
      const L = C.leffRow(mc, ec);
      if (mc > 0 && ec > 0) r.add('כיפוף אגף הקורה בעילוי', T / 2, Math.min(C.tstub(L, M.tf, mf.fy, mc, ec, Math.min(Ft, C.Bp(d, M.tf, mf.fu))), C.colWebTension(M, L.l1, mf.fy)), 'EN 1993-1-8 6.2.4, 6.2.6.3'); else r.open('כיפוף אגף הקורה בעילוי'); }
    if (loads.V || T || Mx) { const lw = S.round ? Math.PI * S.h : 2 * S.h + (S.isI ? 4 : 2) * S.b; r.add('ריתוך העמוד לפלטת הראש', Math.hypot((loads.V ?? 0) * 1e3, T) + lw * twist(S, Mx), lw * p.n('a') * C.fvw(C.steel(steel, S.tw)), 'EN 1993-1-8 4.5.3.3'); }
    if (loads.M) r.open('מומנט בראש העמוד לא נבדק');
    return r.done();
  },
};
