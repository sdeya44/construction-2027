import { describe, expect, it } from 'vitest';
import { derive } from '../../src/connect/engine';
import { partScene, shorten } from '../../src/app/view/part';
import { proj } from '../results';
import { dot, norm, sub } from '../../src/core/vec';

describe('קיצור האלמנט בחלונית', () => {
  it('אזורי החיבור נשארים בקנה מידה והאורך מגיע ליעד', () => { const s = shorten(6000, [[0, 300], [2900, 3100], [5700, 6000]], 1400); expect(s.cut).toBe(true); expect(s.map(300)).toBeCloseTo(300); expect(s.map(3100) - s.map(2900)).toBeCloseTo(200); expect(s.map(6000) - s.map(5700)).toBeCloseTo(300); expect(s.map(6000)).toBeCloseTo(1400); expect(s.breaks).toHaveLength(2); });
  it('אלמנט קצר לא משתנה', () => { const s = shorten(900, [[0, 200], [700, 900]], 1400); expect(s.cut).toBe(false); expect(s.map(450)).toBeCloseTo(450); });
  it('נשאר עולה, גם מחוץ לקצוות', () => { const s = shorten(8000, [[-50, 400], [300, 700], [7800, 8100]], 1000); let last = -Infinity; for (let x = -200; x <= 8200; x += 50) { expect(s.map(x)).toBeGreaterThan(last); last = s.map(x); } });
});
describe('החלק שבחלונית', () => {
  const m = derive(proj('shed')), js = [...m.joints.values()], of = (id: string) => js.filter((j) => j.site.sec.id === id || j.site.main?.id === id || j.site.sec2?.id === id);
  it('כל סוגי האלמנטים: האלמנט, החלקים והשכנים, וכל המספרים תקינים', () => { for (const role of new Set(m.elems.map((e) => e.role))) { const e = m.elems.find((q) => q.role === role)!, l = of(e.id), s = partScene(m, e.id, l)!; expect(s.bodies.filter((b) => b.kind === 'self')).toHaveLength(1); if (l.length) expect(s.bodies.length).toBeGreaterThan(1); for (const b of s.bodies) expect(b.tris.every(Number.isFinite)).toBe(true); expect(s.joints.every((j) => l.some((q) => q.id === j.id))).toBe(true); } });
  it('אלמנט ארוך מקוצר, והשכנים נחתכים', () => { const e = m.elems.find((q) => q.role === 'rafter')!, s = partScene(m, e.id, of(e.id))!, d = norm(sub(e.b, e.a)), L = dot(sub(e.b, e.a), d); expect(s.cut).toBe(true); expect(dot(sub(s.ends[1], s.ends[0]), d)).toBeLessThan(L * 0.7); for (const b of s.bodies) { const x = [...b.tris]; for (const k of [0, 1, 2]) { const a = x.filter((_, i) => i % 3 === k); expect(Math.max(...a) - Math.min(...a)).toBeLessThan(5000); } } });
  it('צומת בודד: בלי קיצור ועם חלקי המחבר', () => { const j = js.find((q) => q.b?.parts.length)!, s = partScene(m, null, [j])!; expect(s.cut).toBe(false); expect(s.bodies.some((b) => b.kind === 'part' && b.joint === j.id)).toBe(true); });
});
