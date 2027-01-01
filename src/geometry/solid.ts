import {machinedSolid} from './kernel';
import {splitCopeSeams} from './copeSeams';
import { ShapeUtils, Vector2 } from 'three';
import { add, cross, dot, linePlaneT, scale, sub, type Plane, type Vec3 } from '../core/vec';
import { getProfile } from '../profiles/library';
import type { P2 } from '../profiles/section';
import type { Member, Saddle, SlotCut } from '../model/types';
import { localFrame } from './frame';
import { webCenterU } from '../profiles/library';

export interface Solid {
  /** משולשים (לא ממופתחים): 9 מספרים למשולש, בקואורדינטות עולם mm */
  tris: number[];
  /** קטעי קווים לקווי מתאר: 6 מספרים לקטע */
  edges: number[];
  /** קודקודי קצה הפרופיל בתחילה ובסוף (לנקודות הצמדה) */
  startRing: Vec3[];
  endRing: Vec3[];
  /** היסט החתך ביחס לקו הייחוס (u, v) */
  du: number;
  dv: number;
}

/**
 * מוצק של אלמנט: אקסטרוזיה של חתך לאורך קו הייחוס, עם חיתוכי קצה מישוריים מדויקים.
 * כל קודקוד של החתך מוקרן לאורך ציר האלמנט אל מישור החיתוך — חיתוך מישורי מדויק לפריזמה.
 */
export function memberSolid(m: Member, slots?: SlotCut[]): Solid {
  if(slots===undefined&&m.machining?.length)return machinedSolid(m);
  const sl = slots ?? slotReg.get(m);
  if (sl && sl.length) { const r = slottedSolid(m, sl); if (r) return r; }
  return baseSolid(m);
}

/** חריצי קצה (`Connection.slots`) לפי אלמנט — נרשמים אחרי בניית החיבורים (`registerSlots`) כדי שהמוצק יחתוך אותם. WeakMap: מודל הנתונים של האלמנט לא משתנה. */
const slotReg = new WeakMap<Member, SlotCut[]>();
export const slotsRegisteredOf = (m: Member): SlotCut[] | undefined => slotReg.get(m);
export function registerSlots(members: Member[], conns: { slots?: SlotCut[] }[]): void {
  const by = new Map<string, SlotCut[]>();
  for (const c of conns) for (const sl of c.slots ?? []) { const l = by.get(sl.memberId); if (l) l.push(sl); else by.set(sl.memberId, [sl]); }
  for (const m of members) { const l = by.get(m.id); if (l) slotReg.set(m, l); else slotReg.delete(m); }
}

/**
 * 1.147: חריץ בקצה פרופיל חלול (RHS/SHS/CHS) — פס ברוחב `w` (ניצב ל-`nrm`) לעומק `L` מהקצה, חותך את שני הדפנות שהפלטה עוברת בהן.
 * בנייה בלי חיסור בוליאני: הצינור המלא מהעומק ועד הקצה השני + שני "C" פריזמטיים בעומק החריץ (חתך פחות הפס).
 * מחזיר null (⇒ מוצק רגיל) כשהפרופיל/הגאומטריה אינם מתאימים.
 */
function slottedSolid(m: Member, slots: SlotCut[]): Solid | null {
  const prof = getProfile(m.profile);
  if (!['RHS', 'SHS', 'CHS'].includes(prof.family) || prof.outline.holes.length !== 1 || m.contour) return null;
  const f = localFrame(m), L = f.length, [sl, ...rest] = slots;
  const nu = dot(sl.nrm, f.u), nv = dot(sl.nrm, f.v), nn = Math.hypot(nu, nv);
  if (nn < 0.98 || !(sl.L > 1) || !(sl.w > 0.1) || sl.L >= L * 0.8) return null;
  const full = baseSolid(m), du = full.du, dv = full.dv;
  const atStart = dot(sub(sl.p, m.start), f.ex) < L / 2;
  const plane1: Plane = { point: add(sl.p, scale(f.ex, atStart ? sl.L : -sl.L)), normal: f.ex };
  const m2: Member = { ...m, ...(atStart ? { startCut: plane1 } : { endCut: plane1 }) };
  const A = (rest.length ? slottedSolid(m2, rest) : null) ?? baseSolid(m2);
  // s2 = u·nu + v·nv ; a(q) = dot(q − p, nrm) = s2 + K
  const K = dot(sub(m.start, sl.p), sl.nrm) + du * nu + dv * nv;
  const lo = -K - sl.w / 2, hi = -K + sl.w / 2;
  const sOf = (p: P2) => p.u * nu + p.v * nv;
  const chain = (r: P2[], side: 1 | -1, th: number): P2[] | null => {
    const n = r.length, flags = r.map((p) => side * (sOf(p) - th) >= 0);
    if (flags.every(Boolean) || !flags.some(Boolean)) return null;
    const entries = flags.filter((fl, i) => fl && !flags[(i + n - 1) % n]).length;
    if (entries !== 1) return null;
    const i0 = flags.findIndex((fl, i) => fl && !flags[(i + n - 1) % n]);
    const cr = (a: P2, b: P2): P2 => { const sa = sOf(a) - th, sb = sOf(b) - th, t = sa / (sa - sb); return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t }; };
    const out: P2[] = [cr(r[(i0 + n - 1) % n], r[i0])];
    let i = i0;
    while (flags[i % n]) { out.push(r[i % n]); i++; if (i - i0 > n) return null; }
    out.push(cr(r[(i - 1) % n], r[i % n]));
    return out;
  };
  const area = (p: P2[]) => p.reduce((t, q, i) => { const o = p[(i + 1) % p.length]; return t + q.u * o.v - o.u * q.v; }, 0);
  const outer = prof.outline.outer, hole = prof.outline.holes[0];
  const dist = (a: P2, b: P2) => Math.hypot(a.u - b.u, a.v - b.v);
  const pieces: P2[][] = [];
  for (const [side, th] of [[1, hi], [-1, lo]] as const) {
    const oc = chain(outer, side, th), ic = chain(hole, side, th);
    if (!oc && !ic) continue;
    if (!oc || !ic) return null;
    const icO = dist(oc[oc.length - 1], ic[0]) <= dist(oc[oc.length - 1], ic[ic.length - 1]) ? ic : [...ic].reverse();
    let poly = [...oc, ...icO];
    if (Math.sign(area(poly)) !== Math.sign(area(outer))) poly = poly.reverse();
    pieces.push(poly);
  }
  if (!pieces.length) return null;
  const placeAt = (p: P2, plane: Plane): Vec3 => {
    const q = add(m.start, add(scale(f.u, p.u + du), scale(f.v, p.v + dv)));
    const t = linePlaneT(q, f.ex, plane);
    return t === null ? q : add(q, scale(f.ex, t));
  };
  const sPlane: Plane = atStart ? (m.startCut ?? { point: m.start, normal: f.ex }) : plane1;
  const ePlane: Plane = atStart ? plane1 : (m.endCut ?? { point: m.end, normal: f.ex });
  const tris = [...A.tris], edges = [...A.edges];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const seg = (a: Vec3, b: Vec3) => edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
  for (const poly of pieces) {
    const S = poly.map((p) => placeAt(p, sPlane)), E = poly.map((p) => placeAt(p, ePlane)), n = poly.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; pushTri(S[i], S[j], E[j]); pushTri(S[i], E[j], E[i]); seg(S[i], S[j]); seg(E[i], E[j]); seg(S[i], E[i]); }
    for (const [a, b, c] of ShapeUtils.triangulateShape(poly.map((p) => new Vector2(p.u, p.v)), [])) { pushTri(S[a], S[c], S[b]); pushTri(E[a], E[b], E[c]); }
  }
  return { tris, edges, startRing: full.startRing, endRing: full.endRing, du, dv };
}

function baseSolid(m: Member): Solid {
  const prof = getProfile(m.profile);
  const f = localFrame(m);
  if (m.contour && m.contour.length >= 3 && prof.family === 'PL') return contourSolid(m, f, prof.dims.t);
  const vTop = Math.max(...prof.outline.outer.map((p) => p.v));
  const vBot = Math.min(...prof.outline.outer.map((p) => p.v));
  // top: פני עליון על הקו · purlin: פני תחתון על הקו וציר הווב על הקו (מגע 0 מ"מ עם האגף העליון של הקורה)
  const uMin = Math.min(...prof.outline.outer.map((p) => p.u));
  const dv = m.anchor === 'top' ? -vTop : m.anchor === 'purlin' || m.anchor === 'corner' ? -vBot : 0;
  const du = (m.anchor === 'purlin' ? -webCenterU(m.profile) : m.anchor === 'corner' ? -uMin : 0) + (m.shiftU ?? 0);

  const startPlane: Plane = m.startCut ?? { point: m.start, normal: f.ex };
  const endPlane: Plane = m.endCut ?? { point: m.end, normal: f.ex };

  const place = (p: P2, base: Vec3, plane: Plane): Vec3 => {
    const q = add(base, add(scale(f.u, p.u + du), scale(f.v, p.v + dv)));
    const sd = plane === startPlane ? m.saddle?.start : m.saddle?.end;
    const ts = sd ? saddleT(q, f.ex, sd, plane === startPlane ? 1 : -1) : null;
    const t = ts ?? linePlaneT(q, f.ex, plane);
    return t === null ? q : add(q, scale(f.ex, t));
  };

  // S3: קיטום (cope) בקצה קורת I — מוצק מדורג (חתך מקוצץ בקטע הקצה); בלי קיטום/חתך חלול/פלטה: המסלול הרגיל
  if (m.cope && (m.cope.start || m.cope.end) && prof.family !== 'PL' && prof.outline.holes.length === 0 && !m.snip) {
    const cs = copedSolid(m, f, prof.outline.outer, vTop, vBot, startPlane, endPlane, place, du, dv);
    if (cs) return cs;
  }

  // מקשח עם קיטום פינות: טבעת משושה — הקודקודים בצד הקיטום מוזזים לאורך הציר ב-c בכל קצה
  const snip = m.snip && prof.family === 'PL' && m.snip.c > 0 ? m.snip : null;
  let outer = prof.outline.outer;
  let shift: number[] = outer.map(() => 0);
  if (snip) {
    const b = prof.dims.b, t = prof.dims.t, c = Math.min(snip.c, b / 2, f.length / 2 - 1), sd = snip.side;
    const raw: [number, number, number][] = [[-b / 2, -t / 2, 0], [b / 2, -t / 2, 0], [b / 2, t / 2, 0], [-b / 2, t / 2, 0]];
    const out: [number, number, number][] = [];
    raw.forEach((q, i) => {
      if (Math.sign(q[0]) !== sd) { out.push(q); return; }
      // הנקודה הנוספת על הצלע האופקית (v קבוע): לפני הקודקוד אם הצלע הקודמת אופקית, אחרת אחריו
      const prev = raw[(i + 3) % 4];
      const ins: [number, number, number] = [q[0] - sd * c, q[1], 0];
      if (Math.abs(prev[1] - q[1]) < 1e-9) out.push(ins, [q[0], q[1], 1]); else out.push([q[0], q[1], 1], ins);
    });
    outer = out.map(([u, v]) => ({ u, v }));
    shift = out.map((q) => q[2] * c);
  }
  const rings = [outer, ...prof.outline.holes];
  const S = rings.map((r, ri) => r.map((p, i) => { const q = place(p, m.start, startPlane); return ri === 0 && shift[i] ? add(q, scale(f.ex, shift[i])) : q; }));
  const E = rings.map((r, ri) => r.map((p, i) => { const q = place(p, m.end, endPlane); return ri === 0 && shift[i] ? add(q, scale(f.ex, -shift[i])) : q; }));

  const tris: number[] = [];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  // צדדים
  rings.forEach((r, ri) => {
    const n = r.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(S[ri][i], S[ri][j], E[ri][j]);
      pushTri(S[ri][i], E[ri][j], E[ri][i]);
    }
  });
  // מכסים
  const contour = outer.map((p) => new Vector2(p.u, p.v));
  const holes = prof.outline.holes.map((h) => h.map((p) => new Vector2(p.u, p.v)));
  let faces = ShapeUtils.triangulateShape(contour, holes);
  if (snip) {
    // שני מישורים בכל קצה: פאת הקצה (קודקודים לא מוזזים) ופאת הקיטום (רצף: נקודה נוספת, מוזזים, נקודה נוספת)
    const n6 = outer.length, fan = (ids: number[]) => ids.slice(1, -1).map((_, k) => [ids[0], ids[k + 1], ids[k + 2]]);
    const st = shift.findIndex((x, i) => x > 0 && !(shift[(i - 1 + n6) % n6] > 0));
    const cham = [(st - 1 + n6) % n6, st, (st + 1) % n6, (st + 2) % n6];
    const endF = [(st + 2) % n6, (st + 3) % n6, (st + 4) % n6, (st + 5) % n6];
    faces = [...fan(endF), ...fan(cham)];
  }
  const flat = (arr: Vec3[][]) => arr.flat();
  const sFlat = flat(S), eFlat = flat(E);
  for (const [a, b, c] of faces) {
    pushTri(sFlat[a], sFlat[c], sFlat[b]);
    pushTri(eFlat[a], eFlat[b], eFlat[c]);
  }
  // קווי מתאר: טבעות קצה + קווים לאורך בפינות חדות בלבד
  const edges: number[] = [];
  const seg = (a: Vec3, b: Vec3) => edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
  rings.forEach((r, ri) => {
    const n = r.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      seg(S[ri][i], S[ri][j]);
      seg(E[ri][i], E[ri][j]);
      if (isSharp(r, i)) seg(S[ri][i], E[ri][i]);
    }
  });
  if (snip) { // קו המפגש בין פאת הקצה לפאת הקיטום
    const ins = outer.map((_, i) => i).filter((i) => !shift[i] && (shift[(i + 1) % outer.length] || shift[(i - 1 + outer.length) % outer.length]));
    if (ins.length === 2) { seg(S[0][ins[0]], S[0][ins[1]]); seg(E[0][ins[0]], E[0][ins[1]]); }
  }
  return { tris, edges, startRing: S[0], endRing: E[0], du, dv };
}

/** מרחק לאורך d מנקודה עד גליל (חיתוך אוכף); side = הצד שממנו האלמנט יוצא מהגליל. null = הקו אינו פוגש את הגליל */
export function saddleT(q: Vec3, d: Vec3, s: Saddle, side: 1 | -1): number | null {
  const w = sub(q, s.p);
  const dp = sub(d, scale(s.axis, dot(d, s.axis))), wp = sub(w, scale(s.axis, dot(w, s.axis)));
  const A = dot(dp, dp), B = 2 * dot(dp, wp), C = dot(wp, wp) - s.r * s.r, D = B * B - 4 * A * C;
  if (A < 1e-9 || D < 0) return null;
  return (-B + side * Math.sqrt(D)) / (2 * A);
}

/** פלטה בצורה חופשית: המתאר במישור (ex, u), עובי לאורך v. startRing = פני v−, endRing = פני v+ (צלעות העובי מחברות ביניהן). */
function contourSolid(m: Member, f: ReturnType<typeof localFrame>, t: number): Solid {
  let c = m.contour!;
  let area = 0;
  for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; area += a.s * b.u - b.s * a.u; }
  if (area < 0) c = [...c].reverse();
  const at = (p: { s: number; u: number }, k: number): Vec3 => add(add(add(m.start, scale(f.ex, p.s)), scale(f.u, p.u)), scale(f.v, k * t / 2));
  const S = c.map((p) => at(p, -1)), E = c.map((p) => at(p, 1));
  const tris: number[] = [], edges: number[] = [];
  const pushTri = (a: Vec3, b: Vec3, d: Vec3) => tris.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
  const seg = (a: Vec3, b: Vec3) => edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const n = c.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pushTri(S[i], S[j], E[j]); pushTri(S[i], E[j], E[i]);
    seg(S[i], S[j]); seg(E[i], E[j]);
    if (isSharp(c.map((p) => ({ u: p.s, v: p.u })), i)) seg(S[i], E[i]);
  }
  for (const [a, b, d] of ShapeUtils.triangulateShape(c.map((p) => new Vector2(p.s, p.u)), [])) { pushTri(S[a], S[d], S[b]); pushTri(E[a], E[b], E[d]); }
  return { tris, edges, startRing: S, endRing: E, du: 0, dv: 0 };
}

/** שטח מתאר פלטה חופשית (mm²) */
export function contourArea(c: { s: number; u: number }[]): number {
  let a = 0;
  for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p.s * q.u - q.s * p.u; }
  return Math.abs(a) / 2;
}

function isSharp(r: P2[], i: number): boolean {
  const n = r.length;
  const a = r[(i - 1 + n) % n], b = r[i], c = r[(i + 1) % n];
  const d1 = Math.atan2(b.v - a.v, b.u - a.u), d2 = Math.atan2(c.v - b.v, c.u - b.u);
  let d = Math.abs(d2 - d1);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d > (35 * Math.PI) / 180;
}

/** אורך חיתוך מעשי: האורך המרבי של האלמנט לאחר חיתוכי הקצה (על פני הקודקודים). */
export function cutLength(m: Member): { max: number; min: number } {
  if (m.contour) { const ss = m.contour.map((p) => p.s); const l = Math.max(...ss) - Math.min(...ss); return { max: l, min: l }; }
  // Stock envelope between end cuts. A local flange cope is a separate machining operation.
  const s = memberSolid(m.cope?{...m,cope:undefined}:m);
  const f = localFrame(m);
  let max = 0, min = Infinity;
  for (let i = 0; i < s.startRing.length; i++) {
    const d = s.endRing[i], a = s.startRing[i];
    const l = (d.x - a.x) * f.ex.x + (d.y - a.y) * f.ex.y + (d.z - a.z) * f.ex.z;
    max = Math.max(max, l); min = Math.min(min, l);
  }
  return { max, min };
}


/** קיטום מלבני של טבעת לפי טווח v (Sutherland–Hodgman על שני חצאי מישור); שומר סדר/כיוון, מסיר כפילויות */
export function clipRing(r: P2[], lo: number, hi: number): P2[] {
  const half = (pts: P2[], keep: (p: P2) => boolean, at: (a: P2, b: P2) => P2): P2[] => {
    const out: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ka = keep(a), kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) out.push(at(a, b));
    }
    return out;
  };
  const cutV = (c: number) => (a: P2, b: P2): P2 => { const t = (c - a.v) / (b.v - a.v); return { u: a.u + t * (b.u - a.u), v: c }; };
  let q = half(r, (p) => p.v <= hi + 1e-9, cutV(hi));
  q = half(q, (p) => p.v >= lo - 1e-9, cutV(lo));
  return q.filter((p, i) => { const n = q[(i + 1) % q.length]; return Math.hypot(p.u - n.u, p.v - n.v) > 1e-7; });
}

function copedSolid(m: Member, f: ReturnType<typeof localFrame>, outer: P2[], vTop: number, vBot: number, startPlane: Plane, endPlane: Plane, place: (p: P2, base: Vec3, plane: Plane) => Vec3, du: number, dv: number, noArc = false): Solid | null {
  const cp = m.cope!;
  const tOf = (q: Vec3) => dot(sub(q, m.start), f.ex);
  const sT = Math.min(...outer.map((p) => tOf(place(p, m.start, startPlane))));
  const eT = Math.max(...outer.map((p) => tOf(place(p, m.end, endPlane))));
  const stS = [cp.start?.top?.c ?? 0, cp.start?.bottom?.c ?? 0].map((c) => sT + c);
  const stE = [cp.end?.top?.c ?? 0, cp.end?.bottom?.c ?? 0].map((c) => eT - c);
  if (Math.max(...stS) >= Math.min(...stE) - 1e-6 || Math.max(...stS) >= eT || Math.min(...stE) <= sT) return null; // קיטומים חופפים/ארוכים מהאלמנט — לא נבנה מוצק מדורג
  // רשימת קיטומים; רדיוס (r) מוגבל לאורך ולעומק הקיטום. הקשת: רבע עיגול משיק לרצפת הקיטום ולדופן האנכית (כמו copeProfile ב-S3)
  type Notch = { end: 's' | 'e'; top: boolean; c: number; d: number; r: number };
  const notches: Notch[] = [];
  for (const [end, e] of [['s', cp.start], ['e', cp.end]] as const) {
    if (!e) continue;
    for (const [top, n] of [[true, e.top], [false, e.bottom]] as const) {
      if (!n) continue;
      notches.push({ end, top, c: n.c, d: n.d, r: noArc ? 0 : Math.max(0, Math.min(e.r ?? 0, n.c, n.d)) });
    }
  }
  const ARC_N = 8;
  const tpOf = (n: Notch, t: number) => (n.end === 's' ? t - sT : eT - t);
  /** טווח v חי בתחנה t; side=+1 הגבול מימין (t גדל), −1 משמאל */
  const rangeAt = (t: number, side: 1 | -1): { lo: number; hi: number } => {
    let lo = vBot, hi = vTop;
    for (const n of notches) {
      const tp = tpOf(n, t), sd = n.end === 's' ? side : -side;
      const inside = tp < n.c - 1e-6 || (Math.abs(tp - n.c) <= 1e-6 && sd < 0);
      if (!inside) continue;
      let red = n.d;
      if (n.r > 0 && tp > n.c - n.r) { const x = Math.min(tp - (n.c - n.r), n.r); red = n.d - n.r + Math.sqrt(Math.max(0, n.r * n.r - x * x)); }
      if (n.top) hi = Math.min(hi, vTop - red); else lo = Math.max(lo, vBot + red);
    }
    return { lo, hi };
  };
  const raw: number[] = [];
  for (const n of notches) {
    const tps = n.r > 0 ? Array.from({ length: ARC_N + 1 }, (_, j) => n.c - n.r + (n.r * j) / ARC_N) : [n.c];
    // תחנות נוספות היכן שעומק הקיטום חוצה גובה של קודקוד בחתך (סיבוב/גבול אגף) — שם משתנה הטופולוגיה של הטבעת
    if (n.r > 0) for (const L of new Set(outer.map((p) => p.v))) {
      const red = n.top ? vTop - L : L - vBot, q = red - (n.d - n.r);
      if (q > 1e-6 && q < n.r - 1e-6) tps.push(n.c - n.r + Math.sqrt(n.r * n.r - q * q));
    }
    for (const tp of tps) raw.push(n.end === 's' ? sT + tp : eT - tp);
  }
  const stations: number[] = [];
  for (const t of raw.filter((t) => t > sT + 1e-6 && t < eT - 1e-6).sort((a, b) => a - b)) if (!stations.length || t - stations[stations.length - 1] > 1e-6) stations.push(t);
  const ts = [sT, ...stations, eT];
  const planes: Plane[] = [startPlane, ...stations.map((t) => ({ point: add(m.start, scale(f.ex, t)), normal: f.ex })), endPlane];
  const tris: number[] = [], edges: number[] = [];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const seg = (a: Vec3, b: Vec3) => edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const placeRing = (r: P2[], plane: Plane) => r.map((p) => place(p, m.start, plane));
  /** פאה שטוחה: משולשים עם נורמל החוצה (n) */
  const face = (r: P2[], plane: Plane, n: Vec3) => {
    if (r.length < 3) return;
    const P = placeRing(r, plane);
    for (const [a, b, c] of ShapeUtils.triangulateShape(r.map((p) => new Vector2(p.u, p.v)), [])) {
      const nn = cross(sub(P[b], P[a]), sub(P[c], P[a]));
      if (dot(nn, n) >= 0) pushTri(P[a], P[b], P[c]); else pushTri(P[a], P[c], P[b]);
    }
    for (let i = 0; i < P.length; i++) seg(P[i], P[(i + 1) % P.length]);
  };
  let startRing: Vec3[] = [], endRing: Vec3[] = [];
  const nIv = ts.length - 1;
  const first: P2[][] = [], last: P2[][] = [];
  for (let k = 0; k < nIv; k++) {
    const a = rangeAt(ts[k], 1), b = rangeAt(ts[k + 1], -1), mid = rangeAt((ts[k] + ts[k + 1]) / 2, 1);
    const Rm = clipRing(outer, mid.lo, mid.hi);
    // בקצה האינטרוול שעומד בדיוק על גובה קודקוד, הטבעת מאבדת קודקוד כפול; מזיזים 1e-4 מ"מ לכיוון הפנים כדי לשמור על אותה טופולוגיה
    const ringAt = (e: { lo: number; hi: number }): P2[] => {
      let R = clipRing(outer, e.lo, e.hi);
      if (R.length !== Rm.length) R = clipRing(outer, e.lo + Math.sign(mid.lo - e.lo) * 1e-4, e.hi + Math.sign(mid.hi - e.hi) * 1e-4);
      return R;
    };
    const R0 = ringAt(a), R1 = ringAt(b);
    if (R0.length !== R1.length) return noArc ? null : copedSolid(m, f, outer, vTop, vBot, startPlane, endPlane, place, du, dv, true); // טופולוגיה משתנה בין התחנות — חוזרים לקיטום מדורג
    first.push(R0); last.push(R1);
    const S = placeRing(R0, planes[k]), E = placeRing(R1, planes[k + 1]);
    const n = R0.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(S[i], S[j], E[j]); pushTri(S[i], E[j], E[i]);
      if (isSharp(R0, i)) seg(S[i], E[i]);
    }
    if (k === 0) startRing = S;
    if (k === nIv - 1) endRing = E;
  }
  face(first[0]!, startPlane, scale(f.ex, -1));
  face(last[nIv - 1]!, endPlane, f.ex);
  // פאות מדרגה בכל תחנה עם קפיצה: החומר של הצד הגדול שנחשף לצד הקטן (נורמל לכיוון הקטע הקטן)
  for (let k = 0; k < nIv - 1; k++) {
    const A = rangeAt(ts[k + 1], -1), B = rangeAt(ts[k + 1], 1);
    const plane = planes[k + 1]!;
    if (Math.abs(A.hi - B.hi) > 1e-9) { // פס עליון
      const bigIsA = A.hi > B.hi;
      face(clipRing(outer, Math.min(A.hi, B.hi), Math.max(A.hi, B.hi)), plane, scale(f.ex, bigIsA ? 1 : -1));
    }
    if (Math.abs(A.lo - B.lo) > 1e-9) { // פס תחתון
      const bigIsA = A.lo < B.lo;
      face(clipRing(outer, Math.min(A.lo, B.lo), Math.max(A.lo, B.lo)), plane, scale(f.ex, bigIsA ? 1 : -1));
    }
  }
  return { tris:splitCopeSeams(tris), edges, startRing, endRing, du, dv };
}
