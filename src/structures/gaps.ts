import type { Opening } from '../model/types';
import { sec } from '../profiles/sec';

/*
 * דלתות, חלונות ופתחים שסומנו על המודל. הפתח שייך למשבצת הקיר, ולכן זז איתה, והשלד נבנה סביבו:
 * הפטות נקטעות, עמודון בכל צד, ומשקוף וסף כשאין פטה צמודה.
 */
/** cell: משבצת הקיר. x: מתחילת המשבצת לשפת הפתח. z: מהרצפה של המשבצת. w, h: פתח נקי */
export interface Gap { kind: Opening['kind']; cell: string; x: number; z: number; w: number; h: number }
export type GapSize = { w: number; h: number; z: number };
export const GAP_SIZE: Record<Gap['kind'], GapSize> = { door: { w: 1000, h: 2200, z: 0 }, window: { w: 1500, h: 1000, z: 1200 }, opening: { w: 3000, h: 3000, z: 0 } };
const num = (v: unknown, a: number, b: number) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const sizeOk = (q: GapSize) => num(q.w, 300, 12000) && num(q.h, 300, 12000) && num(q.z, 0, 20000);
export const gapsOk = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 2000 && Object.entries(v as Record<string, Gap>).every(([k, g]) => /^\w+$/.test(k) && !!g && ['door', 'window', 'opening'].includes(g.kind) && typeof g.cell === 'string' && /^[\w:.-]+$/.test(g.cell) && num(g.x, 0, 30000) && sizeOk(g));
export const sizesOk = (v: unknown) => !!v && typeof v === 'object' && (['door', 'window', 'opening'] as const).every((k) => !!(v as typeof GAP_SIZE)[k] && sizeOk((v as typeof GAP_SIZE)[k]));
export const rowsOk = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 200 && Object.entries(v).every(([k, l]) => /^[\w.-]+$/.test(k) && Array.isArray(l) && l.length > 0 && l.length <= 100 && l.every((z, i) => num(z, 50, 200000) && (!i || z > l[i - 1])));

/** עמודון: העמוק ביותר שנכנס בתוך עובי העמוד, כדי שהפטה תישען עליו ועל העמוד באותו מישור */
export const jambFor = (profile: string, depth: number) => profile || ([[300, 'RHS300x100x6'], [250, 'RHS250x100x6'], [200, 'RHS200x100x5'], [180, 'RHS180x100x5'], [160, 'RHS160x90x5'], [150, 'RHS150x100x5'], [120, 'RHS120x100x5']] as const).find(([h]) => h <= depth + 1)?.[1] || 'SHS100x5';

/** סמך של פטה: עמוד, או עמודון בצד של פתח. bay: המפתח שמימינו */
export interface Node { s: number; key: string; bay: number; jamb?: { id: string; g: Gap; side: 'a' | 'b'; z0: number } }
export type GapList = [string, Gap][];
/** z0: הרצפה של המשבצת */
export const jambs = (l: GapList, from: number, bay: number, width: number, z0 = 0): Node[] => l.flatMap(([id, g]) => (['a', 'b'] as const).map((side) => ({ s: from + (side === 'a' ? g.x - width / 2 : g.x + g.w + width / 2), key: `${id}${side}`, bay, jamb: { id, g, side, z0 } }))).sort((a, b) => a.s - b.s);
/** הפטה בגובה z, שרוחבה b, עוברת בתוך הפתח */
export const crosses = (g: Gap, z0: number, z: number, b: number) => z - b / 2 < z0 + g.z + g.h - 1 && z + b / 2 > z0 + g.z + 1;
/** הקטע שמתחיל בסמך הזה הוא הפתח עצמו */
export const blocked = (n: Node, z: number, b: number) => n.jamb?.side === 'a' && crosses(n.jamb.g, n.jamb.z0, z, b);
/** קבוצות רצופות של סמכים. ok: הקטע מהסמך i לבא אחריו קיים */
export function runsOf(l: Node[], ok: (i: number) => boolean): Node[][] { const out: Node[][] = []; for (let i = 0; i < l.length - 1; i++) { if (!ok(i)) continue; const r = [l[i]!]; while (i < l.length - 1 && ok(i)) r.push(l[++i]!); i--; out.push(r); } return out; }
/** משקוף וסף שאין להם פטה צמודה. rows: הפטות במפתח הזה */
export function frameRows(g: Gap, z0: number, rows: number[], b: number): { k: 'H' | 'S'; z: number }[] {
  const near = (from: number, dir: 1 | -1) => rows.some((z) => !crosses(g, z0, z, b) && (z - from) * dir > 0 && (z - from) * dir <= 150 + b / 2), top = z0 + g.z + g.h, low = z0 + g.z;
  /** פטה שנקטעה ממש בשפת הפתח תופסת את המקום על העמודון: המשקוף או הסף מתרחק ממנה כדי שהתושבות לא ייפגשו */
  const clear = (z: number, dir: 1 | -1) => rows.filter((r) => crosses(g, z0, r, b) && Math.abs(r - z) < b + 110).reduce((a, r) => (dir > 0 ? Math.max(a, r + b + 110) : Math.min(a, r - b - 110)), z);
  return [...(near(top, 1) ? [] : [{ k: 'H' as const, z: clear(top + b / 2 + 5, 1) }]), ...(g.z > 50 && !near(low, -1) ? [{ k: 'S' as const, z: clear(low - b / 2 - 5, -1) }] : [])].filter((f) => f.k === 'H' || f.z > z0 + 60);
}
/** למה הפתח לא נכנס. from, to: הקצוות הפנויים של המשבצת. top: עד איפה הוא יכול להגיע. others: פתחים שכבר יש בה */
export function misfit(g: Gap, from: number, to: number, top: number, others: GapList, jamb: number): string | undefined {
  if (g.z + g.h > top) return 'הפתח גבוה מהמקום שבקיר'; if (g.x - jamb < from || g.x + g.w + jamb > to) return 'הפתח רחב מהמקום שבין העמודים';
  return others.some(([, o]) => o.x - jamb < g.x + g.w + jamb && o.x + o.w + jamb > g.x - jamb) ? 'יש כאן פתח אחר' : undefined;
}
export const gapName = (k: Gap['kind']) => ({ door: 'דלת או שער', window: 'חלון', opening: 'פתח חופשי' })[k];
export const halfOf = (p: string) => sec(p).b / 2;
/** פתח חדש נצמד לפטה קיימת, כדי שהיא תהיה הסף או המשקוף שלו ולא תיקטע לידו. rows: הפטות, מהרצפה של המשבצת */
export function snapGap(g: Gap, rows: number[], b: number): Gap {
  const edge = (z: number, dir: 1 | -1) => { const r = rows.find((v) => Math.abs(v - z) < b / 2 + 110); return r === undefined ? z : Math.round(r + dir * (b / 2 + 5)); };
  const z = g.z > 50 ? edge(g.z, 1) : g.z, top = edge(z + g.h, -1); return { ...g, z, h: top - z >= 300 ? top - z : g.h };
}
