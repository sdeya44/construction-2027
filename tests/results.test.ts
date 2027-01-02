import { describe, expect, it } from 'vitest';
import { bandOf, diagramOf, lineOf, memberBand, OPEN, peakOf } from '../src/app/results';
import type { Member } from '../src/model/types';

const rep = (id: string, kind: 'uls' | 'sls', o = {}) => ({ id, kind, text: '', ok: true, d: 0, drift: 0, slack: 0, amp: 1, ...o });
const row = (...my: number[]) => my.flatMap((v) => [10 * Math.sign(v || 1), 0, v / 2, 0, v, 0]);
const f = { members: { a: { x: [0, 1000, 2000], f: { U1: row(-4, 2, 6), U2: row(1, -8, 3), S1: row(99, 99, 99), U3: row(77, 77, 77), U4: row(88, 88, 88) } } }, report: { combos: [rep('U1', 'uls'), rep('U2', 'uls'), rep('S1', 'sls'), rep('U3', 'uls', { ok: false }), rep('U4', 'uls', { only: 'purlin' })] } } as never;
const mem = (id: string, role: string) => ({ id, role, start: { x: 0, y: 0, z: 0 }, end: { x: 2000, y: 0, z: 0 }, refUp: { x: 0, y: 0, z: 1 }, rollDeg: 0 }) as unknown as Member;

describe('תוצאות על המודל', () => {
  it('הגבול 100% עדיין עומד, ומעליו לא', () => { expect(bandOf(1).k).toBe('b3'); expect(bandOf(1.001).k).toBe('b4'); expect(bandOf(Infinity).k).toBe('b4'); expect(bandOf(0).k).toBe('b0'); });
  it('המעטפת היא מצירופי ההרס שהושלמו בלבד', () => { const l = lineOf(f, 'a', 'M', null)!; expect(l.hi).toEqual([1, 2, 6]); expect(l.lo).toEqual([-4, -8, 3]); expect(peakOf(l)).toEqual({ v: -8, i: 1, by: 'U2' }); });
  it('צירוף יחיד, כולל צירוף שירות', () => { expect(lineOf(f, 'a', 'M', 'S1')!.hi).toEqual([99, 99, 99]); expect(lineOf(f, 'a', 'M', 'אין')).toBeNull(); expect(lineOf(f, 'ב', 'M', null)).toBeNull(); });
  it('כשל אינו מוצג בצבע של עומד גם כשהניצול נמוך, ובלי מסקנה נבדל ממי שלא נבדק', () => {
    const s = new Map([['a', { util: 0.4, state: 'fail' as const }], ['b', { util: 0.4, state: 'open' as const }]]), m = { joints: new Map([['j', { report: { status: 'none', maxUtil: 0.2 } }]]) } as never;
    expect(memberBand(s, m, { id: 'a', role: 'column' })!.k).toBe('b4'); expect(memberBand(s, m, { id: 'b', role: 'column' })).toBe(OPEN); expect(memberBand(s, m, { id: 'c', role: 'column' })).toBeNull(); expect(memberBand(s, m, { id: 'p', connId: 'j' })).toBe(OPEN);
  });
  it('המהלך מתפצל באפס, והערך שמסומן הוא הגדול ביותר', () => {
    const d = diagramOf({ members: [mem('a', 'rafter')] }, f, 'M', 'U1', [], 1000), z = (l: number[]) => l.filter((_, i) => i % 3 === 2); expect(d.max).toBe(6); expect(d.labels.map((x) => x.t)).toEqual(['6.0']);
    // ערך חיובי מצויר לצד גב החתך, שלילי לצד השני, ואף משולש אינו חוצה את הציר
    expect(Math.min(...z(d.pos))).toBeGreaterThanOrEqual(-1e-9); expect(Math.max(...z(d.neg))).toBeLessThanOrEqual(1e-9); expect(Math.max(...z(d.pos))).toBeCloseTo(75); expect(Math.min(...z(d.neg))).toBeCloseTo(-50);
  });
  it('בלי בחירה מצוירות המסגרות בלבד, ועם בחירה גם פטה', () => { const m = { members: [mem('a', 'purlin')] }; expect(diagramOf(m, f, 'M', null, [], 1000).labels).toHaveLength(0); expect(diagramOf(m, f, 'M', null, ['a'], 1000).labels).toHaveLength(1); });
});
