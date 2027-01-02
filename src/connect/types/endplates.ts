import { sec as secOf } from '../../profiles/sec';
import { add, cross, dot, norm, scale, sub, type Vec3 } from '../../core/vec';
import * as C from '../../checks/ec3';
import { endPlateResistance, type EndPlateInput } from '../../checks/endplate';
import { endPlateStiffness } from '../../checks/stiffness';
import { tipRule } from '../../checks/member/haunch';
import { Report, type StrengthReport } from '../../checks/report';
import { clearWeb, type Sec } from '../../profiles/sec';
import { down5, rect, spread, type JointBuilder, type PlateRef, type Pt } from '../builder';
import { bolt, clamp, edgeFor, faceJoint, flag, gap, gaugeRange, HW, holeD, mm, P, pitch, pitchFor, rows, thick, throat, up5, wrench, type CheckCtx, type ConnType, type FaceJoint } from '../conntype';
import { deg, endPoint, view, type MemberView, type Site } from '../site';
import { mateId } from '../twin';
import type { ConnParams, JointLoads, Member } from '../../model/types';
import { copeFor, notchRows, supportFace, webZone } from './fin';

/** פריסת שורות ברגים בפלטת קצה: שורה מחוץ לאגף (אם הפלטה בולטת), שורה מתחתיו, ושורות ביניים במרווח שווה */
export interface PlateRows { y0: number; y1: number; rows: number[]; m1: number }
export function plateRows(hT: number, hB: number, tf: number, d: number, inner: number, extT: boolean, extB: boolean, aF: number): PlateRows {
  const e = edgeFor(d), m1 = up5(HW[d]!.D / 2 + aF * 1.41 + 6), lim = Math.max(m1, wrench(d));
  const out: number[] = [];
  if (extT) out.push(hT + lim);
  const a = hT - tf - lim, b = hB + tf + lim;
  // כשאין גובה לשתי שורות במרווח תקני, נשארת שורה אחת באמצע
  const n = Math.max(1, Math.min(inner, Math.floor((a - b) / (2.4 * holeD(d)) + 1)));
  if (n === 1) out.push(a - b > 0 && inner > 1 ? (a + b) / 2 : (a + b) / 2);
  else for (let i = 0; i < n; i++) out.push(a - ((a - b) * i) / (n - 1));
  if (extB) out.push(hB - lim);
  return { y1: extT ? hT + lim + e : hT + 10, y0: extB ? hB - lim - e : hB - 10, rows: out, m1: lim };
}

const plateBolt = (h: number) => (h < 170 ? 12 : h < 260 ? 16 : h < 450 ? 20 : 24);
const flangeWeld = (S: Sec, steel = 'S275') => Math.max(3, Math.min(12, Math.ceil(C.fullStrengthA(S.tf, C.steel(steel, S.tf)))));
const webWeld = (S: Sec) => Math.max(3, Math.min(8, Math.ceil(0.5 * S.tw)));

// ───────── קורה לעמוד ─────────
const main = (s: Site, p: P) => {
  const j = faceJoint(s), S = j.s.s, tp = p.n('t'), d = p.n('d'), cs = Math.cos((j.slope * Math.PI) / 180), k = Math.tan((j.slope * Math.PI) / 180);
  const hv = S.h / cs, c = k * tp, hH = p.v.hH === undefined ? 0 : p.n('hH');
  const hT = c + hv / 2, hB = c - hv / 2, tf = S.tf / cs;
  const pr = plateRows(hT, hB - hH, tf, d, p.n('rows'), p.b('extT'), p.b('extB'), p.n('aF'));
  // בחיבור עם ברך: שורה שנופלת על האגף התחתון של הקורה עולה מעליו
  if (hH) pr.rows = pr.rows.map((y) => (y > hB - pr.m1 && y < hB + tf + pr.m1 ? hB + tf + pr.m1 : y)).filter((y, i, l) => !i || l[i - 1]! - y >= 2.4 * holeD(d));
  return { j, S, tp, d, cs, k, hv, hT, hB, tf, hH, pr, bp: p.n('bp'), g: p.n('g') };
};
function mainDefaults(s: Site, haunch: boolean): ConnParams {
  const j = faceJoint(s), S = j.s.s, M = j.m.s, onFlange = j.face.kind === 'flange';
  let d = plateBolt(S.h);
  const wide = onFlange ? M.b : clearWeb(M);
  let gr = range(j, d);
  while (d > 12 && gr[0] > gr[1]) { d = d === 24 ? 20 : d === 20 ? 16 : 12; gr = range(j, d); }
  const bp = Math.min(up5(Math.max(S.b + 10, gr[0] + 2.4 * holeD(d))), Math.floor(wide)), g = clamp(down5(clamp(0.55 * bp, gr[0], gr[1])), Math.ceil(gr[0]), Math.floor(gr[1]));
  return { d, rows: haunch && S.h > 400 ? 4 : S.h > 330 || haunch ? 3 : 2, t: d >= 24 ? 25 : d >= 20 ? 20 : 15, bp, g, extT: false, extB: false, aF: flangeWeld(S), aW: webWeld(S), stiff: onFlange && M.isI && haunch, ...(haunch ? { hH: up5(S.h * 0.9), hL: Math.round((S.h * 3) / 50) * 50 } : {}) };
}
function range(j: FaceJoint, d: number): [number, number] {
  const a = gaugeRange(j.s.s, d), M = j.m.s;
  if (j.face.kind === 'flange') { const b = gaugeRange(M, d); return [Math.max(a[0], b[0]), Math.min(b[1], 1e4)]; }
  return [a[0], clearWeb(M) - 2.4 * holeD(d)];
}
function mainFits(s: Site): string | null {
  const j = faceJoint(s);
  if (!j.s.s.isI) return 'דורש קורה מסוג I או H';
  if (!j.m.s.open) return 'בעמוד חלול אי אפשר להדק אום מבפנים; בחרו פלטות משני הצדדים';
  if (j.face.kind === 'web' && !j.m.s.isI) return 'לא נתמך בגוף של פרופיל U';
  if (Math.abs(j.skew) > 12) return 'הקורה אינה ניצבת לפאת העמוד בתכנית';
  if (Math.abs(j.slope) > 45) return 'השיפוע תלול מדי';
  const r = range(j, 12);
  if (r[0] > r[1]) return 'פאת הנושא צרה מדי לשני טורי ברגים';
  if (j.face.kind === 'web' && j.s.s.b > clearWeb(j.m.s)) return 'הקורה רחבה מהמרווח בין אגפי העמוד';
  return null;
}
/** מקשחים בעמוד מול אגפי הקורה */
function stiffeners(b: JointBuilder, m: MemberView, O: Vec3, X: Vec3, Y: Vec3, levels: number[], t: number, a: number, key = 'S'): void {
  if (!m.s.isI) return;
  const depth = m.s.h - 2 * m.s.tf, w = Math.floor((m.s.b - m.s.tw) / 2 - 2), k = Math.ceil(m.s.r + 2), mid = add(O, scale(X, -m.s.h / 2)), Z = cross(X, Y);
  levels.forEach((y, i) => ([1, -1] as const).forEach((sg) => {
    const z0 = sg * (m.s.tw / 2);
    const pl = b.plate({ key: `${key}${i + 1}${sg > 0 ? 'a' : 'b'}`, desc: 'מקשח', o: add(add(mid, scale(Y, y)), scale(Z, z0)), x: X, y: scale(Z, sg), t, contour: [[-depth / 2 + k, 0], [depth / 2 - k, 0], [depth / 2, k], [depth / 2, w], [-depth / 2, w], [-depth / 2, k]] });
    b.weld(m.m.id, pl.id, a, b.at(pl, -depth / 2, 0), b.at(pl, depth / 2, 0), 2 * (depth + 2 * w - 4 * k));
  }));
}
function buildMain(b: JointBuilder, p: P): void {
  const q = main(b.site, p), { j, S, tp, d, k, pr, bp, g, hH } = q, { X, Y, Z } = j.ax;
  const pl = b.plate({ key: 'ep', desc: 'פלטת קצה', o: add(j.O, scale(X, tp / 2)), x: Y, y: Z, t: tp, contour: rect(pr.y0, -bp / 2, pr.y1, bp / 2) });
  const tM = j.face.kind === 'flange' ? j.m.s.tf : j.m.s.tw;
  pr.rows.forEach((y, i) => [1, -1].forEach((sg, m) => b.bolt(`B${2 * i + m + 1}`, b.at({ o: add(j.O, scale(X, tp)), x: Y, y: Z }, y, (sg * g) / 2), scale(X, -1), d, tp + tM, [pl.id, j.m.m.id])));
  b.weld(j.s.m.id, pl.id, p.n('aF'), b.at(pl, q.hB, 0), b.at(pl, q.hT, 0), 2 * S.h + 4 * S.b);
  b.cut(j.s.m, b.site.end, add(j.O, scale(X, tp)), X);
  if (hH > 0) haunchParts(b, q, p, pl);
  const colEnd = nearEnd(b.site, 700);
  if (colEnd && Math.abs(dot(j.m.f.ex, Y)) > 0.9) b.reach(j.m.m, colEnd, add(j.O, scale(Y, p.b('extT') ? pr.y1 + 5 : q.hT)));
  if (p.b('stiff') && j.face.kind === 'flange') stiffeners(b, j.m, j.O, X, Y, [q.hT - q.tf / 2 - k * tp, q.hB - hH + q.tf / 2 - k * tp], Math.max(8, up2(S.tf)), Math.max(4, Math.ceil(0.5 * S.tf)));
}
const up2 = (x: number) => Math.ceil(x / 2) * 2;
/** הקצה של הנושא שאליו הצומת סמוך */
export function nearEnd(s: Site, lim: number): 'a' | 'b' | null {
  const m = s.main!, L = Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y, m.end.z - m.start.z);
  return L - s.t < Math.min(lim, L / 2) ? 'b' : s.t < Math.min(lim, L / 2) && s.main!.role !== 'column' ? 'a' : null;
}
/** ברך: גוף משולש ואגף משופע מתחת לקורה */
function haunchParts(b: JointBuilder, q: ReturnType<typeof main>, p: P, ep: PlateRef): void {
  const { j, S, tp, k, hB, hH } = q, { X, Y, Z } = j.ax, L = Math.max(p.n('hL'), hH), tf = up2(S.tf), tw = Math.max(6, up2(S.tw));
  const under = (x: number) => hB + (x - tp) * k, x1 = tp + L;
  const lo: Pt = [tp, hB - hH], hi: Pt = [x1, under(x1)], dl = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
  const e = scale(add(scale(X, hi[0] - lo[0]), scale(Y, hi[1] - lo[1])), 1 / dl), n = norm(cross(Z, e)); // n כלפי מעלה מהאגף
  const nn = dot(n, Y) < 0 ? scale(n, -1) : n, off = tf / Math.max(0.2, dot(nn, Y));
  const web = b.plate({ key: 'hw', desc: 'גוף ברך', o: j.O, x: X, y: Y, t: tw, contour: [[tp, lo[1] + off], [x1 - (off * L) / hH, under(x1 - (off * L) / hH)], [tp, hB]] });
  // האגף מתחיל בפני פלטת הקצה ונגמר בנקודת המפגש עם הקורה
  const c0 = add(add(j.O, add(scale(X, lo[0]), scale(Y, lo[1]))), scale(nn, tf / 2)), sh = (tf * Math.abs(dot(nn, X))) / Math.max(0.3, dot(e, X));
  const fl = b.plate({ key: 'hf', desc: 'אגף ברך', o: c0, x: e, y: Z, t: tf, contour: rect(sh, -S.b / 2, dl - (off * L) / hH, S.b / 2) });
  const a = p.n('aW');
  b.weld(web.id, ep.id, a, b.at(web, tp, lo[1] + off), b.at(web, tp, hB), 2 * hH);
  b.weld(web.id, j.s.m.id, a, b.at(web, tp, hB), b.at(web, x1 - (off * L) / hH, under(x1 - (off * L) / hH)), 2 * L);
  b.weld(web.id, fl.id, a, b.at(web, tp, lo[1] + off), b.at(web, x1 - (off * L) / hH, under(x1 - (off * L) / hH)), 2 * dl);
  b.weld(fl.id, ep.id, p.n('aF'), b.at(fl, sh, -S.b / 2), b.at(fl, sh, S.b / 2), 2 * S.b);
  // קצה האגף: ריתוך לכל רוחב הקורה, שהניצב שלו הוא עובי האגף
  const end = dl - (off * L) / hH; b.weld(fl.id, j.s.m.id, tipThroat(tf), b.at(fl, end, -S.b / 2), b.at(fl, end, S.b / 2), S.b);
  if (p.b('tip')) { const E = norm(add(X, scale(Y, k))), D = norm(sub(scale(E, dot(Y, E)), Y)); stiffeners(b, j.s, add(j.O, add(scale(X, x1), scale(Y, under(x1)))), D, E, [0], Math.max(8, up2(S.tf * 0.6)), 4, 'T'); }
}
const tipThroat = (tf: number) => Math.round(7 * tf) / 10;
/** הברך לאורך ציר הקורה, מהקצה שלה */
const haunchGeo: ConnType['haunch'] = (s, p) => {
  const q = main(s, p), { j, S, tp, k, hH, cs } = q; if (!hH) return null; const L = Math.max(p.n('hL'), hH), tf = up2(S.tf), end = endPoint(s.sec, s.end), ax = scale(j.s.f.ex, s.end === 'a' ? 1 : -1), x0 = dot(sub(add(j.O, scale(j.ax.X, tp)), end), ax);
  // האגף יורד hH על פני L, והקורה עולה k על פני L
  return { x0, x1: x0 + L / cs, h: hH * cs, b: S.b, tf, tw: Math.max(6, up2(S.tw)), aW: p.n('aW'), aT: tipThroat(tf), alpha: Math.atan(k + (hH - 0) / L) - Math.atan(k), side: dot(j.ax.Y, j.s.f.v) > 0 ? -1 : 1, stiff: p.b('tip') };
};
/** פלטת הקצה מול העמוד, בשני כיווני המומנט */
function mainEnd(site: Site, p: P, steel: string, grade: string): Omit<EndIn, 'loads'> {
  const q = main(site, p), { j, S, tp, d, pr, bp, g, hH } = q, mid = (q.hT + q.hB) / 2, low = q.hB - hH + q.tf / 2, topC = q.hT - q.tf / 2, near = nearEnd(site, 700);
  return {
    S, col: j.face.kind === 'flange' ? C.iSec(j.m.s) : null, tp, bp, g, d, grade, steel, hTot: S.h + hH, ex: edgeFor(d), aF: p.n('aF'), aW: p.n('aW'), stiff: p.b('stiff'),
    // מומנט הפוך: המתיחה בשורות התחתונות, והלחיצה מול האגף העליון. ליד ראש העמוד אין פיזור כלפי מעלה.
    norm: { rowsY: pr.rows.map((y) => y - low), axis: mid - low, proj: q.hB - hH - pr.y0 },
    rev: { rowsY: pr.rows.map((y) => topC - y), axis: topC - mid, proj: pr.y1 - q.hT, ...(near ? { toEnd: (p.b('extT') ? pr.y1 + 5 : q.hT) - topC } : {}) },
  };
}
const stiffOf = (i: Omit<EndIn, 'loads'>) => { const beam = C.iSec({ ...i.S, h: i.hTot }); return { norm: endPlateStiffness(tensionRows(i, beam, i.norm).input), rev: endPlateStiffness(tensionRows(i, beam, i.rev).input) }; };
const stiffMain: ConnType['stiff'] = ({ site, p, steel, grade }) => (faceJoint(site).face.kind === 'flange' ? stiffOf(mainEnd(site, p, steel, grade)) : null);
function checkMain({ site, p, loads, steel, grade }: CheckCtx) {
  const r = new Report(), q = main(site, p), { j, tp, d, hH } = q, col = j.face.kind === 'flange' ? C.iSec(j.m.s) : null;
  const lim = 0.36 * d * Math.sqrt(C.GRADES[grade]!.fub / C.steel(steel, tp).fy);
  if (loads.M === undefined) r.need('מומנט M (אם הקורה פרקית, כתבו 0)');
  if (loads.V === undefined) r.need('גזירה V');
  if (loads.M === 0 && !loads.Mr) r.rule('פלטה דקה לסיבוב חופשי', tp <= lim, `t=${tp}, מומלץ עד ${lim.toFixed(1)}`, 'EN 1993-1-8 6.4.2');
  const near = nearEnd(site, 700);
  if (loads.M !== undefined && loads.V !== undefined) endCheck(r, { ...mainEnd(site, p, steel, grade), loads });
  if (!col) r.open('כיפוף מקומי של גוף העמוד מול פלטת הקצה');
  if (hH && !p.b('tip')) { const f = C.steel(steel, j.s.s.tf), t = up2(j.s.s.tf); r.add('קצה הברך: רוחב אפקטיבי של אגף הקורה', tipRule(j.s.s, j.s.s.b, t, f, C.steel(steel, t)), 1, 'EN 1993-1-8 4.10(3)', '', 'מעל 1 נדרשים מקשחים בקורה בקצה הברך, בלי קשר לגודל הכוח'); }
  if (hH) r.open('חוזק הברך, היציבות שלה והכוח הניצב בקצה נבדקים בתכן של קורת הגג, ודורשים אנליזה');
  if (col && (loads.Vy || loads.Mx || loads.Mz)) r.open('כוחות מחוץ למישור: השפעתם על העמוד עצמו (כיפוף מקומי של האגף ופיתול)');
  if (loads.M !== undefined && loads.Mr === undefined) r.open(REV_OPEN);
  if (col && near && !p.b('stiff')) r.open('שורת ברגים ליד ראש העמוד בלי מקשחים: השפעת הקצה החופשי של אגף העמוד לא נבדקה');
  return r.done();
}
const REV_OPEN = 'מומנט הפוך (עילוי רוח) לא הוזן, ולכן נבדק כיוון אחד. אם אין מומנט הפוך, כתבו 0';
/** שורות ביחס למרכז האגף הלוחץ, ומרחק ציר הקורה ממנו */
interface Side { rowsY: number[]; axis: number; proj: number; toEnd?: number }
interface EndIn { S: Sec; col: C.ISec | null; tp: number; bp: number; g: number; d: number; grade: string; steel: string; hTot: number; ex: number; aF: number; aW: number; stiff: boolean; loads: JointLoads; norm: Side; rev: Side }
/** למומנט: שורות במחצית הנמתחת. שאר השורות לגזירה בלבד. */
function tensionRows(i: Omit<EndIn, 'loads'>, beam: C.ISec, s: Side): { ys: number[]; input: EndPlateInput } {
  const lever = i.hTot - i.S.tf, ys = [...s.rowsY].sort((a, b) => b - a), ten = ys.filter((y) => y > lever / 2 || ys.length === 1);
  return { ys, input: { beam, col: i.col, steel: i.steel, rowsY: ten, d: i.d, grade: i.grade, tp: i.tp, bp: i.bp, gauge: i.g, ex: i.ex, aFlange: i.aF, aWeb: i.aW, shearRows: ys.length - ten.length, stiffened: i.stiff, proj: s.proj, ...(s.toEnd !== undefined ? { toEnd: s.toEnd } : {}) } };
}
/**
 * פלטת קצה בשני כיווני המומנט, עם כוח צירי ורכיבים מחוץ למישור.
 * כל שילוב נבדק כחלוקת כוחות שמקיימת שיווי משקל ואינה חורגת מההתנגדות של אף רכיב (EN 1993-1-8 2.5).
 */
function endCheck(r: Report, i: EndIn): void {
  const { S, loads: l } = i, beam = C.iSec({ ...S, h: i.hTot }), lever = i.hTot - S.tf, V = l.V! * 1e3, N = ((l.T ?? 0) - (l.C ?? 0)) * 1e3, P = Math.abs(N), Vy = Math.abs(l.Vy ?? 0) * 1e3, Mx = Math.abs(l.Mx ?? 0) * 1e6, Mz = Math.abs(l.Mz ?? 0) * 1e6;
  const zone = (s: Side) => {
    const { ys, input } = tensionRows(i, beam, s), res = endPlateResistance(input);
    const F = res.rows.reduce((a, q) => a + q.F, 0);
    return { s, ys, res, F, yb: F ? res.Mj / F : 0 };
  };
  const zn = zone(i.norm), zr = zone(i.rev), fw = C.fvw(C.steel(i.steel, S.tf)), Lf = 2 * S.b - S.tw - 2 * S.r;
  const run = (M: number, z: typeof zn, o: typeof zn, rev: boolean) => {
    const nm = (x: string) => (rev ? `${x}, מומנט הפוך` : x), { res, s } = z;
    let u = 0;
    if (M > 0 || N) {
      // כוח מתיחה בציר מגדיל את המומנט סביב האגף הלוחץ. ההקלה מכוח לחיצה אינה מנוצלת.
      const Me = M + Math.max(0, N) * s.axis, T = z.yb ? Me / z.yb : Infinity;
      if (N > 0 && T < N * (1 - 1e-9)) {
        // המתיחה גדולה מהמומנט: שתי קבוצות הברגים נמתחות
        const sep = z.yb + o.yb - lever, a = sep > 0.2 * lever ? (M + N * (s.axis - (lever - o.yb))) / sep : NaN, b = N - a;
        u = Number.isFinite(a) && a >= 0 && b >= 0 ? Math.max(a / z.F, b / o.F) : M / res.Mj + N / Math.min(z.F, o.F);
        r.add(nm('מתיחה צירית עם מומנט: שתי קבוצות ברגים'), u, 1, 'EN 1993-1-8 6.2.7.2, 2.5', '');
      } else if (Me > 0) { u = res.Mj > 0 ? Me / res.Mj : Infinity; r.add(nm('מומנט: קבוצות שורות ברגים'), Me, res.Mj, 'EN 1993-1-8 6.2.7.2', 'kNm', `מגבלת לחיצה: ${res.capName}${N > 0 ? '. כולל המומנט מהכוח הצירי' : ''}`); }
      if (N < 0) r.add(nm('לחיצה באגף, מומנט עם כוח צירי'), (z.yb ? M / z.yb : M / lever) + P * (M > 0 ? 1 : Math.max(s.axis, lever - s.axis) / lever), res.cap, 'EN 1993-1-8 6.2.6.2, 6.2.6.7, 2.5', 'kN', res.capName);
    }
    // שני הצירים: כל מנגנון מנצל חלק מההתנגדות של אותם ברגים ואותו אגף. לציר החלש נמתח טור ברגים אחד;
    // הלחיצה בקצות האגפים כשהצד השני קשיח (פלטה מול פלטה, או מקשחים בעמוד), ובלעדיהם בגוף הקורה בלבד.
    if (Mz) {
      const Fz = Math.max(zn.F, zr.F) / 2, blk = Fz / (2 * S.tf * C.steel(i.steel, S.tf).fy), arm = i.g / 2 + (i.stiff && blk < S.b / 2 ? S.b / 2 - blk / 2 : 0);
      r.add(nm('ברגים: מומנט בשני הצירים'), u + Mz / Math.max(1e-9, Fz * arm), 1, 'EN 1993-1-8 2.5', '');
    }
    if (!Vy && !Mx) r.add(nm('גזירה בברגים, עם מתיחה'), V, M > 0 || N > 0 || Mz ? res.V : 2 * z.ys.length * res.free, 'EN 1993-1-8 טבלה 3.4');
    else {
      const cap = z.ys.map((_, k) => (k < res.bolt.length && (M > 0 || N > 0 || Mz) ? res.bolt[k]! : res.free)), sum = 2 * cap.reduce((a, x) => a + x, 0), n = 2 * z.ys.length, y0 = z.ys.reduce((a, y) => a + y, 0) / z.ys.length;
      const J = 2 * z.ys.reduce((a, y) => a + (y - y0) ** 2 + (i.g / 2) ** 2, 0), Q = Mx + Vy * Math.abs(s.axis - y0);
      r.add(nm('גזירה בברגים, עם מתיחה'), Math.max(...z.ys.map((y, k) => Math.hypot((V * cap[k]!) / Math.max(1e-9, sum) + (Q * i.g) / 2 / J, Vy / n + (Q * Math.abs(y - y0)) / J) / Math.max(1e-9, cap[k]!))), 1, 'EN 1993-1-8 טבלה 3.4', '', 'כולל גזירה מחוץ למישור ופיתול');
    }
    const Ff = M / lever + (P * Math.max(s.axis, lever - s.axis)) / lever;
    if (Vy || Mx || Mz) {
      const b = S.b, h = S.tw + 2 * S.r, W = b * b / 6 + (b ** 3 - h ** 3) / (6 * b), sn = Ff / Lf + Mz / 2 / W, sh = Vy / (2 * Lf) + Mx / (lever * Lf);
      r.add(nm('ריתוך אגף הקורה'), Math.hypot(sn, sh), i.aF * fw, 'EN 1993-1-8 4.5.3.3', '', 'N/mm לאורך הריתוך, כולל רכיבים מחוץ למישור');
    } else if (Ff) r.add(nm('ריתוך אגף הקורה'), Ff, Lf * i.aF * fw, 'EN 1993-1-8 4.5.3.3');
  };
  const M = (l.M ?? 0) * 1e6, Mr = (l.Mr ?? 0) * 1e6;
  if (M > 0 || !Mr) run(M, zn, zr, false);
  if (Mr) run(Mr, zr, zn, true);
  r.add('ריתוך גוף הקורה', V, 2 * clearWeb(S) * i.aW * fw, 'EN 1993-1-8 4.5.3.3');
  r.add('גזירת גוף הקורה', V, C.shearGross(C.iSec(S).Avz, C.steel(i.steel, S.tw).fy), 'EN 1993-1-1 6.2.6');
}

const epParams = [bolt, rows(1, 8), thick(), mm('bp', 'רוחב פלטה', 60, 600), mm('g', 'מרחק בין טורי ברגים', 40, 400), flag('extT', 'פלטה בולטת מעל הקורה'), flag('extB', 'פלטה בולטת מתחת לקורה'), throat, { ...throat, key: 'aF', label: 'ריתוך אגפים' }, { ...throat, key: 'aW', label: 'ריתוך גוף' }].filter((x) => x.key !== 'a');
export const endplate: ConnType = {
  key: 'endplate', carries: 'VMTC', takes: ['Vy', 'Mx', 'Mz'], name: 'פלטת קצה', desc: 'פלטה מרותכת לקצה הקורה במפעל, ברגים לעמוד באתר. מעבירה גם מומנט.',
  families: ['beamColumn'], params: [...epParams, flag('stiff', 'מקשחים בעמוד')],
  defaults: (s) => mainDefaults(s, false), fits: mainFits, build: buildMain, check: checkMain, stiff: stiffMain,
};
export const haunch: ConnType = {
  key: 'haunch', carries: 'VMTC', takes: ['Vy', 'Mx', 'Mz'], name: 'פלטת קצה עם ברך', desc: 'הגבהה משולשת מתחת לקורה בחיבור לעמוד. מתאים למסגרת קשיחה.',
  families: ['beamColumn'], params: [...epParams, mm('hH', 'גובה ברך', 60, 900), mm('hL', 'אורך ברך', 150, 4000, 50), flag('stiff', 'מקשחים בעמוד'), flag('tip', 'מקשחים בקורה בקצה הברך')], haunch: haunchGeo,
  lines: (s, p) => { const q = main(s, p), { X, Y } = q.j.ax, at = (x: number, y: number) => add(q.j.O, add(scale(X, x), scale(Y, y))), low = q.hB - q.hH; return [{ key: 'hH', a: at(q.tp, q.hB), b: at(q.tp, low), out: X, group: 'plate' }, { key: 'hL', a: at(q.tp, low), b: at(q.tp + Math.max(p.n('hL'), q.hH), low), out: scale(Y, -1), group: 'plate' }]; },
  defaults: (s) => ({ ...mainDefaults(s, true), tip: false }), fits: (s) => mainFits(s) ?? (faceJoint(s).face.kind === 'web' ? 'ברך מתאימה לאגף העמוד בלבד' : null), build: buildMain, check: checkMain, stiff: stiffMain,
};

// ───────── עמוד חלול: שתי פלטות וברגים מצדי הצינור ─────────
const pairGeo = (s: Site, p: P) => { const j = faceJoint(s), bm = j.face.kind === 'flange' ? j.m.s.b : j.m.s.h, dm = 2 * j.face.off; return { j, bm, dm, g: Math.max(bm + 2 * (HW[p.n('d')]!.D / 2 + 4), p.v.g === undefined ? 0 : 0) }; };
export const platePair: ConnType = {
  key: 'platePair', carries: 'VT', name: 'פלטות משני צדי העמוד', desc: 'לעמוד חלול: פלטת קצה, פלטה נגדית מאחור וברגים ארוכים מצדי הצינור.',
  families: ['beamColumn'], params: [bolt, rows(2, 6), thick(), { ...throat, key: 'aF', label: 'ריתוך אגפים' }, { ...throat, key: 'aW', label: 'ריתוך גוף' }],
  defaults(s) { const S = faceJoint(s).s.s, d = Math.min(20, plateBolt(S.h)); return { d, rows: 2, t: d >= 20 ? 20 : 15, aF: Math.max(3, Math.ceil(0.55 * S.tf)), aW: webWeld(S) }; },
  fits(s) {
    const j = faceJoint(s);
    if (!j.m.s.hollow || j.m.s.round) return 'מיועד לעמוד חלול מלבני';
    if (Math.abs(j.skew) > 3 || Math.abs(j.slope) > 25) return 'מתאים לקורה ניצבת לפאת העמוד';
    if (!j.s.s.open && !j.s.s.hollow) return 'דורש קורה פתוחה או חלולה';
    return j.s.s.b > (j.face.kind === 'flange' ? j.m.s.b : j.m.s.h) + 60 ? 'הקורה רחבה מהעמוד ומסתירה את הברגים' : null;
  },
  build(b, p) {
    const { j, bm, dm } = pairGeo(b.site, p), { X, Y, Z } = j.ax, d = p.n('d'), t = p.n('t'), S = j.s.s;
    const cs = Math.cos((j.slope * Math.PI) / 180), c = Math.tan((j.slope * Math.PI) / 180) * t, hv = S.h / cs, g = Math.max(bm, S.b + 6) + 2 * (HW[d]!.D / 2 + 4), W = g + 2 * edgeFor(d);
    const n = p.n('rows'), H = hv + 20, pt = (H - 2 * edgeFor(d)) / Math.max(1, n - 1), k = Math.max(pt, pitchFor(d)), HH = Math.max(H, (n - 1) * k + 2 * edgeFor(d));
    const con = rect(c - HH / 2, -W / 2, c + HH / 2, W / 2);
    const f = b.plate({ key: 'ep', desc: 'פלטת קצה', o: add(j.O, scale(X, t / 2)), x: Y, y: Z, t, contour: con });
    const r = b.plate({ key: 'bp', desc: 'פלטה נגדית', o: add(j.O, scale(X, -dm - t / 2)), x: Y, y: Z, t, contour: con });
    spread(n, k).forEach((y, i) => [1, -1].forEach((sg, m) => b.bolt(`B${2 * i + m + 1}`, b.at({ o: add(j.O, scale(X, t)), x: Y, y: Z }, c + y, (sg * g) / 2), scale(X, -1), d, dm + 2 * t, [f.id, r.id])));
    b.weld(j.s.m.id, f.id, p.n('aF'), b.at(f, c - hv / 2, 0), b.at(f, c + hv / 2, 0), 2 * S.h + 4 * S.b);
    b.cut(j.s.m, b.site.end, add(j.O, scale(X, t)), X);
    const ce = nearEnd(b.site, 700);
    if (ce && Math.abs(dot(j.m.f.ex, Y)) > 0.9) b.reach(j.m.m, ce, add(j.O, scale(Y, c + HH / 2)));
  },
  check({ p, loads, steel, grade, site }) {
    const r = new Report(), { j } = pairGeo(site, p), d = p.n('d'), n = 2 * p.n('rows');
    if (loads.V === undefined) return r.need('גזירה V').done();
    const T = (loads.T ?? 0) * 1e3 / n, ft = C.Ft(d, grade);
    r.add('גזירת ברגים', (loads.V * 1e3) / n, C.FvWithTension(C.Fv(d, grade), T, ft), 'EN 1993-1-8 טבלה 3.4');
    if (T) r.add('מתיחת ברגים, בלי כוח חיטוט', T, ft, 'EN 1993-1-8 טבלה 3.4');
    r.add('ריתוך הקורה לפלטה', loads.V * 1e3, 2 * Math.max(40, clearWeb(j.s.s)) * p.n('aW') * C.fvw(C.steel(steel, j.s.s.tw)), 'EN 1993-1-8 4.5.3.3');
    r.open('כיפוף הפלטות בין הברגים', 'לחיצת דופן הצינור מתחת לפלטות', 'כיפוף הברגים הארוכים בגזירה (הברגים אינם נתמכים בין הפלטות)');
    if (loads.M) r.open('מומנט אינו נבדק במחבר זה');
    return r.done();
  },
};

// ───────── פלטת קצה לגזירה: רק הגוף מרותך, מתאימה גם לקורה מקוטמת ─────────
const vGeo = (s: Site, p: P) => {
  const j = faceJoint(s), S = j.s.s, n = p.n('rows'), d = p.n('d'), t = p.n('t'), H = 2 * p.n('e') + (n - 1) * p.n('p'), cope = copeFor(j, t), z = webZone(j);
  return { j, S, n, d, t, H, cope, z, k: Math.tan((j.slope * Math.PI) / 180) };
};
export const shearPlate: ConnType = {
  key: 'shearPlate', carries: 'V', pinned: true, name: 'פלטת קצה לגזירה', desc: 'פלטה קצרה מרותכת לגוף הקורה. הקורה נכנסת בין האגפים עם קיטום.',
  families: ['beamBeam', 'beamColumn'], params: [bolt, rows(1, 8), pitch, edge2(), thick(), mm('g', 'מרחק בין טורי ברגים', 40, 300), throat],
  defaults(s) {
    const j = faceJoint(s), S = j.s.s, z = webZone(j);
    let d = Math.min(20, plateBolt(S.h));
    while (d > 12 && (2 * edgeFor(d) + pitchFor(d) > z.h || gaugeRange(j.face.kind === 'flange' ? j.m.s : { tw: S.tw, r: 5, b: 1e4 }, d)[0] > (j.face.kind === 'flange' ? j.m.s.b : 1e4) - 2.4 * holeD(d))) d = d === 20 ? 16 : 12;
    const n = clamp(Math.floor((z.h - 2 * edgeFor(d)) / pitchFor(d)) + 1, 1, 5);
    const lo = Math.max(S.tw + HW[d]!.D + 16, j.face.kind === 'flange' ? gaugeRange(j.m.s, d)[0] : 0);
    return { d, rows: S.h < 300 ? Math.min(3, n) : n, p: pitchFor(d), e: edgeFor(d), t: d >= 20 ? 10 : 8, g: up5(lo), a: Math.max(3, Math.ceil(0.5 * S.tw)) };
  },
  fits(s) {
    const j = faceJoint(s);
    if (!j.s.s.open) return 'דורש קורה עם גוף פתוח';
    if (!j.m.s.open || (j.face.kind === 'web' && !j.m.s.isI)) return 'אין גישה לאום בצד השני של הנושא';
    if (Math.abs(j.skew) > 12 || Math.abs(j.slope) > 20) return 'מתאים לקורה ניצבת לנושא';
    return webZone(j).h < 2 * edgeFor(12) ? 'אין גובה גוף משותף' : null;
  },
  build(b, p) {
    const { j, S, n, d, t, H, cope, z, k } = vGeo(b.site, p), { X, Y, Z } = j.ax, g = p.n('g'), W = g + 2 * p.n('e'), y0 = z.c + k * t;
    const wz = S.isI ? 0 : dot(j.s.f.u, Z) * (-S.b / 2 + S.tw / 2);
    const pl = b.plate({ key: 'ep', desc: 'פלטת קצה', o: add(add(j.O, scale(X, t / 2)), scale(Z, wz)), x: Y, y: Z, t, contour: rect(y0 - H / 2, -W / 2, y0 + H / 2, W / 2) });
    const tM = j.face.kind === 'flange' ? j.m.s.tf : j.m.s.tw;
    spread(n, p.n('p')).forEach((y, i) => [1, -1].forEach((sg, m) => b.bolt(`B${2 * i + m + 1}`, b.at({ o: add(add(j.O, scale(X, t)), scale(Z, wz)), x: Y, y: Z }, y0 + y, (sg * g) / 2), scale(X, -1), d, t + tM, [pl.id, j.m.m.id])));
    b.weld(j.s.m.id, pl.id, p.n('a'), b.at(pl, y0 - H / 2, 0), b.at(pl, y0 + H / 2, 0), 2 * H);
    b.cut(j.s.m, b.site.end, add(j.O, scale(X, t)), X);
    if (cope) b.cope(j.s.m, b.site.end, cope);
  },
  check({ site, p, loads, steel, grade }) {
    const r = new Report(), { j, S, n, d, t, H, cope } = vGeo(site, p), mp = C.steel(steel, t), mb = C.steel(steel, S.tw), e = p.n('e'), tM = j.face.kind === 'flange' ? j.m.s.tf : j.m.s.tw;
    const lim = 0.36 * d * Math.sqrt(C.GRADES[grade]!.fub / mp.fy);
    r.rule('פלטה דקה לסיבוב חופשי', t <= lim, `t=${t}, מומלץ עד ${lim.toFixed(1)}`, 'EN 1993-1-8 6.4.2');
    if (loads.V === undefined) return r.need('גזירה V').done();
    const V = loads.V * 1e3, pp = n > 1 ? p.n('p') : null;
    r.add('גזירת ברגים', V / (2 * n), 0.8 * C.Fv(d, grade), 'EN 1993-1-8 טבלה 3.4; מקדם 0.8 לפי SCI P358');
    r.add('לחץ דופן בפלטה', V / (2 * n), C.Fb(d, grade, t, mp.fu, e, pp, e, p.n('g')), 'EN 1993-1-8 טבלה 3.4');
    r.add('לחץ דופן בנושא', V / (2 * n), C.Fb(d, grade, tM, C.steel(steel, tM).fu, null, pp, null, p.n('g')), 'EN 1993-1-8 טבלה 3.4');
    r.add('גזירת הפלטה, חתך מלא', V, (2 * C.shearGross(H * t, mp.fy)) / 1.27, 'SCI P358 בדיקה 8');
    r.add('גזירת הפלטה, חתך נטו', V, 2 * C.shearNet((H - n * holeD(d)) * t, mp.fu), 'EN 1993-1-8');
    r.add('גזירת גוף הקורה לאורך הפלטה', V, 0.9 * C.shearGross(H * S.tw, mb.fy), 'SCI P358 בדיקה 4');
    r.add('ריתוך הגוף לפלטה', V, 2 * (H - 2 * p.n('a')) * p.n('a') * C.fvw(mb), 'EN 1993-1-8 4.5.3.3');
    if (cope) notchRows(r, S, cope, { V, gap: t, steel });
    if (loads.T) { supportFace(r, j, { t, H, N: loads.T * 1e3, steel }); r.open('כיפוף הפלטה ממתיחה'); }
    if (loads.M) r.open('מומנט: המחבר פרקי');
    return r.done();
  },
};
function edge2() { return mm('e', 'מרחק בורג מהקצה', 10, 150); }

// ───────── קצה לקצה: רכס והמשך ─────────
export interface Pair { a: MemberView; b: MemberView; O: Vec3; N: Vec3; Y: Vec3; Z: Vec3; /** זווית כל אלמנט מהניצב למישור */ ca: number; cb: number; ang: number }
export function pairOf(s: Site): Pair {
  const a = view(s.sec), bm = view(s.main!), pa = endPoint(s.sec, s.end), pb = endPoint(s.main!, s.mainEnd!), db = scale(bm.f.ex, s.mainEnd === 'a' ? 1 : -1);
  const N = norm(sub(s.dir, db)), O = scale(add(pa, pb), 0.5);
  let v = sub(a.f.v, scale(N, dot(a.f.v, N)));
  if (Math.hypot(v.x, v.y, v.z) < 0.2) v = sub(a.f.u, scale(N, dot(a.f.u, N)));
  let Y = norm(v); if (Y.z < -0.01) Y = scale(Y, -1);
  return { a, b: bm, O, N, Y, Z: cross(N, Y), ca: dot(s.dir, N), cb: -dot(db, N), ang: deg(Math.sqrt(Math.max(0, 1 - dot(s.dir, db) ** 2)), dot(s.dir, db)) };
}
const pairSec = (q: Pair) => { const h = Math.max(q.a.s.h / q.ca, q.b.s.h / q.cb); return { h, b: Math.max(q.a.s.b, q.b.s.b), S: q.a.s.h >= q.b.s.h ? q.a.s : q.b.s }; };
const outside = (S: Sec) => !S.isI;
function pairLayout(s: Site, p: P) {
  const q = pairOf(s), { h, b, S } = pairSec(q), d = p.n('d'), t = p.n('t'), g = p.n('g'), tf = S.tf / q.ca;
  // בחתך סגור או זוויתן הברגים מחוץ לחתך: למעלה, למטה, ובצדדים
  if (outside(S)) { const o = wrench(d) + 2, e = edgeFor(d), H = h + 2 * (o + e); return { q, h, b, S, d, t, g, tf, y0: -H / 2, y1: H / 2, rows: [h / 2 + o, -h / 2 - o] }; }
  const r = plateRows(h / 2, -h / 2, tf, d, p.n('rows'), p.b('extT'), p.b('extB'), p.n('aF'));
  return { q, h, b, S, d, t, g, tf, y0: r.y0, y1: r.y1, rows: r.rows };
}
function pairDefaults(s: Site, apexLike: boolean): ConnParams {
  const { h, b, S } = pairSec(pairOf(s));
  let d = plateBolt(h);
  if (outside(S)) { d = h > 160 ? 20 : h > 90 ? 16 : 12; return { d, rows: 2, t: d >= 20 ? 20 : d >= 16 ? 15 : 12, g: up5(Math.max(b * 0.6, 2.4 * holeD(d))), bp: up5(Math.max(b * 0.6, 2.4 * holeD(d))) + 2 * edgeFor(d), extT: true, extB: true, aF: Math.max(3, Math.ceil(0.55 * S.tf * 2)), aW: Math.max(3, Math.ceil(0.5 * S.tw)) }; }
  while (d > 12 && gaugeRange(S, d)[0] > gaugeRange(S, d)[1] + 20) d = d === 24 ? 20 : d === 20 ? 16 : 12;
  const g = up5(Math.max(gaugeRange(S, d)[0], 0.5 * b)), bp = up5(Math.max(b + 10, g + 2 * edgeFor(d)));
  return { d, rows: S.h > 330 ? 3 : 2, t: d >= 24 ? 25 : d >= 20 ? 20 : 15, g, bp, extT: !apexLike, extB: true, aF: flangeWeld(S), aW: webWeld(S) };
}
const pairBuild = (b: JointBuilder, p: P): void => {
  const L = pairLayout(b.site, p), { q, t, d, g } = L, W = Math.max(p.n('bp'), g + 2.4 * holeD(d));
  ([[1, q.a, b.site.end, 'pa'], [-1, q.b, b.site.mainEnd!, 'pb']] as const).forEach(([sg, v, end, key]) => {
    const pl = b.plate({ key, desc: 'פלטת קצה', o: add(q.O, scale(q.N, (sg * t) / 2)), x: q.Y, y: q.Z, t, contour: rect(L.y0, -W / 2, L.y1, W / 2) });
    b.weld(v.m.id, pl.id, p.n('aF'), b.at(pl, -v.s.h / 2 / q.ca, 0), b.at(pl, v.s.h / 2 / q.ca, 0), v.s.round ? Math.PI * v.s.h : 2 * v.s.h + (v.s.isI ? 4 : 2) * v.s.b);
    b.cut(v.m, end, add(q.O, scale(q.N, sg * t)), q.N);
  });
  const ids = b.plates.map((x) => x.id);
  L.rows.forEach((y, i) => [1, -1].forEach((sg, m) => b.bolt(`B${2 * i + m + 1}`, b.at({ o: add(q.O, scale(q.N, t)), x: q.Y, y: q.Z }, y, (sg * g) / 2), scale(q.N, -1), d, 2 * t, ids)));
};
const pairFits = (s: Site): string | null => {
  const q = pairOf(s);
  if (q.ang < 100) return 'הזווית בין האלמנטים חדה מדי לפלטות קצה';
  if (q.a.s.cold || q.b.s.cold) return 'לא מיועד לפרופיל מכופף דק';
  if (Math.abs(q.a.s.h - q.b.s.h) > 0.35 * Math.max(q.a.s.h, q.b.s.h)) return 'הפרש גבהים גדול בין החתכים';
  if (Math.abs(dot(q.a.f.v, q.b.f.v)) < 0.7 && Math.abs(dot(q.a.f.u, q.b.f.u)) < 0.7) return 'החתכים אינם באותו כיוון';
  return null;
};
function pairEnd(site: Site, p: P, steel: string, grade: string, tensionTop: boolean): Omit<EndIn, 'loads'> {
  const L = pairLayout(site, p), side = (top: boolean): Side => ({ rowsY: L.rows.map((y) => (top ? y : -y) + L.h / 2 - L.tf / 2), axis: L.h / 2 - L.tf / 2, proj: top ? -L.h / 2 - L.y0 : L.y1 - L.h / 2 });
  return { S: L.S, col: null, tp: L.t, bp: Math.max(p.n('bp'), L.g + 2.4 * holeD(L.d)), g: L.g, d: L.d, grade, steel, hTot: L.S.h, ex: edgeFor(L.d), aF: p.n('aF'), aW: p.n('aW'), stiff: true, norm: side(tensionTop), rev: side(!tensionTop) };
}
/** ברך ורכס מהמחולל כפלטת קצה של התוכנה. המידות מגיעות מהפרט המחושב */
function studioEnd(site: Site, p: P, steel: string, grade: string): Omit<EndIn, 'loads'> | null {
  const n = (k: string) => Number(p.v[k] ?? 0), pair = site.family === 'apex', S = secOf(site.sec.profile), j = pair ? null : faceJoint(site), hH = n('hH'), hT = n('hT'), hB = n('hB'), tf = n('tf'), rows = Array.from({ length: n('rows') }, (_, i) => n(`r${i + 1}`));
  if (!S.isI || (j && !j.m.s.isI)) return null; const mid = (hT + hB) / 2, low = hB - hH + tf / 2, topC = hT - tf / 2, near = pair ? null : nearEnd(site, 700);
  const a: Side = { rowsY: rows.map((y) => y - low), axis: mid - low, proj: hB - hH - n('y0') }, b: Side = { rowsY: rows.map((y) => topC - y), axis: topC - mid, proj: n('y1') - hT, ...(near ? { toEnd: n('y1') + 5 - topC } : {}) };
  return { S, col: j ? C.iSec(j.m.s) : null, tp: n('tp'), bp: n('bp'), g: n('g'), d: n('d'), grade, steel, hTot: S.h + hH, ex: n('ex'), aF: n('aF'), aW: n('aF'), stiff: pair || !!n('stiff'), norm: pair ? b : a, rev: pair ? a : b };
}
export const studioStiffness = (site: Site, p: P, steel: string, grade: string): ReturnType<typeof stiffOf> | null => { const e = studioEnd(site, p, steel, grade); return e && stiffOf(e); };
/** בדיקה שנייה של אותו פרט, בחישוב של התוכנה. היא מכסה גם כוח צירי, פיתול וכוחות מחוץ למישור, שמנוע המחולל אינו מכסה */
export function studioSecond(site: Site, p: P, loads: JointLoads, steel: string, grade: string): StrengthReport | null {
  const e = studioEnd(site, p, steel, grade); if (!e || loads.V === undefined || (loads.M === undefined && loads.Mr === undefined)) return null; const r = new Report(); endCheck(r, { ...e, loads }); return r.done();
}
const pairStiff = (tensionTop: boolean): NonNullable<ConnType['stiff']> => ({ site, p, steel, grade }) => (secOf(site.sec.profile).isI ? stiffOf(pairEnd(site, p, steel, grade, tensionTop)) : null);
const pairCheck = (tensionTop: boolean) => ({ site, p, loads, steel, grade }: CheckCtx) => {
  const r = new Report(), L = pairLayout(site, p), { S, d, t, g } = L, W = Math.max(p.n('bp'), g + 2.4 * holeD(d)), n = 2 * L.rows.length;
  if (loads.V === undefined) r.need('גזירה V');
  if (S.isI) {
    if (loads.M === undefined) r.need('מומנט M (אם אין, כתבו 0)');
    if (loads.M !== undefined && loads.V !== undefined) endCheck(r, { ...pairEnd(site, p, steel, grade, tensionTop), loads });
    if (loads.M !== undefined && loads.Mr === undefined) r.open(REV_OPEN);
  } else {
    if (loads.T === undefined) r.need('מתיחה T');
    if (loads.V !== undefined && loads.T !== undefined) {
      const mp = C.steel(steel, t), m = L.rows[0]! - L.h / 2 - 0.8 * Math.SQRT2 * p.n('aF'), e = edgeFor(d), T = (loads.T * 1e3) / 2;
      const Lf = C.leffExt(m, e, (W - g) / 2, g, W);
      r.add('מתיחה: T-stub בכל צד', T, C.tstub(Lf, t, mp.fy, m, e, Math.min(C.Ft(d, grade), C.Bp(d, t, mp.fu))), 'EN 1993-1-8 6.2.4');
      r.add('גזירה בברגים, עם מתיחה', (loads.V * 1e3) / n, C.FvWithTension(C.Fv(d, grade), (loads.T * 1e3) / n, C.Ft(d, grade)), 'EN 1993-1-8 טבלה 3.4');
      const per = S.round ? Math.PI * S.h : 2 * (S.h + S.b), fw = p.n('aF') * C.fvw(C.steel(steel, S.tw));
      r.add('ריתוך היקפי', Math.hypot(loads.T, loads.V) * 1e3, per * fw, 'EN 1993-1-8 4.5.3.3');
    }
    if (loads.M) r.open('מומנט בחתך סגור אינו נבדק במחבר זה');
  }
  return r.done();
};
const pairParams = epParams.map((x) => (x.key === 'extT' ? flag('extT', 'פלטה בולטת למעלה') : x.key === 'extB' ? flag('extB', 'פלטה בולטת למטה') : x));
export const apexPlate: ConnType = {
  key: 'apexPlate', carries: (s) => (secOf(s.sec.profile).isI ? 'VMTC' : 'VT'), takes: (s) => (secOf(s.sec.profile).isI ? ['Vy', 'Mx', 'Mz'] : []), name: 'פלטות קצה ברכס', desc: 'שתי פלטות במישור המפגש, בולטות כלפי מטה. חיבור רכס רגיל.',
  families: ['apex'], params: pairParams, defaults: (s) => pairDefaults(s, true), fits: pairFits, build: pairBuild, check: pairCheck(false), stiff: pairStiff(false),
};
export const splicePlate: ConnType = {
  key: 'splicePlate', carries: (s) => (secOf(s.sec.profile).isI ? 'VMTC' : 'VT'), takes: (s) => (secOf(s.sec.profile).isI ? ['Vy', 'Mx', 'Mz'] : []), name: 'פלטות קצה להמשך', desc: 'שתי פלטות זו מול זו, בכל סוג חתך. מהיר בהרכבה.',
  families: ['splice'], params: pairParams, defaults: (s) => pairDefaults(s, false), fits: pairFits, build: pairBuild, check: pairCheck(true), stiff: pairStiff(true),
};
/** חיתוך בזווית חוצה וריתוך מלא */
export const miter: ConnType = {
  key: 'miter', carries: (s) => (chords(s) ? 'VTCM' : ''), takes: (s) => (chords(s) ? ['Vy', 'Mx', 'Mz'] : []), name: 'ריתוך ישיר בקצה', desc: 'שני הקצוות נחתכים בזווית החוצה ומרותכים בחדירה מלאה. במפעל, או באתר עם ריתוך מאושר.',
  families: ['apex', 'splice'], params: [throat, flag('shop', 'ריתוך במפעל')],
  defaults: (s) => ({ a: Math.max(3, Math.ceil(Math.max(3, pairOf(s).a.s.tw * 0.7))), shop: true }),
  fits: (s) => { const q = pairOf(s); return q.ang < 35 ? 'הזווית חדה מדי' : q.a.s.round !== q.b.s.round ? 'החתכים אינם מאותו סוג' : null; },
  build(b, p) {
    const q = pairOf(b.site), S = q.a.s, L = b.site.p;
    b.cut(q.a.m, b.site.end, q.O, q.N); b.cut(q.b.m, b.site.mainEnd!, q.O, q.N);
    const W = (x: string, y: string, o: Vec3) => b.weld(x, y, p.n('a'), add(o, scale(q.Y, -S.h / 2)), add(o, scale(q.Y, S.h / 2)), S.round ? Math.PI * S.h : 2 * (S.h + S.b), p.b('shop') ? 'shop' : 'site');
    // מיתר כפול: כל פרופיל מרותך להמשך שלו. הצד נקבע בכיוון u, שמתהפך כשהקטעים מצוירים זה מול זה
    if (q.a.m.twin) { const at = scale(q.a.f.u, q.a.m.twin.gap / 2 + S.tw / 2), same = dot(q.a.f.u, q.b.f.u) > 0, [x, y] = [q.a.m.id, q.b.m.id]; W(x, same ? y : mateId(y), add(q.O, at)); W(mateId(x), same ? mateId(y) : y, sub(q.O, at)); }
    else W(q.a.m.id, q.b.m.id, q.O);
    b.notes.push('ריתוך השקה בחדירה מלאה לכל היקף החתך'); void L;
  },
  check: ({ site, loads, steel }) => { if (!chords(site)) return new Report().open(FULL, 'חוזק החתך עצמו').done();
    // 4.7.1(1): חוזק התפר הוא חוזק החלק הדק. הכוחות בצומת מושווים לחתך עצמו, בסיכום אלסטי
    const r = new Report(), S = secOf(site.sec.profile), P = S.p.props, k = site.sec.twin ? 2 : 1, fy = C.steel(steel, Math.max(S.tf, S.tw)).fy, Z = (I: number, c: number) => I / c;
    const h0 = site.sec.twin ? site.sec.twin.gap + S.b : 0, N = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3, M = Math.max(loads.M ?? 0, loads.Mr ?? 0) * 1e6, Mz = (loads.Mz ?? 0) * 1e6;
    // במיתר כפול המומנט מחוץ למישור הוא זוג כוחות בין שני הפרופילים. הזרוע נלקחת קטנה מהמרחק בין מרכזי הכובד שלהם
    const sg = N / (k * P.area) + M / (k * Z(P.Iy, S.h / 2)) + (k === 2 ? Mz / ((h0 - S.b) * P.area) : Mz / Z(P.Iz, S.b / 2));
    const tau = ((loads.V ?? 0) * 1e3) / (k * (S.hollow ? 2 : 1) * (S.h - 2 * S.tf) * S.tw) + ((loads.Vy ?? 0) * 1e3) / (2 * k * S.b * S.tf) + ((loads.Mx ?? 0) * 1e6) / (k === 2 ? (h0 - S.b) * 2 * S.h * S.tw : 2 * (S.h - S.tw) * (S.b - S.tw) * S.tw);
    return r.add('החתך בתפר', Math.hypot(sg, Math.sqrt(3) * tau), fy, 'EN 1993-1-8 4.7.1(1), EN 1993-1-1 (6.1)', '', 'N/mm², סיכום אלסטי').open(FULL).done(); },
};
const FULL = 'ריתוך בחדירה מלאה שווה לחוזק החתך הדק רק אם איכותו נבדקה (EN 1993-1-8 4.7.1)';
/** המשך או רכס של מיתר מסבך: אותו פרופיל משני הצדדים */
const chords = (s: Site) => s.sec.role === 'chord' && s.main?.role === 'chord' && s.main.profile === s.sec.profile;

// ───────── פלטות כיסוי ─────────
const coverGeo = (s: Site, p: P) => {
  const q = pairOf(s), S = q.a.s, d = p.n('d'), e = edgeFor(d), pt = pitchFor(d), nf = p.n('nf'), nw = p.n('nw'), gp = p.n('gap');
  const g = up5((gaugeRange(S, d)[0] + gaugeRange(S, d)[1]) / 2);
  return { q, S, d, e, pt, nf, nw, gp, g: clamp(g, Math.ceil(gaugeRange(S, d)[0]), Math.floor(gaugeRange(S, d)[1])), hw: 2 * e + (nw - 1) * pt };
};
export const cover: ConnType = {
  key: 'cover', carries: 'VMTC', name: 'פלטות כיסוי', desc: 'פלטות על שני האגפים ומשני צדי הגוף, בברגים בלבד. המשך ישר של קורה או עמוד.',
  families: ['splice'],
  params: [bolt, { key: 'nf', label: 'שורות ברגים באגף, לכל צד', kind: 'int', min: 1, max: 8 }, { key: 'nw', label: 'ברגים בגוף, לכל צד', kind: 'int', min: 1, max: 8 }, { ...thick('עובי פלטת אגף'), key: 'tf' }, { ...thick('עובי פלטת גוף'), key: 'tw' }, gap],
  defaults(s) {
    const S = pairOf(s).a.s;
    let d = S.b >= 180 ? 20 : S.b >= 100 ? 16 : 12;
    while (d > 12 && gaugeRange(S, d)[0] > gaugeRange(S, d)[1]) d = d === 20 ? 16 : 12;
    return { d, nf: S.h > 250 ? 3 : 2, nw: clamp(Math.floor((clearWeb(S) - 2 * edgeFor(d)) / pitchFor(d)) + 1, 1, 6), tf: Math.max(8, up2(S.tf + 2)), tw: Math.max(6, up2(S.tw * 0.7)), gap: 10 };
  },
  fits(s) {
    const q = pairOf(s), S = q.a.s;
    if (!S.isI || q.b.s.p.name !== S.p.name) return 'דורש שני פרופילי I זהים';
    if (q.ang < 178) return 'מתאים רק להמשך ישר';
    return gaugeRange(S, 12)[0] > gaugeRange(S, 12)[1] || clearWeb(S) < 2 * edgeFor(12) ? 'החתך קטן מדי לברגים באגפים' : null;
  },
  build(b, p) {
    const { q, S, d, e, pt, nf, nw, gp, g, hw } = coverGeo(b.site, p), Lf = gp / 2 + 2 * e + (nf - 1) * pt, tf = p.n('tf'), tw = p.n('tw'), ex = q.a.f.ex;
    const N = q.N, xs = Array.from({ length: nf }, (_, i) => gp / 2 + e + i * pt);
    b.cut(q.a.m, b.site.end, add(q.O, scale(N, gp / 2)), N); b.cut(q.b.m, b.site.mainEnd!, add(q.O, scale(N, -gp / 2)), N);
    ([1, -1] as const).forEach((sg) => {
      const f = b.plate({ key: sg > 0 ? 'ft' : 'fb', desc: 'פלטת כיסוי לאגף', o: add(q.O, scale(q.Y, sg * (S.h / 2 + tf / 2))), x: N, y: q.Z, t: tf, contour: rect(-Lf, -S.b / 2, Lf, S.b / 2) });
      xs.forEach((x, i) => [1, -1].forEach((sx) => [1, -1].forEach((sz) => b.bolt(`F${sg > 0 ? 't' : 'b'}${i + 1}${sx > 0 ? 'a' : 'b'}${sz > 0 ? 'l' : 'r'}`, add(b.at(f, sx * x, (sz * g) / 2), scale(q.Y, (sg * tf) / 2)), scale(q.Y, -sg), d, tf + S.tf, [f.id, (sx > 0 ? q.a : q.b).m.id]))));
    });
    const Lw = gp / 2 + 2 * e, w = ([1, -1] as const).map((sg) => b.plate({ key: sg > 0 ? 'wa' : 'wb', desc: 'פלטת כיסוי לגוף', o: add(q.O, scale(q.Z, sg * (S.tw / 2 + tw / 2))), x: N, y: q.Y, t: tw, contour: rect(-Lw, -hw / 2, Lw, hw / 2) }));
    spread(nw, pt).forEach((y, i) => [1, -1].forEach((sx) => b.bolt(`W${i + 1}${sx > 0 ? 'a' : 'b'}`, add(q.O, add(scale(N, sx * (gp / 2 + e)), add(scale(q.Y, y), scale(q.Z, S.tw / 2 + tw)))), scale(q.Z, -1), d, 2 * tw + S.tw, [w[0]!.id, (sx > 0 ? q.a : q.b).m.id, w[1]!.id])));
    void ex;
  },
  check({ site, p, loads, steel, grade }) {
    const r = new Report(), { S, d, e, pt, nf, nw, g, hw, gp } = coverGeo(site, p), tf = p.n('tf'), tw = p.n('tw'), d0 = holeD(d);
    for (const [k, l] of [['V', 'גזירה V'], ['M', 'מומנט M (אם אין, כתבו 0)']] as const) if (loads[k] === undefined) r.need(l);
    if (loads.V === undefined || loads.M === undefined) return r.done();
    const N = Math.max(loads.T ?? 0, loads.C ?? 0) * 1e3, F = (Math.max(loads.M, loads.Mr ?? 0) * 1e6) / (S.h - S.tf) + N / 2, V = loads.V * 1e3, mp = C.steel(steel, tf), mb = C.steel(steel, S.tf);
    const fb = (t: number, fu: number) => C.Fb(d, grade, t, fu, e, nf > 1 ? pt : null, (S.b - g) / 2, g), nb = 2 * nf;
    r.add('ברגים באגף', F / nb, Math.min(C.Fv(d, grade, 1, C.longJoint((nf - 1) * pt, d)), fb(tf, mp.fu), fb(S.tf, mb.fu)), 'EN 1993-1-8 טבלה 3.4');
    r.add('פלטת אגף, חתך נטו', F, Math.min(C.tensionGross(S.b * tf, mp.fy), C.tensionNet((S.b - 2 * d0) * tf, mp.fu)), 'EN 1993-1-1 6.2.3');
    r.add('אגף הקורה, חתך נטו', F, C.tensionNet((S.b - 2 * d0) * S.tf, mb.fu), 'EN 1993-1-1 6.2.3');
    const w = C.boltGroup(spread(nw, pt).map((y) => [0, y]), 0, V, V * (gp / 2 + e)), Fm = Math.max(...w.map((x) => x.F)), mw = C.steel(steel, S.tw);
    r.add('ברגים בגוף (שני מישורי גזירה)', Fm, Math.min(C.Fv(d, grade, 2), C.Fb(d, grade, S.tw, mw.fu, e, nw > 1 ? pt : null, e, null)), 'EN 1993-1-8 טבלה 3.4');
    r.add('פלטות גוף בגזירה', V, 2 * Math.min(C.shearGross(hw * tw, mw.fy), C.shearNet((hw - nw * d0) * tw, mw.fu)), 'EN 1993-1-8');
    r.open('חלק המומנט שנושא הגוף (הונח שכל המומנט עובר באגפים)');
    return r.done();
  },
};
export type { Member, ConnParams };
