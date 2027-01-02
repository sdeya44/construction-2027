import { describe, expect, it } from 'vitest';
import { compVars, surfaces } from '../src/connect/comps';
import { derive } from '../src/connect/engine';
import { anchor, coords, freeId, moved, newComp, pointOf, surfAt, type PutKind } from '../src/connect/place';
import { evalExpr } from '../src/core/expr';
import { add, scale } from '../src/core/vec';
import { newProject } from '../src/model/defaults';
import type { ConnChoice, Project } from '../src/model/types';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const at = (col: string, beam: string, c: ConnChoice) => { const p: Project = newProject(); p.elements = [{ id: 'C', role: 'column', profile: col, a: v(0, 0, 0), b: v(0, 0, 4000) }, { id: 'B', role: 'beam', profile: beam, a: v(0, 0, 3000), b: v(5000, 0, 3000) }]; p.joints = { 'B:a': c }; return derive(p).joints.get('B:a')!; };
const free: ConnChoice = { type: 'custom', params: { gap: 10 } };

describe('הנחת חלק בלחיצה', () => {
  it('נקודה על משטח חוזרת לאותן קואורדינטות, ורק למשטח שפונה למתבונן', () => {
    const j = at('HEB300', 'IPE300', free);
    for (const s of surfaces(j.b!)) { if (!s.part) continue; const p = pointOf(s, 40, -20), t = surfAt(j, s.part, p, scale(s.n, -1)); expect(t, s.key).not.toBeNull(); const q = coords(t!, p); if (t!.key === s.key) { expect(q.x).toBeCloseTo(40); expect(q.y).toBeCloseTo(-20); } expect(surfAt(j, s.part, p, s.n)?.key).not.toBe(s.key); }
    const near = surfaces(j.b!).find((s) => s.key === 'main.near')!; expect(surfAt(j, near.part!, add(near.o, scale(near.n, 30)), scale(near.n, -1))).toBeNull();
  });
  it('כל חלק שמניחים על פאת העמוד נבנה בלי שגיאה', () => {
    for (const kind of ['stand', 'flat', 'rib', 'angle', 'stiff'] as PutKind[]) { const j = at('HEB300', 'IPE300', free), s = surfaces(j.b!).find((x) => x.key === 'main.near')!, q = newComp(kind, freeId(kind, j, free), j, free, s, 200, 3), r = at('HEB300', 'IPE300', { ...free, comps: [q] }); expect(r.b?.compErrors ?? {}, kind).toEqual({}); expect(r.b!.parts.length, kind).toBeGreaterThan(0); }
  });
  it('ברגים שמניחים על פלטה ניצבת נשארים בה', () => {
    const j0 = at('HEB300', 'IPE300', free), s0 = surfaces(j0.b!).find((x) => x.key === 'main.near')!, p = { ...newComp('stand', 'P1', j0, free, s0, 0, 0), y: 'tw/2+5', h: 'gap+100' } as ReturnType<typeof newComp>, c = { ...free, comps: [p] }, j = at('HEB300', 'IPE300', c), s = surfaces(j.b!).find((x) => x.key === 'P1+')!;
    const k = newComp('bolts', freeId('bolts', j, c), j, c, s, 0, 62), r = at('HEB300', 'IPE300', { ...c, comps: [p, k] }); expect(r.b!.compErrors ?? {}).toEqual({}); expect(r.b!.bolts?.length ?? r.b!.parts.filter((x) => x.kind === 'bolt').length).toBeGreaterThan(0); expect(k).toMatchObject({ y: 'P1.h-50' });
  });
});

describe('מיקום שמתאים את עצמו', () => {
  const vars = { h: 300, b: 150, mb: 300, mh: 300 }, val = (x: number | string, q = vars) => (typeof x === 'number' ? x : evalExpr(x, q));
  it('ליד המרכז נשאר במרכז, ליד הקצה נמדד מהקצה', () => {
    expect(anchor('main.near', 'x', 4, vars)).toBe(0); expect(anchor('main.near', 'x', 42, vars)).toBe(40);
    for (const x of [130, -130, 150, 175, -175]) { const a = anchor('main.near', 'x', x, vars); expect(typeof a).toBe('string'); expect(val(a)).toBe(x); expect(Math.abs(val(a, { ...vars, h: 400 }))).toBe(Math.abs(x) + 50); }
  });
  it('לאורך האלמנט אין קצה להיצמד אליו', () => { expect(anchor('sec.top', 'x', 812, vars)).toBe(810); });
  it('ערך שהוקלד נשמר כמו שהוא', () => { expect(val(anchor('main.near', 'x', 131.5, vars, [], true))).toBe(131.5); expect(anchor('main.near', 'x', 3, vars, [], true)).toBe(3); });
  it('פרט שנבנה על IPE300 יושב באותו מקום יחסי על IPE400', () => {
    const j = at('HEB300', 'IPE300', free), s = surfaces(j.b!).find((x) => x.key === 'main.near')!, q = newComp('rib', 'R1', j, free, s, 160, 0), big = at('HEB300', 'IPE400', { ...free, comps: [q] }), V = compVars(big.site, big.params, big.choice ?? undefined);
    expect(evalExpr((q as { x: string }).x, V)).toBe(210); expect(big.b!.compErrors ?? {}).toEqual({});
    expect(evalExpr((moved(q, -120, 0, V) as { x: string }).x, V)).toBe(-120);
  });
});
