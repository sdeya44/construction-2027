import { add, cross, lerp, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import type { Family } from '../profiles/library';
import { sec } from '../profiles/sec';
import type { Twin, Elem, Role, StructObj, ValidationIssue, Opening } from '../model/types';
import type { Bare } from './cover';
import { axisIds, firstLines, lineIds, reconcileLines, type Anchor, type Lines } from './axes';

/** הגדרת פרמטר של מחולל. כל הערכים נשמרים במ"מ; 'm' מוצג למשתמש במטרים. */
export interface ParamDef {
  key: string;
  label: string;
  kind: 'mm' | 'm' | 'int' | 'pct' | 'profile' | 'select' | 'bool' | 'spans';
  def: number | string | boolean | number[];
  /** הערך בקובץ שנשמר לפני שהפרמטר נוסף. כך מבנה קיים אינו משתנה כשברירת המחדל מוסיפה חלקים */
  old?: number | string | boolean;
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
export interface Surface { id: string; objId: string; kind: 'roof' | 'wall' | 'floor' | 'inner'; name: string; q: [Vec3, Vec3, Vec3, Vec3] | Vec3[]; n: Vec3; /** חלקים בלי חיפוי */ bare?: Bare[]; /** כל הקיר פתוח */ off?: true; /** פתחים שסומנו על המודל */ openings?: Opening[] }
export interface Built { issues: ValidationIssue[]; elems: Elem[]; surfaces: Surface[]; grid: { x: number[]; y: number[]; z: number[] } }

export interface Generator {
  key: string;
  name: string;
  desc: string;
  params: ParamDef[];
  build: (b: Builder, p: Reader) => void;
}

/** קריאת פרמטרים בטוחה: ערך חסר או לא חוקי מקבל את ברירת המחדל ונחתך לתחום המותר */
export class Reader {
  /** legacy: שמות האלמנטים כפי שהיו בקבצים מגרסה 1 */
  constructor(private o: Pick<StructObj, 'params' | 'axes'>, private defs: ParamDef[], private legacy = false) {}
  private get p(): Params { return this.o.params; }
  private def(k: string) { const d = this.defs.find((x) => x.key === k); if (!d) throw new Error(`פרמטר לא מוגדר: ${k}`); return d; }
  num(k: string): number {
    const d = this.def(k), v = this.p[k] ?? d.old;
    let n = typeof v === 'number' && Number.isFinite(v) ? v : (d.def as number);
    if (d.kind === 'int') n = Math.round(n);
    return Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, n));
  }
  str(k: string): string { const v = this.p[k]; return typeof v === 'string' && v ? v : (this.def(k).def as string); }
  bool(k: string): boolean { const v = this.p[k] ?? this.def(k).old; return typeof v === 'boolean' ? v : (this.def(k).def as boolean); }
  spans(k: string): number[] {
    const d = this.def(k), v = this.p[k];
    const ok = Array.isArray(v) && v.length > 0 && v.every((x) => Number.isFinite(x) && x >= (d.min ?? 300) && x <= (d.max ?? 30000));
    return ok ? (v as number[]) : (d.def as number[]);
  }
  /** זהות קבועה לכל ציר: מרווחים + 1 */
  keys(k: string): string[] { return this.legacy ? this.spans(k).concat(0).map((_, i) => String(i)) : axisIds(this.o, k, this.spans(k).length).ids; }
  /** זהות לכל מפלס, בלי הקרקע */
  levels(k: string): string[] { return this.legacy ? this.spans(k).map((_, i) => String(i)) : this.keys(k).slice(1); }
}

export const cum = (spans: number[]): number[] => spans.reduce<number[]>((a, s) => [...a, a[a.length - 1]! + s], [0]);
/** חלוקה שווה לצעד מרבי: מחזיר את כל הנקודות כולל הקצוות */
export const divide = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};

/** אמצעי הקטעים בחלוקה שווה, לזהות של קטע */
export const mids = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
/** אמצעי הקטעים בין נקודות חיתוך */
export const between = (cuts: number[]): number[] => cuts.slice(1).map((x, i) => (x + cuts[i]!) / 2);

/** בונה אלמנטים במערכת המקומית של המבנה וממיר לעולם */
export class Builder {
  readonly elems: Elem[] = [];
  readonly issues: ValidationIssue[] = [];
  problem(code:string,message:string, severity:ValidationIssue["severity"]="error"){ this.issues.push({code,severity,message: this.obj.name+": "+message}); }
  readonly surfaces: Surface[] = [];
  readonly grid = { x: [] as number[], y: [] as number[], z: [] as number[] };
  private c: number; private s: number;
  /** זהות הקווים בכל קבוצה, לפי סדר הבנייה */ readonly lines = new Map<string, Lines>();
  /** prev: הקווים לפני השינוי. קיים רק בזמן התאמת זהויות. */
  constructor(private obj: StructObj, readonly stock: number, private legacy = false, private prev?: Map<string, Lines>) {
    const a = (obj.rot * Math.PI) / 180;
    this.c = Math.cos(a); this.s = Math.sin(a);
  }
  /**
   * מזהה לכל קו בקבוצה שמספר הקווים בה נגזר ממרווח. pos: המקום לאורך הכיוון שבו הם מסודרים.
   * אין להשתמש במספר סידורי של קו כזה בתוך מזהה.
   */
  ids(key: string, pos: number[], anchor: Anchor, base = 0): string[] {
    if (this.legacy) return firstLines(pos, base).ids;
    const old = this.obj.axes?.[`~${key}`], was = this.prev?.get(key) ?? (this.prev && old && !old.ids.length ? { ...old, pos: [] } : undefined), l = was ? reconcileLines(was, pos, anchor) : lineIds(this.prev ? {} : this.obj, key, pos, base); this.lines.set(key, l); return l.ids;
  }
  private W(p: Vec3): Vec3 { const d = this.D(p); return add(this.obj.origin, d); }
  private D(p: Vec3): Vec3 { return v3(p.x * this.c - p.y * this.s, p.x * this.s + p.y * this.c, p.z); }

  el(key: string, role: Role, profile: string, a: Vec3, b: Vec3, up0?: Vec3, mirror = false, twin?: Twin): void {
    // עמוד אנכי מסתובב יחד עם המבנה
    const up = up0 ?? (Math.abs(this.obj.rot % 180) > 1e-6 && Math.hypot(b.x - a.x, b.y - a.y) < 0.045 * Math.abs(b.z - a.z) ? v3(1, 0, 0) : undefined);
    this.elems.push({ id: `${this.obj.id}/${key}`, role, profile, a: this.W(a), b: this.W(b), objId: this.obj.id, ...(up ? { up: this.D(up) } : {}), ...(mirror ? { mirror } : {}), ...(twin ? { twin } : {}) });
  }

  /** קו רציף על סמכים: מפוצל מעל סמך כך שאף יחידה אינה ארוכה מחומר הגלם. at: זהות כל סמך; היחידה נקראת לפי הסמך שממנו היא מתחילה. */
  line(key: string, role: Role, profile: string, pts: Vec3[], up?: Vec3, over = 0, at?: string[], special?: {start:number;end:number;stock:number}): void {
    if(pts.length<2)return;
    const ds = pts.map((q) => Math.hypot(...Object.values(sub(q, pts[0]!)) as [number, number, number]));
    const dir = norm(sub(pts[pts.length - 1]!, pts[0]!));
    let i = 0; const units: { i: number; a: Vec3; b: Vec3 }[] = [];
    while (i < pts.length - 1) {
      let j = i + 1;
      if(special){
        const length=(k:number)=>ds[k]!-ds[i]!+(i===0?special.start:0)+(k===pts.length-1?special.end:0);
        while(j<pts.length-1&&length(j+1)<=special.stock+1e-6)j++;
        if(length(j)>special.stock+1e-6)this.problem('SHED_STOCK','קו '+key+': אין סמך מתאים לפיצול במוט '+special.stock+' מ״מ. נדרש תכנון חיבור המשך.');
        units.push({i,a:i===0?add(pts[0]!,scale(dir,-special.start)):pts[i]!,b:j===pts.length-1?add(pts[j]!,scale(dir,special.end)):pts[j]!});i=j;continue;
      }
      while (j < pts.length - 1 && ds[j + 1]! - ds[i]! <= this.stock - 2 * over) j++;
      const a = i === 0 ? add(pts[0]!, scale(dir, -over)) : pts[i]!;
      const b = j === pts.length - 1 ? add(pts[j]!, scale(dir, over)) : pts[j]!;
      units.push({ i, a, b }); i = j;
    }
    const own = at && !this.legacy ? null : this.ids(`${key}:u`, units.map((u) => ds[u.i]!), 'none', 1);
    units.forEach((u, k) => this.el(`${key}.${own ? own[k]! : at![u.i]!}`, role, profile, u.a, u.b, up));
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

  surface(key: string, kind: Surface['kind'], name: string, q: Vec3[], n: Vec3, bare: Bare[] = [], off = false, openings: Opening[] = []): void {
    this.surfaces.push({ id: `${this.obj.id}/${key}`, objId: this.obj.id, kind, name, q: q.map((p) => this.W(p)), n: norm(this.D(n)), ...(bare.length ? { bare } : {}), ...(off ? { off } : {}), ...(openings.length ? { openings } : {}) });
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

/** מעקה לאורך קו: עמודונים, מאחז ומוט ביניים, ביחידות עד 6 מ'. clear = קטעים אסורים לעמודון (מעל ראש עמוד) */
export function railing(b: Builder, key: string, a: Vec3, c: Vec3, height: number, clear: { at: number[]; r: number } = { at: [], r: 0 }, profile = 'CHS42.4x3'): void {
  const L = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z), units = Math.max(1, Math.ceil(L / 6000));
  const at = (x: number, dz: number) => add(lerp(a, c, x / L), v3(0, 0, dz));
  const uk = b.ids(`${key}:U`, Array.from({ length: units }, (_, u) => ((u + 0.5) * L) / units), 'none');
  for (let u = 0; u < units; u++) {
    const x0 = (u * L) / units + (u ? 20 : 60), x1 = ((u + 1) * L) / units - (u < units - 1 ? 20 : 60), n = Math.max(1, Math.ceil((x1 - x0 - 160) / 1500));
    const ps = Array.from({ length: n + 1 }, (_, i) => x0 + 80 + ((x1 - x0 - 160) * i) / n).map((x, i) => {
      const k = clear.at.find((q) => Math.abs(q - x) < clear.r);
      return k === undefined ? x : i === 0 || (i < n && x >= k) ? k + clear.r : k - clear.r;
    });
    const K = `${key}.U${uk[u]!}`, pk = b.ids(`${K}:P`, ps, 'both'), mk = b.ids(`${K}:M`, ps.slice(1).map((x, i) => (x + ps[i]!) / 2), 'none');
    ps.forEach((x, i) => b.el(`${K}.P${pk[i]!}`, 'post', profile, at(x, 0), at(x, height)));
    b.el(`${K}.H`, 'rail', profile, at(x0, height), at(x1, height));
    ps.slice(1).forEach((x, i) => b.el(`${K}.M${mk[i]!}`, 'rail', 'CHS33.7x3', at(ps[i]!, height / 2), at(x, height / 2)));
  }
}
