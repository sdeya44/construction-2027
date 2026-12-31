import {reviewCorePart} from './core-review';
import {removedSection} from '../geometry/kernel';
import { strToU8 } from 'fflate';
import { add, dot, scale, sub } from '../core/vec';
import { flatWidth } from '../envelope';
import { localFrame } from '../geometry/frame';
import { saddleT } from '../geometry/solid';
import { axialExtent } from '../geometry/parts';
import { dxfOf } from '../drawing/dxf';
import type { Ent, Layer } from '../drawing/sheet';
import type { DerivedModel, GutterSettings, Member } from '../model/types';
import { sec as secOf } from '../profiles/sec';
import { assertProduction, type Release } from '../release';
import type { MarkedPart } from './marks';
import type { NestPart } from './nesting';

/**
 * קובצי חיתוך DXF ביחס 1:1 במ"מ.
 * CUT = קו חיתוך, HOLE = קדח, MARK = סימון, THIN = קו כיפוף או קו עזר שאינו לחיתוך.
 */
type P = { x: number; y: number };
const poly = (pts: P[], layer: Layer, closed = true): Ent => ({ k: 'poly', pts, closed, layer });
const text = (s: string, p: P, h: number): Ent => ({ k: 'text', p, s: s.replace(/[^\x20-\x7E]/g, ''), h, align: 'left', layer: 'MARK' });
function dxf(r: Release, ents: Ent[]): string {
  assertProduction(r);
  const pts = ents.flatMap((e) => (e.k === 'poly' ? e.pts : e.k === 'line' ? [e.a, e.b] : e.k === 'circle' ? [{ x: e.c.x + e.r, y: e.c.y + e.r }] : [e.p]));
  return dxfOf(r, { w: Math.max(...pts.map((q) => q.x)), h: Math.max(...pts.map((q) => q.y)), scale: 1, ents });
}
/** פלטה בודדת: מתאר וקדחים בלבד, מוכן לחיתוך לייזר */
export const plateDxf = (r: Release, n: NestPart): string => { assertProduction(r, n); return dxf(r, [poly(n.poly, 'CUT'), ...(n.openings??[]).map(ring=>poly(ring,'HOLE')), ...n.holes.map((h): Ent => ({ k: 'circle', c: { x: h.x, y: h.y }, r: h.d / 2, layer: 'HOLE' }))]); };
export const plateFile = (n: NestPart) => `${n.mark}_${n.material}_t${n.t}_x${n.qty}.dxf`;

// ───────── פרופילים ─────────
export interface FaceView { sectionOnly?:boolean; rings?:P[][]; name: string; key: string; h: number; outline: P[]; holes: { x: number; y: number; d: number; slot?: number }[]; lines: [P, P][]; slots: P[][] }
/**
 * מבטי ייצור של פרופיל: כל פאה פרוסה לאורך האלמנט עם קווי הקצה, הקיטומים, הקדחים והחריצים.
 * x מתחילת החלק, y מתחתית הפאה.
 */
export function faceViews(part: MarkedPart, d: DerivedModel): FaceView[] {
  const m = d.byId.get(part.memberId)!, s = secOf(m.profile), t0 = part.t0;
  if(m.machining?.length){
    const walls=reviewCorePart(m).sections.filter(q=>q.kind==='wall-section');
    const positive=(loop:[number,number][])=>loop.reduce((sum,[x,y],i)=>{const p=loop[(i+1)%loop.length]!;return sum+x*p[1]-y*p[0]},0)>0;
    return walls.map(w=>{
      const points=(loop:[number,number][])=>loop.map(([x,y])=>({x:x-t0,y}));
      const rings=w.loops.map(points),ys=rings.flat().map(p=>p.y);
      const slots=removedSection(m,w.axes,w.plane).filter(positive).map(points);
      return {sectionOnly:true,key:w.id,name:w.label,h:Math.max(...ys)-Math.min(...ys),outline:points(w.loops.find(positive)??[]),rings,holes:[],lines:[],slots};
    });
  }
  const f = localFrame(m), at = (u: number, v: number, end: 's' | 'e'): number => {
    const o = add(m.start, add(scale(f.u, u), scale(f.v, v))), sd = end === 's' ? m.saddle?.start : m.saddle?.end, pl = end === 's' ? m.startCut : m.endCut;
    if (sd) { const t = saddleT(o, f.ex, sd, end === 's' ? 1 : -1); if (t !== null) return t - t0; }
    if (!pl) return (end === 's' ? 0 : f.length) - t0;
    const k = dot(f.ex, pl.normal);
    return dot(sub(pl.point, o), pl.normal) / (k || 1) - t0;
  };
  const out: FaceView[] = [], round = (x: number) => Math.round(x * 10) / 10;
  if (s.round) return [];
  const face = (key: string, name: string, h: number, pos: (y: number) => [number, number], pick: (x: MarkedPart['holes'][number]) => number | null, lines: number[] = [], cope = false) => {
    const L: P[] = [{ x: at(...pos(0), 's'), y: 0 }, { x: at(...pos(0), 'e'), y: 0 }, { x: at(...pos(h), 'e'), y: h }, { x: at(...pos(h), 's'), y: h }];
    let o = L;
    if (cope && m.cope) o = copeOutline(m, L, h);
    const slots = part.slots.filter((x) => (key === 'top' || key === 'bottom' ? x.view === 'u' : x.view === 'v')).map((x) => { const c = x.c - x.ref; return [{ x: x.t0, y: c - x.w / 2 }, { x: x.t1, y: c - x.w / 2 }, { x: x.t1, y: c + x.w / 2 }, { x: x.t0, y: c + x.w / 2 }]; });
    out.push({ key, name, h, outline: o.map((q) => ({ x: round(q.x), y: round(q.y) })), holes: part.holes.flatMap((x) => { const y = pick(x); return y === null ? [] : [{ x: round(x.t), y: round(y), d: x.d, ...(x.slot ? { slot: x.slot } : {}) }]; }), lines: lines.map((y): [P, P] => [{ x: L[0]!.x, y }, { x: L[1]!.x, y }]), slots });
  };
  const hh = s.h / 2, hb = s.b / 2, inFl = (x: MarkedPart['holes'][number], top: boolean) => (x.face === 'flange' && !x.boltId.startsWith('VENT') && (top ? (x.c2 ?? 0) > 0 : (x.c2 ?? 0) <= 0) ? x.c + hb : null);
  if (s.p.family === 'PL') return [];
  if (s.angle) {
    // הרגל האנכית נושאת את הקדחים דרך u, הרגל האופקית את הקדחים דרך v
    face('web', 'רגל א', s.h, (y) => [-hb, y - hh], (x) => (x.face === 'web' ? x.c + hh : null), [s.tw]);
    face('bottom', 'רגל ב', s.b, (y) => [y - hb, -hh], (x) => (x.face === 'flange' ? x.c + hb : null), [s.tw]);
    return out;
  }
  if (s.hollow) {
    // בצינור: קדח עובר מסומן בשתי הדפנות; קדח מראש הצינור בדופן הרלוונטית בלבד
    face('web', 'דופן צד', s.h, (y) => [hb, y - hh], (x) => (x.face === 'web' ? x.c + hh : null));
    face('top', 'דופן עליונה', s.b, (y) => [y - hb, hh], (x) => (x.face === 'flange' && (x.c2 ?? 0) >= 0 ? x.c + hb : null));
    face('bottom', 'דופן תחתונה', s.b, (y) => [y - hb, -hh], (x) => (x.face === 'flange' && (x.c2 ?? 0) < 0 ? x.c + hb : null));
    return out;
  }
  const uw = s.isI ? 0 : -hb;
  face('web', 'גוף', s.h, (y) => [uw, y - hh], (x) => (x.face === 'web' ? x.c + hh : null), [s.tf, s.h - s.tf], true);
  face('top', 'אגף עליון', s.b, (y) => [y - hb, hh], (x) => inFl(x, true));
  face('bottom', 'אגף תחתון', s.b, (y) => [y - hb, -hh], (x) => inFl(x, false));
  // אגף שקוטם: קצה האגף נסוג
  for (const [e, c] of [['s', m.cope?.start], ['e', m.cope?.end]] as const) for (const [k, n] of [['top', c?.top], ['bottom', c?.bottom]] as const) if (n) {
    const v = out.find((x) => x.key === k)!;
    v.outline = v.outline.map((q, i) => (e === 's' ? (i === 0 || i === 3 ? { ...q, x: round(q.x + n.c) } : q) : i === 1 || i === 2 ? { ...q, x: round(q.x - n.c) } : q));
  }
  return out;
}
function copeOutline(m: Member, q: P[], h: number): P[] {
  const [a, b, c, d] = q as [P, P, P, P], out: P[] = [], S = m.cope!.start, E = m.cope!.end;
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => Array.from({ length: 9 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / 8; return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }; });
  const PI = Math.PI;
  if (S?.bottom) { const n = S.bottom, r = Math.min(S.r ?? 0, n.c, n.d); out.push({ x: a.x, y: n.d }, ...arc(a.x + n.c - r, n.d - r, r, PI / 2, 0), { x: a.x + n.c, y: 0 }); } else out.push(a);
  if (E?.bottom) { const n = E.bottom, r = Math.min(E.r ?? 0, n.c, n.d); out.push({ x: b.x - n.c, y: 0 }, ...arc(b.x - n.c + r, n.d - r, r, PI, PI / 2), { x: b.x, y: n.d }); } else out.push(b);
  if (E?.top) { const n = E.top, r = Math.min(E.r ?? 0, n.c, n.d); out.push({ x: c.x, y: h - n.d }, ...arc(c.x - n.c + r, h - n.d + r, r, -PI / 2, -PI), { x: c.x - n.c, y: h }); } else out.push(c);
  if (S?.top) { const n = S.top, r = Math.min(S.r ?? 0, n.c, n.d); out.push({ x: d.x + n.c, y: h }, ...arc(d.x + n.c - r, h - n.d + r, r, 0, -PI / 2), { x: d.x, y: h - n.d }); } else out.push(d);
  return out;
}

/** שבלונת עטיפה לצינור עגול: עקומת הקצה פרוסה על היקף הצינור (x = היקף, y = לאורך) */
export function wrapCurve(m: Member, end: 's' | 'e', n = 72): P[] | null {
  const s = secOf(m.profile), sd = end === 's' ? m.saddle?.start : m.saddle?.end, pl = end === 's' ? m.startCut : m.endCut;
  if (!s.round || (!sd && !pl)) return null;
  const f = localFrame(m), R = s.h / 2, pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n, o = add(m.start, add(scale(f.u, R * Math.cos(a)), scale(f.v, R * Math.sin(a))));
    let t: number | null = sd ? saddleT(o, f.ex, sd, end === 's' ? 1 : -1) : null;
    if (t === null) { if (!pl) return null; const k = dot(f.ex, pl.normal); t = Math.abs(k) < 1e-6 ? 0 : dot(sub(pl.point, o), pl.normal) / k; }
    pts.push({ x: R * a, y: t });
  }
  return pts;
}
export function profileDxf(rel: Release, part: MarkedPart): string | null {
  assertProduction(rel, part);
  const d = rel.m, m = d.byId.get(part.memberId)!, s = secOf(m.profile), ents: Ent[] = [];
  if(m.machining?.length) throw Error('חתכי דופן לביקורת בלבד');
  const head = `${part.mark}  ${part.profile}  L=${part.length.toFixed(1)}`;
  if (s.round) {
    const ex = axialExtent(m), C = Math.PI * s.h;
    let y = 0;
    ents.push(text(head, { x: 0, y: -40 }, 14));
    for (const e of ['s', 'e'] as const) {
      const w = wrapCurve(m, e);
      if (!w) continue;
      const base = e === 's' ? ex.tMin : ex.tMax, H = 120, r = w.map((q) => ({ x: q.x, y: e === 's' ? q.y - base : base - q.y }));
      const top = Math.max(...r.map((q) => q.y)) + H;
      ents.push(poly([...r.map((q) => ({ x: q.x, y: y + q.y })), { x: C, y: y + top }, { x: 0, y: y + top }], 'CUT'));
      for (let i = 1; i < 4; i++) ents.push({ k: 'line', a: { x: (C * i) / 4, y: y + (r[Math.round((72 * i) / 4)]?.y ?? 0) }, b: { x: (C * i) / 4, y: y + top }, layer: 'THIN' });
      ents.push(text(`WRAP END ${e === 's' ? 'A' : 'B'}  0/90/180/270`, { x: 5, y: y + top - 25 }, 10));
      y += top + 80;
    }
    if (!ents.some((e) => e.k === 'poly')) { ents.push(poly([{ x: 0, y: 0 }, { x: part.length, y: 0 }, { x: part.length, y: s.h }, { x: 0, y: s.h }], 'CUT')); }
    return dxf(rel, ents);
  }
  const vs = faceViews(part, d);
  if (!vs.length) return null;
  let y = 0;
  const label: Record<string, string> = { web: s.angle ? 'LEG A' : s.hollow ? 'SIDE' : 'WEB', top: 'TOP', bottom: s.angle ? 'LEG B' : 'BOTTOM' };
  ents.push(text(head, { x: 0, y: -45 }, 14));
  for (const v of vs) {
    const sh = (q: P) => ({ x: q.x, y: q.y + y });
    ents.push(poly(v.outline.map(sh), 'CUT'));
    v.slots.forEach((q) => ents.push(poly(q.map(sh), 'CUT')));
    for (const h of v.holes) { if (h.slot) { const k = (h.slot - h.d) / 2; ents.push(poly([...half(h.x + k, h.y, h.d / 2, -1), ...half(h.x - k, h.y, h.d / 2, 1)].map(sh), 'HOLE')); } else ents.push({ k: 'circle', c: sh({ x: h.x, y: h.y }), r: h.d / 2, layer: 'HOLE' }); }
    v.lines.forEach(([a, b]) => ents.push({ k: 'line', a: sh(a), b: sh(b), layer: 'THIN' }));
    ents.push(text(label[v.key] ?? v.key, { x: 5, y: y + v.h + 12 }, 12));
    y += v.h + 60;
  }
  return dxf(rel, ents);
}
const half = (x: number, y: number, r: number, s: number): P[] => Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 8 + (s > 0 ? Math.PI : 0); return { x: x + r * Math.cos(a), y: y + r * Math.sin(a) }; });

export function profileFiles(r: Release): Record<string, string> {
  assertProduction(r);
  const by = new Map<string, MarkedPart[]>(), out: Record<string, string> = {};
  for (const p of r.fab.parts) { const f = secOf(p.profile).p.family; if (f === 'PL') continue; const l = by.get(p.mark); if (l) l.push(p); else by.set(p.mark, [p]); }
  for (const [mark, l] of by) { const s = profileDxf(r, l[0]!); if (s) out[`${mark}_${l[0]!.profile}_x${l.length}.dxf`] = s; }
  return out;
}

// ───────── מזחלות ─────────
/** פריסת יחידת מזחלת: מתאר, פתחי מרזב וקווי כיפוף */
export function gutterDxf(r: Release, len: number, outlets: number[], g: GutterSettings): string {
  const dims = [g.back, g.width, g.front, g.lip], W = flatWidth(dims, g.t), n = dims.length - 1, bd = (dims.reduce((a, x) => a + x, 0) - W) / n;
  // מרכז כל כיפוף בפריסה
  const bends = dims.slice(0, -1).map((_, i) => dims.slice(0, i + 1).reduce((a, x) => a + x, 0) - bd * (i + 0.5));
  const ents: Ent[] = [poly([{ x: 0, y: 0 }, { x: len, y: 0 }, { x: len, y: W }, { x: 0, y: W }], 'CUT')];
  outlets.forEach((x) => ents.push({ k: 'circle', c: { x, y: (bends[0]! + bends[1]!) / 2 }, r: g.downD / 2, layer: 'HOLE' }));
  bends.forEach((y) => ents.push({ k: 'line', a: { x: 0, y }, b: { x: len, y }, layer: 'THIN' }));
  return dxf(r, ents);
}
/** פקק קצה: צורת החתך עם שוליים לכיפוף */
export function endCapDxf(r: Release, g: GutterSettings, flange = 15): string {
  const w = g.width - 2 * g.t, b = g.back - g.t, f = g.front - g.t;
  const line = (a: P, b: P): Ent => ({ k: 'line', a, b, layer: 'THIN' });
  return dxf(r, [poly([
    { x: 0, y: 0 }, { x: 3, y: -flange }, { x: w - 3, y: -flange }, { x: w, y: 0 }, { x: w + flange, y: 3 }, { x: w + flange, y: f - 3 }, { x: w, y: f }, { x: 0, y: b }, { x: -flange, y: b - 3 }, { x: -flange, y: 3 },
  ], 'CUT'), line({ x: 0, y: 0 }, { x: w, y: 0 }), line({ x: w, y: 0 }, { x: w, y: f }), line({ x: 0, y: 0 }, { x: 0, y: b })]);
}
export function gutterFiles(rel: Release): Record<string, string> {
  assertProduction(rel);
  const e = rel.env, g = rel.p.settings.gutter, out: Record<string, string> = {}, by = new Map<string, { len: number; outlets: number[]; qty: number }>();
  for (const r of e.gutters) for (const p of r.pieces) { const k = `${p.len}|${p.outlets.join()}`, h = by.get(k); if (h) h.qty++; else by.set(k, { len: p.len, outlets: p.outlets, qty: 1 }); }
  let i = 1;
  for (const p of by.values()) out[`GU${i++}_L${p.len}_t${g.t}_x${p.qty}.dxf`] = gutterDxf(rel, p.len, p.outlets, g);
  if (e.gutters.length) out[`GU-CAP_t${g.t}_x${e.gutters.length * 2}.dxf`] = endCapDxf(rel, g);
  return out;
}
export const toBytes = (r: Record<string, string>): Record<string, Uint8Array> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, strToU8(v)]));
