import { add, scale, type Vec3 } from '../core/vec';
import type { State } from '../checks/sizing';
import type { Model } from '../connect/engine';
import { localFrame } from '../geometry/frame';
import type { ForceSet, Member } from '../model/types';

/* תוצאות על המודל: צבע לפי ניצול, ומהלכי כוחות לאורך האלמנטים. חישוב בלבד, בלי ציור. */
export type Result = 'util' | 'M' | 'V' | 'N';
export const RESULTS: { k: Result; name: string; unit: string; hint: string }[] = [
  { k: 'util', name: 'ניצול', unit: '', hint: 'חוזק, יציבות, שקיעה והיסט: כל אלמנט בצבע לפי מה שקובע בו' }, { k: 'M', name: 'מומנט', unit: 'kNm', hint: 'מומנט בציר החזק, מצויר בצד המתוח' },
  { k: 'V', name: 'גזירה', unit: 'kN', hint: 'גזירה במישור הגוף' }, { k: 'N', name: 'כוח צירי', unit: 'kN', hint: 'כחול: מתיחה. אדום: לחיצה' },
];
export interface Band { k: string; to: number; color: string; name: string }
export const BANDS: Band[] = [
  { k: 'b0', to: 0.5, color: '#4f8fd0', name: 'עד 50%' }, { k: 'b1', to: 0.7, color: '#35a79c', name: '50–70%' }, { k: 'b2', to: 0.9, color: '#8dbb45', name: '70–90%' },
  { k: 'b3', to: 1 + 1e-9, color: '#f0a92e', name: '90–100%' }, { k: 'b4', to: Infinity, color: '#d3362b', name: 'לא עומד' },
];
export const OPEN: Band = { k: 'open', to: 0, color: '#8e6bb5', name: 'בלי מסקנה' }, NONE = '#c9d0d6';
export const bandOf = (u: number): Band => BANDS.find((b) => u <= b.to) ?? BANDS[BANDS.length - 1]!;
/** הצבע של אלמנט, או של חלק במחבר לפי המחבר שלו. null: לא נבדק */
export function memberBand(s: Map<string, Pick<State, 'util' | 'state'>>, m: Pick<Model, 'joints'>, x: { id: string; role?: Member['role']; connId?: Member['connId'] }): Band | null {
  const by = (fail: boolean, open: boolean, u: number) => (open ? OPEN : bandOf(fail ? Math.max(u, 1.001) : u));
  if (x.role) { const r = s.get(x.id); return r ? by(r.state === 'fail', r.state === 'open', r.util) : null; }
  const j = x.connId ? m.joints.get(x.connId)?.report : undefined; return !j || (j.status !== 'none' && typeof j.maxUtil !== 'number') ? null : by(j.status === 'fail', j.status === 'none', j.maxUtil ?? 0);
}

const AT: Record<Exclude<Result, 'util'>, number> = { N: 0, V: 2, M: 4 };
export interface Line { /** מ"מ מתחילת האלמנט */ x: number[]; hi: number[]; lo: number[]; /** הצירוף שנתן כל קצה */ hiBy: string[]; loBy: string[] }
/** הכוח לאורך אלמנט: צירוף אחד, או מעטפת צירופי ההרס (combo: null) */
export function lineOf(f: Pick<ForceSet, 'members' | 'report'>, id: string, k: Exclude<Result, 'util'>, combo: string | null): Line | null {
  const q = f.members?.[id]; if (!q || !q.x.length) return null; const kind = new Map(f.report?.combos.map((c) => [c.id, c] as const) ?? []), ids = combo ? (q.f[combo] ? [combo] : []) : Object.keys(q.f).filter((c) => { const r = kind.get(c); return r ? r.kind === 'uls' && r.ok && !r.only : c.startsWith('U'); }); if (!ids.length) return null;
  const n = q.x.length, hi = Array<number>(n).fill(-Infinity), lo = Array<number>(n).fill(Infinity), hiBy = Array<string>(n).fill(''), loBy = Array<string>(n).fill('');
  for (const c of ids) for (let i = 0; i < n; i++) { const v = q.f[c]![i * 6 + AT[k]]; if (v === undefined || !Number.isFinite(v)) continue; if (v > hi[i]!) { hi[i] = v; hiBy[i] = c; } if (v < lo[i]!) { lo[i] = v; loBy[i] = c; } }
  return hi.some((v) => !Number.isFinite(v)) ? null : { x: [...q.x], hi, lo, hiBy, loBy };
}
export interface Peak { v: number; i: number; by: string }
export const peakOf = (l: Line): Peak => { let p: Peak = { v: 0, i: 0, by: '' }; l.x.forEach((_, i) => { if (Math.abs(l.hi[i]!) > Math.abs(p.v)) p = { v: l.hi[i]!, i, by: l.hiBy[i]! }; if (Math.abs(l.lo[i]!) > Math.abs(p.v)) p = { v: l.lo[i]!, i, by: l.loBy[i]! }; }); return p; };

/** מה שמצויר: פסים בין ציר האלמנט לערך. המומנט בצד המתוח. tris: שלוש נקודות לכל משולש */
export interface Diagram { pos: number[]; neg: number[]; edge: number[]; labels: { p: Vec3; t: string; id: string }[]; max: number }
const FRAME = new Set(['column', 'rafter', 'beam', 'post']);
export function diagramOf(m: Pick<Model, 'members'>, f: Pick<ForceSet, 'members' | 'report'>, k: Exclude<Result, 'util'>, combo: string | null, sel: string[], size: number): Diagram {
  const some = new Set(sel), on = m.members.filter((x) => x.role && f.members?.[x.id] && (some.size ? some.has(x.id) : FRAME.has(x.role))), l = on.flatMap((q) => { const line = lineOf(f, q.id, k, combo); return line ? [{ q, line, top: peakOf(line) }] : []; });
  const max = Math.max(0, ...l.map((x) => Math.abs(x.top.v))), out: Diagram = { pos: [], neg: [], edge: [], labels: [], max }; if (!(max > 1e-6)) return out; const s = (size * 0.075) / max, put = (a: number[], ...v: Vec3[]) => { for (const p of v) a.push(p.x, p.y, p.z); };
  for (const { q, line } of l) {
    const F = localFrame(q), at = (i: number, v: number) => add(add(q.start, scale(F.ex, line.x[i]!)), scale(F.v, v * s));
    for (const side of combo ? [line.hi] : [line.hi, line.lo]) for (let i = 1; i < line.x.length; i++) {
      const a = side[i - 1]!, b = side[i]!; if (line.x[i]! - line.x[i - 1]! < 1e-6) { put(out.edge, at(i - 1, a), at(i, b)); continue; }
      if (Math.max(Math.abs(a), Math.abs(b)) < max * 1e-3) continue; put(out.edge, at(i - 1, a), at(i, b));
      // מעבר דרך אפס: שני משולשים, כל אחד בצבע שלו
      if (a * b < 0) { const t = a / (a - b), p0 = add(add(q.start, scale(F.ex, line.x[i - 1]! + t * (line.x[i]! - line.x[i - 1]!))), scale(F.v, 0)); put(a > 0 ? out.pos : out.neg, at(i - 1, 0), at(i - 1, a), p0); put(b > 0 ? out.pos : out.neg, p0, at(i, b), at(i, 0)); }
      else put(a + b > 0 ? out.pos : out.neg, at(i - 1, 0), at(i - 1, a), at(i, b), at(i - 1, 0), at(i, b), at(i, 0));
    }
  }
  // ערכים: הקובע בכל תפקיד, או בכל אלמנט שנבחר
  const named = new Set<string>(); for (const { q, line, top } of [...l].sort((a, b) => Math.abs(b.top.v) - Math.abs(a.top.v))) {
    const key = some.size ? q.id : q.role!; if (named.has(key) || named.size > 7 || Math.abs(top.v) < max * 0.02) continue; named.add(key); const F = localFrame(q); out.labels.push({ id: q.id, p: add(add(q.start, scale(F.ex, line.x[top.i]!)), scale(F.v, top.v * s)), t: `${top.v.toFixed(Math.abs(top.v) < 10 ? 1 : 0)}` });
  }
  return out;
}
