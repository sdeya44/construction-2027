import { cutKey, localOwner, weldOwner } from './feature-keys';
import type { RecipeFeatures } from './recipe';
import type {RigidFrame,PoseEvidence} from './pose-solver';
import { add, cross, dot, norm, scale, sub, type Plane, type Vec3 } from '../core/vec';
import type { StudioDetail, BoltEdit, BoltInfo, Connection, CopeEnd, Member, PlateEdit, Saddle, SlotCut, WeldInfo } from '../model/types';
import type { Surf } from './comps';
import type { EndKey, Site } from './site';
import { localFrame } from '../geometry/frame';
import { mateId } from './twin';

/** מידות בורג, אום ודיסקית: ISO 4014, ISO 4032, ISO 7089 */
export const HW: Record<number, { s: number; k: number; m: number; w: number; P: number; D: number }> = {
  12: { s: 18, k: 7.5, m: 10.8, w: 2.5, P: 1.75, D: 24 },
  16: { s: 24, k: 10, m: 14.8, w: 3, P: 2, D: 30 },
  20: { s: 30, k: 12.5, m: 18, w: 3, P: 2.5, D: 37 },
  24: { s: 36, k: 15, m: 21.5, w: 4, P: 3, D: 44 },
  27: { s: 41, k: 17, m: 23.8, w: 4, P: 3, D: 50 },
  30: { s: 46, k: 18.7, m: 25.6, w: 4, P: 3.5, D: 56 },
};
export const BOLT_SIZES = Object.keys(HW).map(Number);
export const holeD = (d: number) => d + (d <= 14 ? 1 : d <= 24 ? 2 : 3);
/** מרחק מינימלי מציר בורג לדופן סמוכה, לראש מפתח */
export const wrench = (d: number) => Math.ceil((1.45 * HW[d]!.s + 6) / 2 + 3);
const LENGTHS = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300];
export function boltLength(d: number, grip: number): number {
  const h = HW[d]!, need = grip + 2 * h.w + h.m + 2 * h.P;
  return LENGTHS.find((l) => l >= need) ?? Math.ceil(need / 10) * 10;
}

export type Pt = [number, number];
export interface Cut { memberId: string; end: EndKey; plane: Plane; saddle?: Saddle }
export const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const up5 = (x: number) => Math.ceil(x / 5 - 1e-9) * 5;
export const down5 = (x: number) => Math.floor(x / 5 + 1e-9) * 5;
/** n נקודות בפיזור שווה סביב האפס */
export const spread = (n: number, pitch: number): number[] => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);

/** מעטפת קמורה (להתאמת מתאר פלטת קשר) */
export function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l: Pt[]) => { const h: Pt[] = []; for (const q of l) { while (h.length > 1 && c(h[h.length - 2]!, h[h.length - 1]!, q) <= 1e-6) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}

export interface PlateSpec {
  key: string;
  desc: string;
  /** ראשית המערכת המקומית של הפלטה, במרכז העובי */
  o: Vec3; x: Vec3; y: Vec3;
  t: number;
  contour: Pt[];
  /** אלמנט שהפלטה מרותכת אליו במפעל */
  weldTo?: string;
}
export interface PlateRef { id: string; key: string; t: number; o: Vec3; x: Vec3; y: Vec3; n: Vec3; contour: Pt[]; holes: { x: number; y: number; d: number; /** מפתח הבורג; חסר בקדח עצמאי */ bolt?: string }[]; desc: string }
/** בורג לפי מפתח: המיקום המקורי וצירי ההזזה */
export interface BoltRef { key: string; p: Vec3; x: Vec3; y: Vec3; d: number; hole: number; plies: string[]; off: boolean }

/**
 * בונה את חלקי המחבר בעולם. המחבר מתאר פלטות, ברגים, ריתוכים וחיתוכים,
 * וכאן הם הופכים לאלמנטים רגילים שכל שאר התוכנה כבר יודעת לשרטט, לספור ולחתוך.
 */
export class JointBuilder {
  topologyAudit?: import('./topology-audit').TopologyAudit;
  readonly featureRaw:Record<string,number>={};
  readonly frames:Record<string,{frame:RigidFrame;name:string;part:string}>={};
  readonly assemblyOffsets:Record<string,number>={};
  readonly assemblyAngles:Record<string,number>={};
  assemblyEvidence?: import('./assembly-closure').AssemblyEvidence;
  readonly poseEvidence:Record<string,PoseEvidence>={};
  readonly fitEvidence:Record<string,{ok:boolean;offset:number;station:number;cut:string;detail:string}>={};
  readonly parts: Member[] = [];
  readonly plates: PlateRef[] = [];
  readonly bolts: BoltInfo[] = [];
  readonly welds: WeldInfo[] = [];
  readonly holes: NonNullable<Connection['holes']> = [];
  readonly slots: SlotCut[] = [];
  dimensionEvidence?:import('./core-dimensions').DimensionEvidence;
  readonly machining:import('../model/types').ResolvedCoreCut[]=[];
  readonly machiningEvidence:import('./core-machining').MachiningEvidence[]=[];
  readonly cuts: Cut[] = [];
  readonly reaches: { memberId: string; end: EndKey; point: Vec3 }[] = [];
  readonly copes: { memberId: string; end: EndKey; cope: CopeEnd }[] = [];
  readonly notes: string[] = [];
  readonly boltRefs: BoltRef[] = [];
  /** רגלי זוויתנים שהמשתמש הוסיף, כמשטחים לרכיבים הבאים */
  readonly legs: Surf[] = [];
  /** הפרט שהגיע מהמחולל */ studio?: StudioDetail | 'missing';
  /** שגיאות ברכיבים שהמשתמש הוסיף, לפי מזהה הרכיב */
  readonly compErrors: Record<string, string> = {};
  constructor(readonly site: Site, readonly material: string, readonly grade: string, private edits: Record<string, PlateEdit> = {}, private boltEdits: Record<string, BoltEdit> = {}, private features?:RecipeFeatures) {}

  private pid(key: string) { return `${this.site.id}#${key}`; }

  plate(sp: PlateSpec): PlateRef {
    const e = this.edits[sp.key] ?? {}, f=this.features?.plate(sp);
    if(f?.width!==undefined&&e.addW||f?.height!==undefined&&e.addH||(f?.width!==undefined||f?.height!==undefined)&&(e.chamfer||e.corners))throw Error('התנגשות בין עריכה ידנית למשוואת פלטה '+sp.key);
    const contour = edited(sp.contour, { ...e, ...(f?.width!==undefined?{addW:f.width}:{}), ...(f?.height!==undefined?{addH:f.height}:{}) });
    const xs = contour.map((q) => q[0]), ys = contour.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), yc = (y0 + y1) / 2;
    const n = norm(cross(sp.x, sp.y)), base = add(sp.o, scale(sp.y, yc));
    const id = this.pid(sp.key), W = r1(y1 - y0), L = r1(x1 - x0);
    // PL{רוחב}x{עובי}; ציר האלמנט לאורך x, הרוחב לאורך y, העובי לאורך n
    this.parts.push({
      id, kind: 'plate', label: sp.desc, start: add(base, scale(sp.x, x0)), end: add(base, scale(sp.x, x1)),
      profile: `PL${W}x${sp.t}`, material: this.material, rollDeg: 0, mirror: false, anchor: 'center', refUp: n,
      contour: contour.map(([x, y]) => ({ s: x - x0, u: y - yc })),
      source: 'generated', manualPlacement: false, connId: this.site.id, partKey: sp.key, partDesc: `${sp.desc} PL${sp.t}×${r0(W)}×${r0(L)}`,
    });
    const ref: PlateRef = { id, key: sp.key, t: sp.t, o: sp.o, x: sp.x, y: sp.y, n, contour, holes: [], desc: sp.desc };
    this.plates.push(ref);
    (e.holes ?? []).forEach((h, i) => {
      this.holes.push({ id: `${id}.X${i + 1}`, memberId: id, p: this.at(ref, h.x, h.y), axis: n, d: h.d });
      ref.holes.push({ x: h.x, y: h.y, d: h.d });
    });
    return ref;
  }
  at(p: Pick<PlateRef, 'o' | 'x' | 'y'>, x: number, y: number): Vec3 { return add(p.o, add(scale(p.x, x), scale(p.y, y))); }

  /** חלק מפרופיל (זוויתן חיבור) */
  cleat(key: string, desc: string, profile: string, start: Vec3, end: Vec3, up: Vec3, mirror: boolean): Member {
    const m: Member = { id: this.pid(key), kind: 'cleat', label: desc, start, end, profile, material: this.material, rollDeg: 0, mirror, anchor: 'center', refUp: up, source: 'generated', manualPlacement: false, connId: this.site.id, partKey: key, partDesc: `${desc} ${profile}` };
    this.parts.push(m);
    return m;
  }

  /** בורג דרך שכבות. head = פני השכבה הראשונה, axis אל האום. */
  bolt(key: string, head: Vec3, axis: Vec3, d: number, grip: number, plies: string[], location: 'site' | 'shop' = 'site', hole = holeD(d), grade = this.grade): void {
    const input = this.boltEdits[key], dx=this.features?.value('bolt',key,'dx',0,plies.map(id=>localOwner(this,id)).join('|')),dy=this.features?.value('bolt',key,'dy',0,plies.map(id=>localOwner(this,id)).join('|'));
    if(dx!==undefined&&input?.dx||dy!==undefined&&input?.dy)throw Error('התנגשות בין עריכה ידנית למשוואת בורג '+key);
    const ed = input||dx!==undefined||dy!==undefined ? {...input,...(dx!==undefined?{dx}:{}),...(dy!==undefined?{dy}:{})}:undefined, pl0 = this.plates.find((q) => plies.includes(q.id)), bx = pl0 ? pl0.x : norm(cross(Math.abs(axis.z) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }, axis)), by = pl0 ? pl0.y : cross(axis, bx);
    this.boltRefs.push({ key, p: head, x: bx, y: by, d, hole, plies, off: !!ed?.off });
    if (ed?.off) return;
    if (ed) head = add(head, add(scale(bx, ed.dx ?? 0), scale(by, ed.dy ?? 0)));
    const id = this.pid(key), h = HW[d]!, length = boltLength(d, grip);
    const up = Math.abs(axis.z) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
    const seg = (k: string, prof: string, a: number, b: number, desc: string) => this.parts.push({
      id: `${id}.${k}`, kind: 'bolt', label: desc, start: add(head, scale(axis, a)), end: add(head, scale(axis, b)), profile: prof, material: 'S235',
      rollDeg: 0, mirror: false, anchor: 'center', refUp: up, source: 'generated', manualPlacement: false, connId: this.site.id, partDesc: desc,
    });
    const desc = `בורג M${d}×${length} ${grade}`;
    seg('H', `HX${h.s}`, -h.k, 0, desc);
    seg('S', `RD${d}`, 0, length, desc);
    seg('N', `HX${h.s}`, grip + h.w, grip + h.w + h.m, desc);
    this.bolts.push({ id, connId: this.site.id, p: head, axis, d, hole, grade, standard: 'ISO 4017', grip, length, location, holesIn: plies });
    for (const pl of this.plates) if (plies.includes(pl.id)) { const r = sub(head, pl.o); pl.holes.push({ x: dot(r, pl.x), y: dot(r, pl.y), d: hole, bolt: key }); }
  }

  anchor(key: string, top: Vec3, down: Vec3, d: number, proj: number, embed: number, hole: number, plate: PlateRef, grade: string, /** פלטת ראש עגולה בקצה התחתון. embed: עד פניה העליונים */ head?: { dh: number; t: number }, /** פלטות נוספות שהעוגן עובר בהן, מתחת לראשונה */ more: PlateRef[] = []): void {
    const grip = plate.t + more.reduce((s, q) => s + q.t, 0);
    const id = this.pid(key), h = HW[d]!, a = add(top, scale(down, -proj)), length = proj + grip + embed + (head ? head.t + h.m + 5 : 0), desc = `עוגן M${d}×${Math.round(length)} ${grade}${head ? `, ראש ⌀${head.dh}×${head.t}` : ''}`;
    const seg = (k: string, prof: string, s: Vec3, e: Vec3, kind: Member['kind']) => this.parts.push({
      id: `${id}.${k}`, kind, label: desc, start: s, end: e, profile: prof, material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: { x: 1, y: 0, z: 0 },
      source: 'generated', manualPlacement: false, connId: this.site.id, partDesc: desc,
    });
    seg('S', `RD${d}`, a, add(a, scale(down, length)), 'anchor');
    seg('N', `HX${h.s}`, add(top, scale(down, -h.w - h.m)), add(top, scale(down, -h.w)), 'bolt');
    if (head) { const u = add(top, scale(down, grip + embed)), w = add(u, scale(down, head.t)); seg('H', `RD${head.dh}`, u, w, 'anchor'); seg('M', `HX${h.s}`, w, add(w, scale(down, h.m)), 'anchor'); }
    this.bolts.push({ id, connId: this.site.id, p: top, axis: down, d, hole, grade, standard: 'עוגן', grip, length: Math.round(length), location: 'site', holesIn: [plate, ...more].map((q) => q.id), ...(head ? { head } : {}) });
    for (const q of [plate, ...more]) { const r = sub(top, q.o); q.holes.push({ x: dot(r, q.x), y: dot(r, q.y), d: hole }); }
  }

  weld(a: string, b: string, throat: number, from: Vec3, to: Vec3, length?: number, location: 'shop' | 'site' = 'shop'): void {
    // פלטה על הצד השני של מיתר כפול מרותכת לפרופיל השני
    const M = this.site.main; if (M?.twin && this.site.sec.id !== a && a === M.id && dot(sub(from, M.start), localFrame(M).u) < 0) a = mateId(M.id);
    const key='W'+(this.welds.length+1), driven=this.features?.value('weld',key,'throat',throat,weldOwner(this,{between:[a,b]}));
    if(driven!==undefined){if(driven<3||driven>20)throw Error('גרון ריתוך מחוץ לתחום 3–20');throat=driven;}
    const L = length ?? Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    this.welds.push({ id: this.pid(`W${this.welds.length + 1}`), connId: this.site.id, type: 'fillet', a: throat, length: r1(L), location, between: [a, b], from, to });
  }

  /** חיתוך קצה אלמנט במישור; saddle לצינור עגול על צינור עגול */
  cut(m: Member, end: EndKey, point: Vec3, normal: Vec3, saddle?: Saddle): void { const offset=this.features?.value('cut',cutKey(this,{memberId:m.id,end}),'offset',0);
    if(offset!==undefined){if(saddle)throw Error('אין תמיכה בהזזת חיתוך אוכף');if(Math.abs(offset)>1500)throw Error('הזזת חיתוך מחוץ לתחום');point=add(point,scale(norm(normal),offset));}
    this.cuts.push({ memberId: m.id, end, plane: { point, normal }, ...(saddle ? { saddle } : {}) }); }
  /** האלמנט חייב להגיע לפחות עד הנקודה (עמוד מתארך עד ראש פלטת הקצה); כשכמה מחברים מבקשים, הרחוק קובע */
  reach(m: Member, end: EndKey, point: Vec3): void { this.reaches.push({ memberId: m.id, end, point }); }
  cope(m: Member, end: EndKey, cope: CopeEnd): void { this.copes.push({ memberId: m.id, end, cope }); }
}

const r1 = (n: number) => Math.round(n * 10) / 10, r0 = Math.round;

function edited(c: Pt[], e: PlateEdit): Pt[] {
  let out = c;
  if (e.addW || e.addH) {
    const xs = c.map((q) => q[0]), ys = c.map((q) => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = Math.max(...xs) - mx, h = Math.max(...ys) - my;
    // הגדלה מהמרכז; קו המתאר שומר על צורתו
    out = c.map(([x, y]) => [x + ((e.addW ?? 0) / 2) * ((x - mx) / (w || 1)), y + ((e.addH ?? 0) / 2) * ((y - my) / (h || 1))]);
  }
  if (e.corners) out = out.map((q, i): Pt => { const m = e.corners![i]; return m ? [q[0] + m[0], q[1] + m[1]] : q; });
  return e.chamfer && e.chamfer > 0 ? chamfer(out, e.chamfer) : out;
}
export function chamfer(c: Pt[], k: number): Pt[] {
  return c.flatMap((q, i): Pt[] => {
    const a = c[(i + c.length - 1) % c.length]!, b = c[(i + 1) % c.length]!;
    const to = (z: Pt): Pt => { const d = Math.hypot(z[0] - q[0], z[1] - q[1]), m = Math.min(k, d * 0.45) / d; return [q[0] + (z[0] - q[0]) * m, q[1] + (z[1] - q[1]) * m]; };
    return [to(a), to(b)];
  });
}
