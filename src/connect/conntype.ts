import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import type { Haunch } from '../checks/member/haunch';
import type { ConnParams, Family, JointLoads, SideForce } from '../model/types';
import type { StrengthReport } from '../checks/report';
import type { Stiffness } from '../checks/stiffness';
import { steel } from '../checks/ec3';
import { sec as secOf } from '../profiles/sec';
import { wrench, HW, holeD, up5, type JointBuilder } from './builder';
import { faceAxes, faceOf, view, endPoint, type Axes, type Face, type MemberView, type Site } from './site';

export interface ConnParamDef {
  key: string;
  label: string;
  kind: 'mm' | 'int' | 'bolt' | 'bool' | 'profile';
  min?: number;
  max?: number;
  step?: number;
  profiles?: string[];
  hint?: string;
}

/** קריאת פרמטרי מחבר: ברירת מחדל לפי הגאומטריה, ועליה מה שהמשתמש קבע. ערך לא חוקי נדחה ולא מעוגל. */
export class P {
  constructor(readonly v: ConnParams) {}
  n(k: string): number { const x = this.v[k]; if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`חסר ערך: ${k}`); return x; }
  b(k: string): boolean { return this.v[k] === true; }
  s(k: string): string { return String(this.v[k] ?? ''); }
}

export interface CheckCtx { site: Site; p: P; loads: JointLoads; steel: string; grade: string; fck: number; b: JointBuilder }

export interface ConnType {
  key: string;
  name: string;
  /** מתי משתמשים בו, במשפט */
  desc: string;
  families: Family[];
  params: ConnParamDef[];
  defaults: (s: Site) => ConnParams;
  /** סיבה שהמחבר אינו מתאים לצומת, או null */
  fits: (s: Site) => string | null;
  build: (b: JointBuilder, p: P) => void;
  check?: (c: CheckCtx) => StrengthReport;
  /** הקשיחות הסיבובית של מחבר מומנט: בכיוון הרגיל ובכיוון ההפוך. null: אין רכיבים לחשב מהם */
  stiff?: (c: Omit<CheckCtx, 'loads' | 'b' | 'fck'>) => { norm: Stiffness; rev: Stiffness } | null;
  /** מיקום קו מידה שאינו עולה מהקדחים ומהמתאר. מאומת כמו כל קו אחר: אורכו חייב להיות ערך הפרמטר */
  lines?: (s: Site, p: P) => { key: string; a: Vec3; b: Vec3; out: Vec3; group: 'cut' | 'bolts' | 'plate' }[];
  /** מידות הברך, לבדיקת קורת הגג לאורכה */
  haunch?: (s: Site, p: P) => Haunch | null;
  /** הכוחות שהבדיקה מכסה: אותיות מתוך V T C M. כוח אחר שהוזן מונע מסקנה. */
  carries?: string | ((s: Site) => string);
  /** רכיבים משניים שהבדיקה מכסה. האחרים, כשאינם זניחים, מונעים מסקנה. */
  takes?: SideForce[] | ((s: Site) => SideForce[]);
  /** פלטה שמרותכת גם לאלמנט השני של הפינה (site.mate) */
  corner?: boolean;
  /** מחבר פרקי: מומנט הוא אי-התאמה ולא רק חוסר בבדיקה */
  pinned?: boolean;
}

// ── פרמטרים חוזרים ──
export const bolt: ConnParamDef = { key: 'd', label: 'בורג', kind: 'bolt' };
export const thick = (label = 'עובי פלטה'): ConnParamDef => ({ key: 't', label, kind: 'mm', min: 5, max: 60, step: 1 });
export const rows = (min = 1, max = 10): ConnParamDef => ({ key: 'rows', label: 'שורות ברגים', kind: 'int', min, max });
export const pitch: ConnParamDef = { key: 'p', label: 'מרווח בין שורות', kind: 'mm', min: 20, max: 300, step: 5 };
export const edge: ConnParamDef = { key: 'e', label: 'מרחק בורג מהקצה', kind: 'mm', min: 10, max: 150, step: 5 };
export const throat: ConnParamDef = { key: 'a', label: 'גרון ריתוך', kind: 'mm', min: 3, max: 20, step: 0.5 };
export const gap: ConnParamDef = { key: 'gap', label: 'מרווח הרכבה', kind: 'mm', min: 5, max: 40, step: 1 };
export const mm = (key: string, label: string, min: number, max: number, step = 5, hint?: string): ConnParamDef => ({ key, label, kind: 'mm', min, max, step, ...(hint ? { hint } : {}) });
export const flag = (key: string, label: string, hint?: string): ConnParamDef => ({ key, label, kind: 'bool', ...(hint ? { hint } : {}) });

export const edgeFor = (d: number) => up5(1.5 * holeD(d));
export const pitchFor = (d: number) => up5(3 * holeD(d));
export const boltFor = (h: number) => (h < 130 ? 12 : h < 230 ? 16 : h < 420 ? 20 : 24);

const FORCE = { V: 'גזירה V', T: 'מתיחה T', C: 'לחיצה C', M: 'מומנט M', Mr: 'מומנט הפוך' } as const;
/** בדיקת חוזק מלאה: גם הכוחות שהמחבר אינו מיועד להם או שאינם מכוסים בבדיקה. אין התעלמות שקטה מכוח. */
export function runCheck(t: ConnType, c: CheckCtx): StrengthReport {
  const r = t.check!(c), has = typeof t.carries === 'function' ? t.carries(c.site) : t.carries ?? '', x = c.site.sec, s = secOf(x.profile), uncovered: string[] = [];
  let out = r;
  for (const k of ['V', 'T', 'C', 'M', 'Mr'] as const) {
    const F = c.loads[k]; if (!F || has.includes(k[0]!)) continue;
    if (k[0] === 'M' && t.pinned) { out = { ...out, status: 'fail', maxUtil: Infinity, governing: 'מומנט במחבר פרקי', rows: [...out.rows, { name: 'מומנט במחבר פרקי', Ed: F, Rd: 0, unit: 'kNm', util: Infinity, ref: 'EN 1993-1-8 5.2.2.2' }] }; continue; }
    // כוח צירי עד 5% מחוזק הקורה מותר להזניח בחיבור מומנט (6.2.7.1)
    if ((k === 'T' || k === 'C') && has.includes('M') && F * 1e3 <= 0.05 * s.p.props.area * steel(x.material, s.tf).fy) continue;
    uncovered.push(FORCE[k]);
  }
  return uncovered.length ? { ...out, status: out.status === 'fail' ? 'fail' : 'none', uncovered } : out;
}

/** צומת שבו אלמנט מגיע לפאה של אלמנט אחר */
export interface FaceJoint {
  s: MemberView; m: MemberView; face: Face; ax: Axes;
  /** מפגש ציר האלמנט עם הפאה */
  O: Vec3;
  dir: Vec3;
  /** קוסינוס בין האלמנט לניצב לפאה */
  cos: number;
  /** זווית שיפוע במישור הגובה, וסטייה במישור הרוחב (מעלות) */
  slope: number; skew: number;
  /** מרכז הנושא יחסית ל-O לאורך Y */
  ym: number;
  /** האלמנט נכנס בין אגפי הנושא */
  enters: boolean;
}
export function faceJoint(site: Site): FaceJoint {
  const s = view(site.sec), m = view(site.main!), face = faceOf(site.main!, site.dir);
  const ax = faceAxes(face.N, s.f.v, m.f.ex), e0 = endPoint(site.sec, site.end), cos = dot(site.dir, face.N);
  const O = add(e0, scale(site.dir, (face.off - dot(sub(e0, site.p), face.N)) / Math.max(0.15, cos)));
  const slope = (Math.atan2(dot(site.dir, ax.Y), cos) * 180) / Math.PI, skew = (Math.atan2(dot(site.dir, ax.Z), cos) * 180) / Math.PI;
  const half = (Math.abs(dot(s.f.v, m.f.v)) * s.s.h + Math.abs(dot(s.f.u, m.f.v)) * s.s.b) / 2;
  const shift = Math.abs(dot(sub(O, site.p), m.f.v));
  const enters = face.kind !== 'web' || half + shift <= m.s.h / 2 - m.s.tf - 5;
  return { s, m, face, ax, O, dir: site.dir, cos, slope, skew, ym: dot(sub(site.p, O), ax.Y), enters };
}

/** תחום מרחק בין שני טורי ברגים באגף: דיסקית מחוץ לרדיוס השורש, ומרחק שפה 1.2d0 */
export const gaugeRange = (s: { tw: number; r: number; b: number }, d: number): [number, number] => [s.tw + 2 * s.r + HW[d]!.D + 4, s.b - 2.4 * holeD(d)];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export { wrench, HW, holeD, up5 };
