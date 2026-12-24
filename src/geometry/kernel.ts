import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import type { Member } from '../model/types';
import { add, cross, dot, len, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from './frame';
import { memberSolid, slotsRegisteredOf } from './solid';

/*
 * חיתוך גופים בספריית Manifold (Apache-2.0). זה הקובץ היחיד שמכיר אותה.
 * הספרייה נטענת פעם אחת לפני הפעלת התוכנה. בלעדיה אין בדיקת התנגשות, וכל קריאה נכשלת במפורש.
 */
let K: ManifoldToplevel | null = null;
export async function loadKernel(wasm: ArrayBuffer | Uint8Array): Promise<void> { if (K) return; const k = await Module({ wasmBinary: wasm } as never); k.setup(); K = k; }
export const kernelReady = (): boolean => !!K;

/** איחוד קודקודים קרובים, כדי שהמעטפת תהיה סגורה */
const SNAP = 1e-3;
interface Body { m: Manifold; at: Vec3 }
/** גוף שהאלמנט שלו נזרק משתחרר גם מזיכרון הספרייה */
const drop = new FinalizationRegistry<Manifold>((m) => m.delete());
const plain = new WeakMap<Member, Body>(), slotted = new WeakMap<Member, { key: string; b: Body }>();
/** החריצים של האלמנט כטקסט. הם נרשמים בנפרד ממנו, ולכן אותו אלמנט יכול לקבל חריץ אחר. */
export const slotKey = (q: Member): string => { const s = slotsRegisteredOf(q); return s?.length ? JSON.stringify(s) : ''; };
/** הגוף של האלמנט אחרי חיתוכים, קיטומים וחריצים, בקואורדינטות יחסיות לתחילתו. קדחים אינם נחתכים. */
function body(q: Member): Body {
  const key = slotKey(q), base = plain.get(q) ?? make(q); plain.set(q, base); if (!key) return base;
  const old = slotted.get(q); if (old?.key === key) return old.b;
  const f = localFrame(q); let m = base.m;
  for (const s of slotsRegisteredOf(q)!) {
    // תיבה ברוחב החריץ, מעומק החריץ ועד מעבר לקצה
    const r = sub(s.p, q.start), out = dot(r, f.ex) < f.length / 2 ? -1 : 1, W = cross(f.ex, s.nrm), far = 1e4, L = s.L + far, c = add(add(r, scale(f.ex, out * (far - s.L) / 2)), { x: 0, y: 0, z: 0 });
    const box = K!.Manifold.cube([L, far, s.w], true), put = box.transform([f.ex.x, f.ex.y, f.ex.z, 0, W.x, W.y, W.z, 0, s.nrm.x, s.nrm.y, s.nrm.z, 0, c.x, c.y, c.z, 1]), n = m.subtract(put);
    box.delete(); put.delete(); if (m !== base.m) m.delete(); m = n;
  }
  const b = { m, at: q.start }; drop.register(q, m); slotted.set(q, { key, b }); return b;
}
function make(q: Member): Body { if (!K) throw new Error('ספריית הגופים לא נטענה');
  const t = memberSolid(q, []).tris, at = q.start, ids = new Map<string, number>(), v: number[] = [], f: number[] = [];
  let vol = 0;
  for (let i = 0; i < t.length; i += 9) {
    const id = [0, 3, 6].map((k) => { const p = [t[i + k]! - at.x, t[i + k + 1]! - at.y, t[i + k + 2]! - at.z], s = p.map((x) => Math.round(x / SNAP)).join(); let n = ids.get(s); if (n === undefined) { n = v.length / 3; ids.set(s, n); v.push(...p); } return n; });
    if (id[0] === id[1] || id[1] === id[2] || id[0] === id[2]) continue; f.push(...id);
    const P = (n: number): Vec3 => ({ x: v[3 * n]!, y: v[3 * n + 1]!, z: v[3 * n + 2]! }); vol += dot(P(id[0]!), cross(P(id[1]!), P(id[2]!)));
  }
  if (vol < 0) for (let i = 0; i < f.length; i += 3) [f[i], f[i + 1]] = [f[i + 1]!, f[i]!];
  const m = new K.Manifold(new K.Mesh64({ numProp: 3, vertProperties: new Float64Array(v), triVerts: new Uint32Array(f) as never }) as never);
  if (m.status() !== 'NoError' || m.volume() < 1e-3) throw new Error(`הגוף של ${q.profile} אינו סגור: ${m.status()}`);
  drop.register(q, m); return { m, at };
}

export interface Overlap { /** רוחב החדירה בכיוון הצר שלה, מ"מ */ width: number; /** עובי ממוצע, 2V/A */ thick: number; volume: number }
/** כל גושי החומר המשותפים לשני אלמנטים. ריק: אין חומר משותף. */
export function overlaps(a: Member, b: Member): Overlap[] {
  const A = body(a), B = body(b), d = sub(B.at, A.at), moved = B.m.translate([d.x, d.y, d.z]), I = A.m.intersect(moved), out: Overlap[] = [];
  if (!I.isEmpty()) for (const c of I.decompose()) { const V = c.volume(); out.push({ width: width(c), thick: (2 * V) / Math.max(1e-9, c.surfaceArea()), volume: V }); c.delete(); }
  I.delete(); moved.delete(); return out;
}
/** הרוחב הקטן ביותר של הגוש, בכיווני הניצב לפאות שלו */
function width(c: Manifold): number {
  const g = c.getMesh(), n = g.numProp, v = g.vertProperties, t = g.triVerts, P = (i: number): Vec3 => ({ x: v[n * i]!, y: v[n * i + 1]!, z: v[n * i + 2]! }), seen = new Set<string>(); let w = Infinity;
  for (let i = 0; i < t.length; i += 3) {
    const a = P(t[i]!), k = cross(sub(P(t[i + 1]!), a), sub(P(t[i + 2]!), a)), l = len(k); if (l < 1e-6) continue;
    let q = [k.x / l, k.y / l, k.z / l]; const s = q.find((x) => Math.abs(x) > 1e-3)! < 0 ? -1 : 1; q = q.map((x) => x * s); const key = q.map((x) => Math.round(x * 100)).join(); if (seen.has(key)) continue; seen.add(key);
    let lo = Infinity, hi = -Infinity; for (let j = 0; j < v.length; j += n) { const x = v[j]! * q[0]! + v[j + 1]! * q[1]! + v[j + 2]! * q[2]!; if (x < lo) lo = x; if (x > hi) hi = x; } w = Math.min(w, hi - lo);
  }
  return w;
}
