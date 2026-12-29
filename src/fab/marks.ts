import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import { coreMarkKey } from './core-review';
import { machiningMeasures } from '../geometry/kernel';
import { stamp } from '../core/source';
import { localFrame } from '../geometry/frame';
import { clipRing, contourArea, memberSolid } from '../geometry/solid';
import { axialExtent } from '../geometry/parts';
import { getProfile, massPerMeter } from '../profiles/library';
import { getMaterial } from '../profiles/materials';
import type { DerivedModel, FabPart, Member, MemberKind, Project } from '../model/types';

/** חור בחלק: מיקום לאורך החלק (מתחילת החלק), קואורדינטה רוחבית על הפאה, קוטר, והפאה (ווב/אגף). */
export interface Hole { t: number; c: number; c2?: number; d: number; face: 'web' | 'flange' | 'section'; boltId: string; /** חור אובלי: אורך כולל לאורך ציר החלק */ slot?: number }

/** חריץ בקצה חלק פרופיל חלול (G12), בקואורדינטות החלק: פתח ב-t0, תחתית ב-t1, מרכז הרוחב c על ציר `view` ('u'/'v'), רוחב w. נתון ייצור — לא קונטור ב-NC1. */
export interface PartSlot { view: 'u' | 'v'; t0: number; t1: number; c: number; w: number; /** צלע הייחוס (הצלע התחתונה במבט) באותה קואורדינטה כמו c */ ref: number }

export interface MarkedPart extends FabPart {
  mark: string;
  provisional: boolean;
  kind: MemberKind;
  desc: string;
  weight: number;   // ק"ג
  holes: Hole[];
  slots: PartSlot[];
  /** זוויות חיתוך קצה (מעלות מהניצב) */
  cutStart: number;
  cutEnd: number;
  assembly: string;   // מזהה מכלול
  signature: string;
  /** חתימה בפורמט שלפני 1.119.0 (0.5 מ"מ, בלי צד אגף) — למיגרציית רישום קיים בלבד */
  legacySignature?: string;
}

export interface Assembly { id: string; mark: string; provisional: boolean; main: string; parts: string[]; weight: number; signature: string; kind: MemberKind; /** חתימה ישנה (סימוני חלקים בלבד) — למיגרציית רישום */ legacySignature?: string }

/** קבוצה שאוחדה בסבולת מספור: חתימת הנציג, אורכו, ואורכי החלקים שצורפו אליו */
export interface UnifiedMark { signature: string; length: number; from: number[]; profile: string; mark?: string; /** F5-04: הסטייה המרבית (מ"מ) בין חלק שאוחד לנציג — באורך או במיקום חור; ≤ markTol */ maxDelta?: number }
export interface Fabrication { parts: MarkedPart[]; assemblies: Assembly[]; byPart: Map<string, MarkedPart>; changed: { id: string; from: string; to: string }[]; unified?: UnifiedMark[] }

const PREFIX: Record<MemberKind, string> = {
  column: 'c', rafter: 'r', beam: 'b', brace: 'br', purlin: 'p', girt: 'g', cleat: 'cl', plate: 'pl', bolt: 'x', anchor: 'a',
};
const APREFIX: Record<MemberKind, string> = {
  column: 'C', rafter: 'R', beam: 'B', brace: 'BR', purlin: 'P', girt: 'G', cleat: 'CL', plate: 'BP', bolt: 'X', anchor: 'A',
};

/** רזולוציית חתימה ישנה (0.5 מ"מ) — רק למיגרציית רישום */
const r1 = (n: number) => (Math.round(n * 2) / 2).toFixed(1);
/** F5-05: רזולוציית חתימה 0.1 מ"מ (תואם סבולת האורך של הפלטפורמה) */
const r2 = (n: number) => { const v = Math.round(n * 10) / 10; return (Object.is(v, -0) ? 0 : v).toFixed(1); };

/** אמצע טווח v של מוצק האלמנט (יחסית לציר) — מפריד אגף עליון מתחתון בחור באגף */
const centerCache = new WeakMap<Member, Vec3>();
function solidCenter(m: Member): Vec3 {
  const hit = centerCache.get(m); if (hit) return hit;
  const pts = [...memberSolid(m, []).startRing, ...memberSolid(m, []).endRing];
  const c = scale(pts.reduce((a, q) => add(a, q), { x: 0, y: 0, z: 0 }), 1 / Math.max(1, pts.length));
  centerCache.set(m, c); return c;
}
const vMidCache = new WeakMap<Member, number>();
function vMid(m: Member): number {
  const hit = vMidCache.get(m); if (hit !== undefined) return hit;
  const f = localFrame(m), s = memberSolid(m, []);
  const vs = [...s.startRing, ...s.endRing].map((q) => dot(sub(q, m.start), f.v));
  const r = (Math.min(...vs) + Math.max(...vs)) / 2; vMidCache.set(m, r); return r;
}

function cutAngle(m: Member, end: 'start' | 'end'): number {
  const f = localFrame(m);
  const pl = end === 'start' ? m.startCut : m.endCut;
  if (!pl) return 0;
  const c = Math.abs(dot(pl.normal, f.ex));
  return Math.round((Math.acos(Math.min(1, c)) * 180) / Math.PI * 10) / 10;
}

const boltIndex = new WeakMap<DerivedModel, Map<string, import('../model/types').BoltInfo[]>>();
function boltsThrough(d: DerivedModel, id: string) {
  let idx = boltIndex.get(d);
  if (!idx) {
    idx = new Map();
    for (const c of d.connections) for (const b of c.bolts) for (const h of b.holesIn) idx.set(h, [...(idx.get(h) ?? []), b]);
    // חורים ללא בורג — כחורי "בורג" מדומים (מיקום, ציר, קוטר)
    for (const c of d.connections) for (const h of c.holes ?? []) {
      const pb = { id: h.id, connId: c.id, p: h.p, axis: h.axis, d: h.d, hole: h.d, grade: '', standard: 'HOLE', grip: 0, length: 0, location: 'shop' as const, holesIn: [h.memberId], ...(h.slot ? { slots: { [h.memberId]: h.slot } } : {}) };
      idx.set(h.memberId, [...(idx.get(h.memberId) ?? []), pb]);
    }
    boltIndex.set(d, idx);
  }
  return idx.get(id) ?? [];
}

const HOLLOW = new Set(['RHS', 'SHS', 'CHS']);
/** חתכים שבהם אגף עליון ותחתון נבדלים (F5-07) */
const FLANGED = new Set(['IPE', 'HEA', 'HEB', 'HEM', 'INP', 'UPN', 'UPE', 'C', 'Z']);

/**
 * F5-06: חתימת מכלול = סימוני החלקים + מיקום כל חלק יחסית לחלק הראשי (במערכת הצירים שלו, מ"מ שלמים),
 * כיוונו (ex ו-u, 0.01) ורשימת ריתוכי המסגריה בין חלקי המכלול (סימוני הצדדים, גודל, אורך).
 */
function assemblySignature(d: DerivedModel, main: MarkedPart, ps: MarkedPart[], welds: { a: string; b: string; sig: string }[], find: (id: string) => string, all: MarkedPart[]): string {
  const mm = d.byId.get(main.memberId);
  const rk = (n: number) => String(Math.round(n * 100) / 100 || 0);
  const ri = (n: number) => String(Math.round(n) || 0);
  const fm = mm ? localFrame(mm) : null;
  // נקודת ייחוס = מרכז מוצק האלמנט (לא נקודת ההתחלה: עוגן top/center מזיז את ההתחלה בחצי עובי ללא שינוי פיזי)
  const at = (m: Member, x: MarkedPart) => add(solidCenter(m), scale(localFrame(m).ex, x.t0));
  // ארבעת הסיבובים של 180° סביב צירי החלק הראשי (זהות, ex, u, v): מכלול שמתקבל מסיבוב פיזי של אחר הוא אותו מכלול. שיקוף — הבדל אמיתי (ימני/שמאלי).
  const ROT: [number, number, number][] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  const variants = ROT.map(([se, su, sv]) => ps.filter((x) => x !== main).map((x) => {
    const mx = d.byId.get(x.memberId);
    if (!mm || !fm || !mx) return x.mark;
    const rel = sub(at(mx, x), at(mm, main)), fx = localFrame(mx);
    const pe = dot(rel, fm.ex);
    const pos = [se === -1 ? main.length - pe : pe, su * dot(rel, fm.u), sv * dot(rel, fm.v)].map(ri).join(',');
    // כיוון = ציר ולא וקטור מכוון (פלטה סימטרית מקבלת סימן שרירותי בין מסלולי יצירה); ימני/שמאלי נשאר במיקום
    const ori = [dot(fx.ex, fm.ex), dot(fx.ex, fm.u), dot(fx.ex, fm.v), dot(fx.u, fm.ex), dot(fx.u, fm.u), dot(fx.u, fm.v)].map((n) => rk(Math.abs(n))).join(',');
    return `${x.mark}@${pos}~${ori}`;
  }).sort().join('+'));
  const items = [variants.sort()[0]!].filter((x) => x !== '');
  const root = find(main.id), markOf = new Map(all.map((x) => [x.id, x.mark]));
  const ws = welds.filter((w) => find(w.a) === root && find(w.b) === root).map((w) => `${[markOf.get(w.a), markOf.get(w.b)].sort().join('-')}:${w.sig}`).sort();
  return [main.mark, ...items, ...(ws.length ? [`W[${ws.join(';')}]`] : [])].join('+');
}
/** קוטר חור אוורור/ניקוז לגלוון לפי המידה הגדולה של החתך (הנחיה מקובלת, ISO 14713-2 — לאישור המגלוון) */
export function ventDia(D: number): number { return D <= 40 ? 10 : D <= 80 ? 12 : D <= 120 ? 16 : D <= 200 ? 20 : 25; }

export interface VentHole { p: Vec3; axis: Vec3; d: number; t: number; c: number; c2: number }
const ventCache = new WeakMap<DerivedModel, Map<string, VentHole[]>>();
/**
 * חורי אוורור/ניקוז לגלוון בפרופיל סגור (RHS/SHS/CHS) שקצהו אטום בפלטה מרותכת במסגריה:
 * שני חורים בכל קצה אטום, על פאות נגדיות ובפינות נגדיות (אוויר יוצא למעלה, אבץ מתנקז למטה).
 */
export function ventHoles(m: Member, d: DerivedModel): VentHole[] {
  let cache = ventCache.get(d);
  if (!cache) { cache = new Map(); ventCache.set(d, cache); }
  const hit = cache.get(m.id); if (hit) return hit;
  const out: VentHole[] = [];
  cache.set(m.id, out);
  const pr = getProfile(m.profile);
  if (!HOLLOW.has(pr.family) || m.kind === 'plate') return out;
  const f = localFrame(m);
  const { tMin, tMax } = axialExtent(m);
  const s = memberSolid(m, []);
  const cen = s.startRing.reduce((a, q) => add(a, q), { x: 0, y: 0, z: 0 } as Vec3);
  const c0 = scale(cen, 1 / Math.max(1, s.startRing.length));
  const r0 = sub(c0, m.start);
  const uC = dot(r0, f.u), vC = dot(r0, f.v);
  const h = pr.props.h, b = pr.props.b ?? h, tw = pr.dims.t ?? 4;
  const D = Math.max(h, b), dd = ventDia(D);
  const welded = new Set<string>();
  for (const c of d.connections) for (const w of c.welds) if (w.location === 'shop' && w.between.includes(m.id)) for (const x of w.between) if (x !== m.id) welded.add(x);
  let startFace: number | null = null, endFace: number | null = null;
  for (const id of welded) {
    const pm = d.byId.get(id);
    if (!pm || pm.kind !== 'plate') continue;
    const ps = memberSolid(pm, []);
    const vs = [...ps.startRing, ...ps.endRing].map((q) => { const r = sub(q, m.start); return { t: dot(r, f.ex), u: dot(r, f.u) - uC, v: dot(r, f.v) - vC }; });
    const tLo = Math.min(...vs.map((q) => q.t)), tHi = Math.max(...vs.map((q) => q.t));
    const uR = Math.max(...vs.map((q) => q.u)) - Math.min(...vs.map((q) => q.u)), vR = Math.max(...vs.map((q) => q.v)) - Math.min(...vs.map((q) => q.v));
    if (uR < 0.8 * b || vR < 0.8 * h) continue; // לא מכסה את החתך (לשונית, פח צד)
    const tc = (tLo + tHi) / 2;
    if (Math.abs(tc - tMin) < 120 + (tHi - tLo) / 2) startFace = Math.max(startFace ?? -Infinity, Math.min(tHi, tMin + 400));
    else if (Math.abs(tc - tMax) < 120 + (tHi - tLo) / 2) endFace = Math.min(endFace ?? Infinity, Math.max(tLo, tMax - 400));
  }
  const cu = Math.max(0, b / 2 - tw - dd / 2 - 4);
  const push = (t: number) => {
    for (const sg of [1, -1] as const) {
      const c = uC + sg * cu, c2 = vC + sg * (h / 2);
      out.push({ p: add(add(add(m.start, scale(f.ex, t)), scale(f.u, c)), scale(f.v, c2)), axis: scale(f.v, -sg), d: dd, t, c, c2 });
    }
  };
  // חורי אוורור שהוגדרו בפרט מותאם
  for (const c of d.connections) for (const v of c.vents ?? []) if (v.memberId === m.id) {
    const r = sub(v.p, m.start);
    out.push({ p: v.p, axis: v.axis, d: v.d, t: dot(r, f.ex), c: dot(r, f.u), c2: dot(r, f.v) });
  }
  if (out.length) return out;
  if (startFace !== null) push(Math.max(startFace, tMin) + dd / 2 + 15);
  if (endFace !== null) push(Math.min(endFace, tMax) - dd / 2 - 15);
  return out;
}

/** חריצי קצה באלמנט (`Connection.slots`), בקואורדינטות האלמנט (t מתחילת האלמנט). */
export function memberSlots(m: Member, d: DerivedModel): PartSlot[] {
  const f = localFrame(m);
  const out: PartSlot[] = [];
  let lo: { u: number; v: number } | null = null; // צלעות החתך, כולל היסט העוגן
  const low = () => { if (!lo) { const s = memberSolid(m, []), o = getProfile(m.profile).outline.outer; lo = { u: Math.min(...o.map((q) => q.u)) + s.du, v: Math.min(...o.map((q) => q.v)) + s.dv }; } return lo; };
  for (const c of d.connections) for (const sl of c.slots ?? []) {
    if (sl.memberId !== m.id) continue;
    const r = sub(sl.p, m.start), dt = dot(sl.axis, f.ex);
    if (Math.abs(dt) < 0.9) continue; // החריץ אינו לאורך הציר
    const view: 'u' | 'v' = Math.abs(dot(sl.nrm, f.u)) >= Math.abs(dot(sl.nrm, f.v)) ? 'u' : 'v';
    const t0 = dot(r, f.ex);
    out.push({ view, t0, t1: t0 + Math.sign(dt) * sl.L, c: view === 'u' ? dot(r, f.u) : dot(r, f.v), w: sl.w, ref: low()[view] });
  }
  return out.sort((a, b) => a.t0 - b.t0 || a.c - b.c);
}

/** חורים באלמנט מכל הברגים שעוברים בו. */
export function memberHoles(m: Member, d: DerivedModel): Hole[] {
  const out: Hole[] = [];
  const f = localFrame(m);
  for (const b of boltsThrough(d, m.id)) {
    const r = sub(b.p, m.start);
    const t = dot(r, f.ex);
    if (Math.abs(dot(b.axis, f.ex)) > 0.9) {
      // בורג לאורך ציר האלמנט (פלטת קצה): חור במישור החתך (u, v)
      out.push({ t: 0, c: dot(r, f.u), c2: dot(r, f.v), d: b.hole, face: 'section', boltId: b.id });
      continue;
    }
    const throughV = Math.abs(dot(b.axis, f.v)) > Math.abs(dot(b.axis, f.u));
    // דרך אגף (ציר הבורג לאורך v) ⇒ קואורדינטה רוחבית u; דרך ווב ⇒ קואורדינטה v
    const cc = throughV ? dot(r, f.u) : dot(r, f.v);
    const sl = b.slots?.[m.id];
    out.push({ t, c: cc, c2: throughV ? dot(r, f.v) : dot(r, f.u), d: b.hole, face: throughV ? 'flange' : 'web', boltId: b.id, ...(sl && sl > b.hole ? { slot: Math.round(sl) } : {}) });
  }
  ventHoles(m, d).forEach((v, i) => out.push({ t: v.t, c: v.c, c2: v.c2, d: v.d, face: 'flange', boltId: `VENT.${i + 1}` }));
  return out.sort((a, b) => a.t - b.t || a.c - b.c);
}

/** S3: משקל החומר שהוסר בקיטום קצה (ק"ג) — שטח הפס שהוסר מהחתך × אורך הקיטום; רק לקצוות שהחלק כולל */
function copeLoss(m: Member, pr: ReturnType<typeof getProfile>, first: boolean, last: boolean, density: number): number {
  if (!m.cope || pr.outline.holes.length > 0) return 0;
  const outer = pr.outline.outer;
  const area = (r: { u: number; v: number }[]) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; a += p.u * q.v - q.u * p.v; } return Math.abs(a) / 2; };
  const vTop = Math.max(...outer.map((p) => p.v)), vBot = Math.min(...outer.map((p) => p.v)), full = area(outer);
  let mm3 = 0;
  for (const e of [first ? m.cope.start : undefined, last ? m.cope.end : undefined]) {
    if (!e) continue;
    // שטח הנגרע בעומק red; האינטגרל לאורך הקיטום: חלק שטוח מדויק + קשת (רדיוס r) בדגימה
    const loss = (n: { c: number; d: number }, top: boolean): number => {
      const at = (red: number) => full - area(top ? clipRing(outer, -1e9, vTop - red) : clipRing(outer, vBot + red, 1e9));
      const r = Math.max(0, Math.min(e.r ?? 0, n.c, n.d));
      if (r <= 0) return at(n.d) * n.c;
      const N = 64;
      let a = at(n.d) * (n.c - r);
      for (let j = 0; j < N; j++) { const x = (r * (j + 0.5)) / N; a += at(n.d - r + Math.sqrt(Math.max(0, r * r - x * x))) * (r / N); }
      return a;
    };
    if (e.top) mm3 += loss(e.top, true);
    if (e.bottom) mm3 += loss(e.bottom, false);
  }
  return (mm3 * density) / 1e9;
}

/**
 * מספור: חלקים זהים (חתך, חומר, אורך, חיתוכים, חורים) מקבלים אותו סימון. סימון קיים ברישום נשמר
 * (יציבות); חתימה חדשה מקבלת סימון זמני עד הרצת "מספור". שינוי סימון של חלק נרשם בהיסטוריה.
 */
export function computeFabrication(project: Project, d: DerivedModel): Fabrication {
  const reg = project.marks;
  const counters = { ...reg.counters };
  const parts: MarkedPart[] = [];
  const shapes = new Map<string, { key: string; length: number; ts: number[] }>();
  const legacySig = new Map<string, string>();
  for (const p of d.parts) {
    const m = d.byId.get(p.memberId);
    if (!m) continue;
    const pr = getProfile(p.profile);
    const first = p.index === 1, last = p.t1 >= axialExtent(m).tMax - 0.01;
    const holes = memberHoles(m, d).filter((h) => h.t >= p.t0 - 0.01 && h.t <= p.t1 + 0.01).map((h) => ({ ...h, t: h.t - p.t0 }));
    const slots = memberSlots(m, d).filter((x) => x.t0 >= p.t0 - 0.5 && x.t0 <= p.t1 + 0.5).map((x) => ({ ...x, t0: x.t0 - p.t0, t1: x.t1 - p.t0 }));
    const cutStart = first ? cutAngle(m, 'start') : 0, cutEnd = last ? cutAngle(m, 'end') : 0;
    // חתימה: חורים באגף/ווב — מיקום לאורך ורוחב; חלק הפוך קצה-לקצה זהה.
    // F5-05: רזולוציה 0.1 מ"מ (היה 0.5). F5-07: חור באגף נושא את הצד (עליון/תחתון) — חלק עם חור באגף העליון אינו זהה לחלק עם חור באגף התחתון.
    // `legacy` = הפורמט הקודם (0.5 מ"מ, בלי צד) — רק למיגרציית הרישום (ראו `legacySig`).
    const vmid = vMid(m);
    const build = (R: (n: number) => string, side: boolean) => {
      // צד האגף (כמו ב-DSTV: c2 מעל/מתחת לאמצע החתך) נקבע רק לחתכים עם אגפים — בפלטה/חלול מרכז הבורג באמצע ⇒ אין צד
      const sideOf = (h: { face: string; c2?: number }) => (side && FLANGED.has(pr.family) && h.face === 'flange' ? ((h.c2 ?? 0) > vmid ? 'o' : 'u') : '');
      const hs = (rev: boolean) => holes.map((h) => h.face === 'section' ? `${h.face}${R(h.t)}/${R(h.c)}/${R(h.c2 ?? 0)}/${h.d}` : `${h.face}${sideOf(h)}${R(rev ? p.length - h.t : h.t)}/${R(h.c)}/${h.d}${h.slot ? `x${h.slot}` : ''}`).sort().join(';');
      // חריצים: נכנסים לחתימה רק כשיש; חלק הפוך קצה-לקצה זהה
      const ss = (rev: boolean) => slots.map((x) => `${x.view}${R(rev ? p.length - x.t0 : x.t0)}>${R(rev ? p.length - x.t1 : x.t1)}/${R(x.c)}/${R(x.w)}`).sort().join(';');
      // חיתוך אוכף: רדיוס, זווית וכיוון הסיבוב של הצינור שעליו יושבים
      const sad = [first ? m.saddle?.start : undefined, last ? m.saddle?.end : undefined].map((q) => {
        if (!q) return '';
        const f = localFrame(m);
        return `${R(q.r)}<${R((Math.acos(Math.min(1, Math.abs(dot(q.axis, f.ex)))) * 180) / Math.PI)}/${R((Math.atan2(dot(q.axis, f.v), dot(q.axis, f.u)) * 180) / Math.PI)}`;
      }).join('~');
      const cont = (m.contour ? `C${m.contour.map((q) => `${R(q.s)},${R(q.u)}`).join(';')}` : '') + (sad !== '~' ? `O${sad}` : '');
      // S3: קיטום קצה (cope) נכנס לחתימה רק כשיש — חלקים בלי קיטום שומרים על החתימה הקודמת
      const ck = (e?: { top?: { c: number; d: number }; bottom?: { c: number; d: number }; r?: number }) => (e ? `${e.top ? `t${R(e.top.c)}x${R(e.top.d)}` : ''}${e.bottom ? `b${R(e.bottom.c)}x${R(e.bottom.d)}` : ''}r${R(e.r ?? 0)}` : '');
      const cpS = first ? ck(m.cope?.start) : '', cpE = last ? ck(m.cope?.end) : '';
      const cpF = cpS || cpE ? [`K${cpS}~${cpE}`] : [], cpR = cpS || cpE ? [`K${cpE}~${cpS}`] : [];
      const fwd = [m.kind, p.profile, p.material, R(p.length), cutStart, cutEnd, hs(false), cont, ...(slots.length ? [`S${ss(false)}`] : []), ...cpF].join('|');
      const rev = holes.some((h) => h.face === 'section') || cont ? fwd : [m.kind, p.profile, p.material, R(p.length), cutEnd, cutStart, hs(true), cont, ...(slots.length ? [`S${ss(true)}`] : []), ...cpR].join('|');
      const sig = rev < fwd ? rev : fwd;
      const isRev = sig !== fwd;
      const hShape = holes.map((h) => `${h.face}${sideOf(h)}/${R(h.c)}/${h.d}${h.slot ? `x${h.slot}` : ''}${h.face === 'section' ? `/${R(h.t)}` : ''}`);
      return { sig, isRev, hShape, ss, cont };
    };
    const cur = build(r2, true), old = build(r1, false);
    legacySig.set(p.id, old.sig);
    const { isRev, hShape, ss, cont } = cur;
    const core=m.machining?.length?{signature:'CORE|'+coreMarkKey(m),weight:machiningMeasures(m).at(-1)!.after*getMaterial(p.material).density/1e9}:undefined;
    const sig=core?.signature??cur.sig;
    if(core)legacySig.set(p.id,sig);
    // לסבולת מספור: צורה ללא אורך ומיקומי חורים לאורך, ומיקומי החורים בכיוון הקנוני
    const tCanon = holes.filter((h) => h.face !== 'section').map((h) => (isRev ? p.length - h.t : h.t)).sort((a, b) => a - b);
    shapes.set(p.id, { key: core?core.signature:[m.kind, p.profile, p.material, isRev ? cutEnd : cutStart, isRev ? cutStart : cutEnd, [...hShape].sort().join(';'), cont, ...(slots.length ? [`S${ss(isRev)}`] : [])].join('|'), length: p.length, ts: tCanon });
    parts.push({
      ...p, mark: '', provisional: false, kind: m.kind, desc: plateDesc(m, m.partDesc ?? `${m.profile}`),
      weight: core?.weight??((m.contour ? (contourArea(m.contour) * pr.dims.t * getMaterial(p.material).density) / 1e9 : (massPerMeter(pr, getMaterial(p.material).density) * p.length) / 1000) - copeLoss(m, pr, first, last, getMaterial(p.material).density)),
      holes, slots, cutStart, cutEnd, assembly: '', signature: sig, legacySignature: core?undefined:old.sig,
    });
  }
  // סבולת מספור (settings.markTol): חלקים באותה צורה שאורכם ומיקומי חוריהם שונים עד הסבולת — חתימה אחת
  // (של החלק הנפוץ בקבוצה); ההפרש נבלע במרווח/בחור. ברירת מחדל 0 = כבוי.
  const unified: UnifiedMark[] = [];
  const tol = project.settings.markTol ?? 0;
  if (tol > 0) {
    const groups = new Map<string, MarkedPart[]>();
    for (const x of parts) { const k = shapes.get(x.id)!.key; groups.set(k, [...(groups.get(k) ?? []), x]); }
    for (const g of groups.values()) {
      const bySig = new Map<string, MarkedPart[]>();
      for (const x of g) bySig.set(x.signature, [...(bySig.get(x.signature) ?? []), x]);
      if (bySig.size < 2) continue;
      const reps = [...bySig.entries()].sort((a, b) => b[1].length - a[1].length || shapes.get(b[1][0].id)!.length - shapes.get(a[1][0].id)!.length);
      const done = new Set<string>();
      for (const [sg, xs] of reps) {
        if (done.has(sg)) continue;
        done.add(sg);
        const R = shapes.get(xs[0].id)!;
        const merged: number[] = [];
        let dev = 0;
        for (const [sg2, ys] of reps) {
          if (done.has(sg2)) continue;
          const Q = shapes.get(ys[0].id)!;
          if (Math.abs(Q.length - R.length) > tol || Q.ts.length !== R.ts.length || Q.ts.some((t, i) => Math.abs(t - R.ts[i]) > tol)) continue;
          done.add(sg2);
          // מיוצר כמו הנציג: אורך, חורים, חיתוכים ומשקל זהים בכל הפלטים (שרטוט, כתב כמויות, DSTV, חיתוך)
          for (const y of ys) { y.signature = sg; y.length = xs[0].length; y.holes = xs[0].holes; y.slots = xs[0].slots; y.cutStart = xs[0].cutStart; y.cutEnd = xs[0].cutEnd; y.weight = xs[0].weight; }
          merged.push(Math.round(Q.length));
          dev = Math.max(dev, Math.abs(Q.length - R.length), ...Q.ts.map((t, i) => Math.abs(t - R.ts[i]!)));
        }
        if (merged.length) unified.push({ signature: sg, length: Math.round(R.length), from: merged, profile: xs[0].profile, maxDelta: Math.round(dev * 100) / 100 });
      }
    }
  }
  // סימונים: קיימים מהרישום, חדשים לפי סדר דטרמיניסטי
  // מיגרציית רישום (F5-05/07): חתימה חדשה שאינה ברישום יורשת את הסימון של החתימה הישנה — רק אם כל החלקים שחלקו את החתימה הישנה נשארו באותה חתימה חדשה (אין פיצול)
  const newOfLegacy = new Map<string, Set<string>>();
  for (const x of parts) { const lg = legacySig.get(x.id)!; if (!newOfLegacy.has(lg)) newOfLegacy.set(lg, new Set()); newOfLegacy.get(lg)!.add(x.signature); }
  const registeredMark = new Map<string, string>();
  for (const x of parts) {
    if (registeredMark.has(x.signature)) continue;
    const lg = legacySig.get(x.id)!;
    const mk = reg.parts[x.signature] ?? (newOfLegacy.get(lg)!.size === 1 ? reg.parts[lg] : undefined);
    if (mk) registeredMark.set(x.signature, mk);
  }
  const newSigs = [...new Set(parts.filter((x) => !registeredMark.has(x.signature)).map((x) => x.signature))].sort();
  const assigned: Record<string, string> = {};
  for (const sg of newSigs) {
    const kind = sg.split('|')[0] as MemberKind;
    const pre = PREFIX[kind];
    counters[pre] = (counters[pre] ?? 0) + 1;
    assigned[sg] = `${pre}${counters[pre]}`;
  }
  for (const x of parts) {
    x.mark = registeredMark.get(x.signature) ?? assigned[x.signature];
    x.provisional = !registeredMark.has(x.signature) || !reg.parts[x.signature];
  }
  const byPart = new Map(parts.map((x) => [x.id, x]));

  // מכלולים: איחוד חלקים המרותכים במסגריה
  const parent = new Map<string, string>();
  const find = (a: string): string => { let r = a; while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!; parent.set(a, r); return r; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  for (const x of parts) parent.set(x.id, x.id);
  const partsOf = new Map<string, MarkedPart[]>();
  for (const x of parts) partsOf.set(x.memberId, [...(partsOf.get(x.memberId) ?? []), x]);
  const partAt = (memberId: string, pt: { x: number; y: number; z: number }) => {
    const m = d.byId.get(memberId);
    const ps = partsOf.get(memberId) ?? [];
    if (!m || !ps.length) return null;
    if (ps.length === 1) return ps[0].id;
    const t = dot(sub(pt, m.start), localFrame(m).ex);
    // בתוך תחום חלק; אחרת (פלטת המשך בעובי התפר) — החלק הקרוב ביותר
    const dist = (x: MarkedPart) => (t < x.t0 ? x.t0 - t : t > x.t1 ? t - x.t1 : 0);
    return [...ps].sort((a, b) => dist(a) - dist(b))[0].id;
  };
  const shopWelds: { a: string; b: string; sig: string }[] = [];
  for (const c of d.connections) for (const w of c.welds) {
    if (w.location !== 'shop') continue;
    const a = partAt(w.between[0], w.from), b = partAt(w.between[1], w.from);
    if (a && b) { union(a, b); shopWelds.push({ a, b, sig: `${w.type === 'butt' ? 'b' : ''}${w.a}/${Math.round(w.length)}` }); }
  }
  const groups = new Map<string, MarkedPart[]>();
  for (const x of parts) { const r = find(x.id); groups.set(r, [...(groups.get(r) ?? []), x]); }
  const assemblies: Assembly[] = [];
  const aNew: { a: Assembly; sig: string }[] = [];
  const legacyOfAsm = new Map<string, string>();
  for (const [, ps] of groups) {
    const main = [...ps].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))[0];
    // חתימה ישנה (סימוני חלקים בלבד) — למיגרציית רישום; חתימה חדשה (F5-06) כוללת מיקום יחסי, כיוון וריתוכים
    const legacy = [main.mark, ...ps.filter((x) => x !== main).map((x) => x.mark).sort()].join('+');
    const sig = assemblySignature(d, main, ps, shopWelds, find, parts);
    legacyOfAsm.set(sig, legacy);
    const a: Assembly = { legacySignature: legacy, id: `AS.${main.id}`, mark: '', provisional: true, main: main.id, parts: ps.map((x) => x.id), weight: ps.reduce((s, x) => s + x.weight, 0), signature: sig, kind: main.kind };
    for (const x of ps) x.assembly = a.id;
    assemblies.push(a);
  }
  // רישום: חתימה חדשה, ואם אין — הישנה, רק כשלא התפצלה (כל המכלולים שחלקו חתימה ישנה נשארו חתימה חדשה אחת)
  const newOfLegacyAsm = new Map<string, Set<string>>();
  for (const [ns, lg] of legacyOfAsm) { if (!newOfLegacyAsm.has(lg)) newOfLegacyAsm.set(lg, new Set()); newOfLegacyAsm.get(lg)!.add(ns); }
  for (const a of assemblies) {
    const lg = legacyOfAsm.get(a.signature)!;
    const mk = reg.assemblies[a.signature] ?? (newOfLegacyAsm.get(lg)!.size === 1 ? reg.assemblies[lg] : undefined);
    if (mk) { a.mark = mk; a.provisional = !reg.assemblies[a.signature]; } else aNew.push({ a, sig: a.signature });
  }
  const aSigs = [...new Set(aNew.map((x) => x.sig))].sort();
  const aAssigned: Record<string, string> = {};
  for (const sg of aSigs) {
    const kind = aNew.find((x) => x.sig === sg)!.a.kind;
    const pre = APREFIX[kind];
    counters[pre] = (counters[pre] ?? 0) + 1;
    aAssigned[sg] = `${pre}${counters[pre]}`;
  }
  for (const { a, sig } of aNew) a.mark = aAssigned[sig];
  assemblies.sort((a, b) => a.mark.localeCompare(b.mark, 'en', { numeric: true }));
  const changed = parts.filter((x) => reg.lastByPart[x.id] && reg.lastByPart[x.id] !== x.mark).map((x) => ({ id: x.id, from: reg.lastByPart[x.id], to: x.mark }));
  for (const u of unified) u.mark = parts.find((x) => x.signature === u.signature)?.mark;
  for (const x of parts) stamp(x, project, d);
  return stamp({ parts, assemblies, byPart, changed, unified }, project, d);
}

/** כתיבת הסימונים הזמניים לרישום (פקודת "מספור"), כולל היסטוריית שינויים. */
export function commitNumbering(project: Project, fab: Fabrication): Project['marks'] {
  const reg = structuredClone(project.marks);
  const now = new Date().toISOString();
  for (const x of fab.parts) {
    reg.parts[x.signature] = x.mark;
    const pre = x.mark.replace(/\d+$/, '');
    reg.counters[pre] = Math.max(reg.counters[pre] ?? 0, Number(x.mark.slice(pre.length)));
    if (reg.lastByPart[x.id] && reg.lastByPart[x.id] !== x.mark) reg.history.push({ date: now, id: x.id, from: reg.lastByPart[x.id], to: x.mark });
    reg.lastByPart[x.id] = x.mark;
  }
  for (const a of fab.assemblies) {
    reg.assemblies[a.signature] = a.mark;
    const pre = a.mark.replace(/\d+$/, '');
    reg.counters[pre] = Math.max(reg.counters[pre] ?? 0, Number(a.mark.slice(pre.length)));
  }
  reg.numberedAt = now;
  return reg;
}

void memberSolid;

/**
 * 1.69: תיאור פלטה עם המידות הגיאומטריות בפועל (מעטפת המוצק: עובי × רוחב × אורך) — מקור אחד לכותרת התא,
 * לכיתוב, לכתב הכמויות ולטבלאות. קודם התיאור נשא את המידות שבמחולל (למשל משולש 159×434 מול 158×436 בפועל).
 */
export function plateDesc(m: Member, desc: string): string {
  if (m.kind !== 'plate' || !/PL\d/.test(desc)) return desc;
  const f = localFrame(m), s = memberSolid(m, []), pts = [...s.startRing, ...s.endRing];
  const ext = [f.ex, f.u, f.v].map((a) => { const w = pts.map((q) => dot(q, a)); return Math.max(...w) - Math.min(...w); }).sort((a, b) => a - b);
  const [T, W, L] = ext.map((x) => Math.round(x));
  return desc.replace(/PL\d+(?:\.\d+)?[×x]\d+(?:\.\d+)?[×x]\d+(?:\.\d+)?/, `PL${T}×${W}×${L}`);
}
