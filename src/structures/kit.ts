import { add, cross, lerp, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import type { Family } from '../profiles/library';
import { sec } from '../profiles/sec';
import type { Elem, Role, StructObj } from '../model/types';

/** הגדרת פרמטר של מחולל. כל הערכים נשמרים במ"מ; 'm' מוצג למשתמש במטרים. */
export interface ParamDef {
  key: string;
  label: string;
  kind: 'mm' | 'm' | 'int' | 'pct' | 'profile' | 'select' | 'bool' | 'spans';
  def: number | string | boolean | number[];
  group: 'מידות' | 'שלד' | 'גג וקירות' | 'ייצוב' | 'תוספות';
  min?: number;
  max?: number;
  options?: { v: string; label: string }[];
  families?: Family[];
  hint?: string;
  when?: (p: Params) => boolean;
}
export type Params = StructObj['params'];

/** משטח מעטפת: q0→q1 הקצה הנמוך, q3 מעל q0. מבט מבחוץ. */
export interface Surface { id: string; objId: string; kind: 'roof' | 'wall' | 'floor'; name: string; q: [Vec3, Vec3, Vec3, Vec3] | Vec3[]; n: Vec3 }
export interface Built { elems: Elem[]; surfaces: Surface[]; grid: { x: number[]; y: number[]; z: number[] } }

export interface Generator {
  key: string;
  name: string;
  desc: string;
  params: ParamDef[];
  build: (b: Builder, p: Reader) => void;
}

/** קריאת פרמטרים בטוחה: ערך חסר או לא חוקי מקבל את ברירת המחדל ונחתך לתחום המותר */
export class Reader {
  constructor(private p: Params, private defs: ParamDef[]) {}
  private def(k: string) { const d = this.defs.find((x) => x.key === k); if (!d) throw new Error(`פרמטר לא מוגדר: ${k}`); return d; }
  num(k: string): number {
    const d = this.def(k), v = this.p[k];
    let n = typeof v === 'number' && Number.isFinite(v) ? v : (d.def as number);
    if (d.kind === 'int') n = Math.round(n);
    return Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, n));
  }
  str(k: string): string { const v = this.p[k]; return typeof v === 'string' && v ? v : (this.def(k).def as string); }
  bool(k: string): boolean { const v = this.p[k]; return typeof v === 'boolean' ? v : (this.def(k).def as boolean); }
  spans(k: string): number[] {
    const d = this.def(k), v = this.p[k];
    const ok = Array.isArray(v) && v.length > 0 && v.every((x) => Number.isFinite(x) && x >= (d.min ?? 300) && x <= (d.max ?? 30000));
    return ok ? (v as number[]) : (d.def as number[]);
  }
}

export const cum = (spans: number[]): number[] => spans.reduce<number[]>((a, s) => [...a, a[a.length - 1]! + s], [0]);
/** חלוקה שווה לצעד מרבי: מחזיר את כל הנקודות כולל הקצוות */
export const divide = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};

/** בונה אלמנטים במערכת המקומית של המבנה וממיר לעולם */
export class Builder {
  readonly elems: Elem[] = [];
  readonly surfaces: Surface[] = [];
  readonly grid = { x: [] as number[], y: [] as number[], z: [] as number[] };
  private c: number; private s: number;
  constructor(private obj: StructObj, readonly stock: number) {
    const a = (obj.rot * Math.PI) / 180;
    this.c = Math.cos(a); this.s = Math.sin(a);
  }
  private W(p: Vec3): Vec3 { const d = this.D(p); return add(this.obj.origin, d); }
  private D(p: Vec3): Vec3 { return v3(p.x * this.c - p.y * this.s, p.x * this.s + p.y * this.c, p.z); }

  el(key: string, role: Role, profile: string, a: Vec3, b: Vec3, up?: Vec3, mirror = false): void {
    this.elems.push({ id: `${this.obj.id}/${key}`, role, profile, a: this.W(a), b: this.W(b), objId: this.obj.id, ...(up ? { up: this.D(up) } : {}), ...(mirror ? { mirror } : {}) });
  }

  /** קו רציף על סמכים: מפוצל מעל סמך כך שאף יחידה אינה ארוכה מחומר הגלם */
  line(key: string, role: Role, profile: string, pts: Vec3[], up?: Vec3, over = 0): void {
    const ds = pts.map((q) => Math.hypot(...Object.values(sub(q, pts[0]!)) as [number, number, number]));
    const dir = norm(sub(pts[pts.length - 1]!, pts[0]!));
    let i = 0, n = 1;
    while (i < pts.length - 1) {
      let j = i + 1;
      while (j < pts.length - 1 && ds[j + 1]! - ds[i]! <= this.stock - 2 * over) j++;
      const a = i === 0 ? add(pts[0]!, scale(dir, -over)) : pts[i]!;
      const b = j === pts.length - 1 ? add(pts[j]!, scale(dir, over)) : pts[j]!;
      this.el(`${key}.${n++}`, role, profile, a, b, up);
      i = j;
    }
  }

  /** זוג אלכסונים מוצלבים משני צדי מישור אחד, כך שפלטות הקשר של שניהם באותו מישור ואין התנגשות */
  cross(key: string, profile: string, a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
    const n = norm(cross(sub(b, a), sub(d, c)));
    const off = 5 + sec(profile).b / 2;
    ([[a, b, 1], [c, d, -1]] as const).forEach(([p, q, sg], i) => {
      const m = scale(n, sg), ex = norm(sub(q, p));
      this.el(`${key}.${i + 1}`, 'brace', profile, add(p, scale(m, off)), add(q, scale(m, off)), cross(ex, m));
    });
  }

  surface(key: string, kind: Surface['kind'], name: string, q: Vec3[], n: Vec3): void {
    this.surfaces.push({ id: `${this.obj.id}/${key}`, objId: this.obj.id, kind, name, q: q.map((p) => this.W(p)), n: norm(this.D(n)) });
  }

  axes(x: number[], y: number[], z: number[]): void {
    // צירים מוצגים רק למבנה שמקביל לצירי העולם
    const q = ((Math.round(this.obj.rot) % 360) + 360) % 360;
    if (q % 90) return;
    const o = this.obj.origin, wx: number[] = [], wy: number[] = [];
    for (const v of x) { const w = this.D(v3(v, 0, 0)); if (q % 180 === 0) wx.push(o.x + w.x); else wy.push(o.y + w.y); }
    for (const v of y) { const w = this.D(v3(0, v, 0)); if (q % 180 === 0) wy.push(o.y + w.y); else wx.push(o.x + w.x); }
    this.grid.x.push(...wx); this.grid.y.push(...wy); this.grid.z.push(...z.map((k) => k + o.z));
  }
}

/** מעקה לאורך קו: עמודונים, מאחז ומוט ביניים, ביחידות עד 6 מ' */
export function railing(b: Builder, key: string, a: Vec3, c: Vec3, height: number, profile = 'CHS42.4x3'): void {
  const L = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z);
  const units = Math.max(1, Math.ceil(L / 6000));
  const at = (t: number, dz: number) => add(lerp(a, c, t), v3(0, 0, dz));
  for (let u = 0; u < units; u++) {
    const gap = 40 / L, t0 = u / units + (u ? gap : 100 / L), t1 = (u + 1) / units - (u < units - 1 ? gap : 100 / L);
    const n = Math.max(1, Math.ceil(((t1 - t0) * L) / 1500));
    const ts = Array.from({ length: n + 1 }, (_, i) => t0 + ((t1 - t0) * i) / n);
    ts.forEach((t, i) => b.el(`${key}.U${u}.P${i}`, 'post', profile, at(t, 0), at(t, height)));
    b.el(`${key}.U${u}.H`, 'rail', profile, at(t0, height), at(t1, height));
    ts.slice(1).forEach((t, i) => b.el(`${key}.U${u}.M${i}`, 'rail', 'CHS33.7x3', at(ts[i]!, height / 2), at(t, height / 2)));
  }
}
