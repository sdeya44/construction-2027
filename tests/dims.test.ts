import { describe, expect, it } from 'vitest';
import { fitsAt, RELATIONS, sample } from '../src/connect/arrange';
import { dimsOf } from '../src/connect/dims';
import { derive, type JointState } from '../src/connect/engine';

/** כל סוגי המחברים, כל אחד בצומת לדוגמה שלו */
const all = (): Map<string, JointState> => { const out = new Map<string, JointState>(); for (const r of RELATIONS) for (const pa of [r.pa, ...(r.a === 'brace' && r.b !== 'brace' ? ['CHS88.9x4'] : [])]) { const { local, id } = sample(r, pa, r.pb); if (!id) continue; for (const f of fitsAt(derive(local, true).joints.get(id)!.site)) if (!f.why && f.kind === 'type' && !out.has(f.key)) { const j = derive({ ...local, joints: { [id]: f.choice } }, true).joints.get(id)!; if (j.type) out.set(f.key, j); } } return out; };
const L = (d: { a: { x: number; y: number; z: number }; b: { x: number; y: number; z: number } }) => Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y, d.a.z - d.b.z);
describe('קווי מידה על המודל', () => {
  const js = all();
  it('אורך כל קו שווה לערך שהפרמטר קובע', () => { expect(js.size).toBeGreaterThan(20); for (const [k, j] of js) for (const d of dimsOf(j.type!, j.site, j.params)) expect(Math.abs(L(d) - Number(j.params[d.key])), `${k}.${d.key}`).toBeLessThan(0.6); });
  it('שינוי הפרמטר משנה את אותו קו', () => { const j = js.get('fin')!, g = (p: number) => dimsOf(j.type!, j.site, { ...j.params, p }).find((d) => d.key === 'p')!; expect(L(g(70))).toBeCloseTo(70); expect(L(g(85))).toBeCloseTo(85); });
  it('המידות העיקריות נמצאות: ברגים, קצה, חיתוך וברך', () => {
    const has = (k: string) => dimsOf(js.get(k)!.type!, js.get(k)!.site, js.get(k)!.params).map((d) => d.key).sort().join(' ');
    expect({ fin: has('fin'), haunch: has('haunch'), gussetBolt: has('gussetBolt'), gussetTongue: has('gussetTongue'), basePin: has('basePin') }).toEqual({ fin: 'e gap p t', haunch: 'bp g hH hL t', gussetBolt: 'e gap p t', gussetTongue: 'Lw e gap p t', basePin: 'cs ct dh emb g t' });
  });
});
