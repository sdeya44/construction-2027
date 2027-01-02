import { evalExpr, type Vars } from '../core/expr';
import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import type { ConnChoice, JointComp, Val } from '../model/types';
import { holeD } from './builder';
import { compVars, surfaces, type Surf } from './comps';
import type { JointState } from './engine';

/*
 * הנחת חלק בלחיצה על המודל, והזזה בגרירה. הלחיצה נותנת מספרים, וכאן הם הופכים למידה שמתאימה את עצמה:
 * מה שקרוב למרכז נשאר במרכז, ומה שקרוב לקצה נמדד מהקצה. כך פרט שנבנה על IPE220 יושב נכון גם על IPE400, בלי שהמשתמש כותב נוסחה.
 */
export type PutKind = 'stand' | 'flat' | 'rib' | 'bolts' | 'angle' | 'stiff';
export const PUT_NAME: Record<PutKind, string> = { stand: 'פלטה ניצבת', flat: 'פלטה שוכבת', rib: 'צלע', bolts: 'ברגים', angle: 'זוויתן', stiff: 'מקשחים' };
export const STEP = 5;
const r5 = (x: number) => Math.round(x / STEP) * STEP + 0;

/** חצי המידה של המשטח בכל ציר, כמשתנה של הפרופיל. null: אין קצה שאפשר להיצמד אליו, למשל לאורך הקורה */
function edge(surf: string, axis: 'x' | 'y', v: Vars): { name: string; half: number } | null {
  const [who, face] = surf.split('.'), m = who === 'main' ? 'm' : '', of = (k: string) => (v[`${m}${k}`] ? { name: `${m}${k}/2`, half: v[`${m}${k}`]! / 2 } : null);
  // פאת החיבור של הנושא: X לאורך גובה האלמנט המחובר, Y לרוחב הנושא
  if (surf === 'main.near' || surf === 'main.far') return axis === 'x' ? { name: 'h/2', half: v.h! / 2 } : of('b');
  if (surf === 'sec.end') return axis === 'x' ? { name: 'h/2', half: v.h! / 2 } : { name: 'b/2', half: v.b! / 2 };
  if (who === 'sec' || who === 'main') return axis === 'x' ? null : face === 'a' || face === 'b' ? of('h') : of('b');
  const id = surf.slice(0, -1); if (/^[A-Z]\d+[+-]$/.test(surf)) { const k = axis === 'x' ? 'w' : 'h'; return v[`${id}.${k}`] ? { name: `${id}.${k}/2`, half: v[`${id}.${k}`]! / 2 } : null; } return null;
}
/** מידה מהמרכז, כערך שמתאים את עצמו לפרופיל אחר */
export function anchor(surf: string, axis: 'x' | 'y', x: number, v: Vars, comps: JointComp[] = [], exact = false): Val {
  const to = (q: number) => (exact ? Math.round(q * 10) / 10 + 0 : r5(q));
  // פלטה ניצבת נמדדת מהריתוך שלה כלפי חוץ, ולא מהמרכז
  const own = comps.find((q) => q.k === 'plate' && q.mode === 'stand' && surf.slice(0, -1).split('.')[0] === q.id); if (own && axis === 'y') { const h = v[`${own.id}.h`] ?? 0, k = Math.round((h - to(x)) * 10) / 10; return x > h / 2 ? (k > 0 ? `${own.id}.h-${k}` : `${own.id}.h`) : to(x); }
  const n = to(x), e = edge(surf, axis, v); if (!n || (!exact && Math.abs(n) <= STEP)) return 0; if (!e || Math.abs(x) < e.half / 2) return n;
  const k = Math.round((e.half - Math.abs(n)) * 10) / 10, sg = n < 0 ? '-' : ''; const f = k === 0 ? e.name : `(${e.name}${k > 0 ? '-' : '+'}${Math.abs(k)})`; return `${sg}${f}`;
}
/** המשטח שנלחץ: עובר בנקודה, שייך לחלק, ופונה אל המתבונן */
export function surfAt(j: JointState, part: string, p: Vec3, view: Vec3): Surf | null {
  if (!j.b) return null; let best: Surf | null = null, bd = 6;
  for (const s of surfaces(j.b)) { if (s.part !== part || dot(s.n, view) > -0.02) continue; const d = Math.abs(dot(sub(p, s.o), s.n)); if (d < bd) { bd = d; best = s; } } return best;
}
/** הקואורדינטות של נקודה במשטח, מהמרכז שלו */
export function coords(s: Surf, p: Vec3): { x: number; y: number } { const q = sub(p, s.o); return { x: dot(q, s.x), y: dot(q, s.y) }; }
export const pointOf = (s: Surf, x: number, y: number): Vec3 => add(s.o, add(scale(s.x, x), scale(s.y, y)));

const nice = (x: number) => Math.max(20, Math.round(x / 10) * 10);
/** חלק חדש במקום שנלחץ, במידות סבירות לפרופיל */
export function newComp(kind: PutKind, id: string, j: JointState, c: ConnChoice, s: Surf, x: number, y: number): JointComp {
  const v = compVars(j.site, j.params, c), d = v.d ?? 16, X = anchor(s.key, 'x', x, v, c.comps), Y = anchor(s.key, 'y', y, v, c.comps), H = Math.min(v.h ?? 200, 400), name = PUT_NAME[kind];
  if (kind === 'bolts') { return { id, name, k: 'bolts', on: s.key, x: X, y: Y, nx: 2, ny: 1, px: Math.ceil((3 * holeD(d)) / 5) * 5, py: Math.ceil((3 * holeD(d)) / 5) * 5, d, loc: 'site' }; }
  if (kind === 'angle') return { id, name, k: 'angle', on: s.key, profile: 'L80x8', len: nice(H * 0.6), x: X, y: Y, rot: 0, a: 4 };
  if (kind === 'stiff') return { id, name, k: 'stiff', on: s.key.startsWith('main') ? 'main' : 'sec', x: X, t: 10, a: 5, sides: 'both' };
  const base = { id, name, k: 'plate' as const, on: s.key, x: X, y: Y, rot: 0, t: 10, a: 5 };
  if (kind === 'flat') return { ...base, mode: 'flat', shape: 'rect', w: nice(H * 0.6), h: 100 }; if (kind === 'rib') return { ...base, mode: 'stand', shape: 'rib', w: 100, h: 80, t: 8, a: 4, snip: 12 };
  return { ...base, mode: 'stand', shape: 'rect', w: nice(H * 0.6), h: 100 };
}
export const freeId = (kind: PutKind, j: JointState, c: ConnChoice): string => { const l = kind === 'bolts' ? 'K' : kind === 'angle' ? 'A' : kind === 'stiff' ? 'S' : kind === 'rib' ? 'R' : 'P', used = new Set([...(c.comps ?? []).map((q) => q.id), ...j.plates.map((q) => q.key), ...(j.b?.boltRefs ?? []).map((q) => q.key.split('.')[0]!)]); let n = 1; while (used.has(`${l}${n}`)) n++; return `${l}${n}`; };
/** קו מתאר של החלק לפני שמניחים אותו */
export function ghostOf(q: JointComp, s: Surf, x: number, y: number, v: Vars): Vec3[] {
  const n = (k: Val | undefined, d = 0) => { try { return k === undefined ? d : evalExpr(k, v); } catch { return d; } }, at = (a: number, b: number, o = 0) => add(pointOf(s, x, y), add(add(scale(ex, a), scale(ey, b)), scale(s.n, o))), r = 'rot' in q ? (n(q.rot) * Math.PI) / 180 : 0, ex = add(scale(s.x, Math.cos(r)), scale(s.y, Math.sin(r))), ey = add(scale(s.x, -Math.sin(r)), scale(s.y, Math.cos(r)));
  if (q.k === 'plate' && q.mode === 'stand') { const w = n(q.w) / 2, h = n(q.h); return [at(-w, 0), at(w, 0), at(w, 0, h), at(-w, 0, h), at(-w, 0)]; }
  const [w, h] = q.k === 'plate' ? [n(q.w) / 2, n(q.h) / 2] : q.k === 'bolts' ? [((n(q.nx, 1) - 1) * n(q.px)) / 2 + 12, ((n(q.ny, 1) - 1) * n(q.py)) / 2 + 12] : q.k === 'angle' ? [n(q.len) / 2, 40] : [6, Math.max(20, (v.h ?? 100) / 2 - 10)]; return [at(-w, -h, 1), at(w, -h, 1), at(w, h, 1), at(-w, h, 1), at(-w, -h, 1)];
}
/** הזזה של חלק קיים למקום אחר באותו משטח */
export function moved(q: JointComp, x: number, y: number, v: Vars, comps: JointComp[] = []): JointComp { if (q.k === 'stiff') return { ...q, x: anchor(`${q.on}.a`, 'x', x, v) }; return { ...q, x: anchor(q.on, 'x', x, v, comps), y: anchor(q.on, 'y', y, v, comps) }; }
