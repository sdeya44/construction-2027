import { describe, expect, it } from 'vitest';
import { asked } from '../src/analysis/contract';
import { buildAnalysisModel } from '../src/analysis/model';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';

const shed = (f: object = {}): Project => ({ ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: 's', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf('shed')), ...f } }] });
/** החיפוי אינו מייצב. הכוח של 5.3.3 נכנס לקשירה מפלדה */
describe('קשירת קיר בקומות', () => {
  const p = shed({ tiers: 2, flyCol: 1 }), m = derive(p), el = (k: RegExp) => m.elems.filter((e) => k.test(e.id));
  it('מוט לחיצה בכל מפתח ובשני הקירות, מתחת לפטת קיר, כדי שמוט התמיכה לאגף יעבור', () => {
    const s = el(/\/BS/); expect(s.length).toBe(8); const g = new Set(el(/\/W0\./).map((e) => Math.round(e.a.z)));
    for (const e of s) { expect(e.a.z).toBe(e.b.z); expect(g.has(Math.round(e.a.z) + 170)).toBe(true); } expect(new Set(s.map((e) => e.a.x))).toEqual(new Set([0, 18000]));
  });
  it('שתי קומות של אלכסונים, משני צדי המוט', () => {
    const z = el(/\/BS/)[0]!.a.z, x = el(/\/BW0\.0/); expect(x.length).toBe(4);
    const mid = (e: (typeof x)[0]) => (e.a.z + e.b.z) / 2; expect(x.filter((e) => mid(e) < z).length).toBe(2); expect(x.filter((e) => Math.min(e.a.z, e.b.z) > z).length).toBe(2);
  });
  it('כל החיבורים של הקשירה נבנים', () => { const j = [...m.joints.values()].filter((q) => /\/B[SW]/.test(q.id)); expect(j.length).toBeGreaterThan(40); for (const q of j) { expect(q.type, q.id).toBeTruthy(); expect(q.error, q.id).toBeFalsy(); expect(q.problems, q.id).toEqual([]); } });
  it('פרויקט בלי ההגדרה לא השתנה', () => { const { tiers: _, ...old } = defaultParams(generatorOf('shed')) as Record<string, never>; const a = derive({ ...shed(), objects: [{ ...shed().objects[0]!, params: old }] }); expect(a.elems.some((e) => /\/BS/.test(e.id))).toBe(false); expect(a.elems.filter((e) => /\/BW0\.0/.test(e.id)).length).toBe(2); });
});
describe('קווי הקשירה של הפטות בשלד', () => {
  it('אילו צירופים נדרשים להם', () => { expect([asked(undefined, 'line'), asked('line', 'line'), asked('purlin', 'line')]).toEqual([false, true, false]); expect([asked(undefined, 'line', true), asked('line', 'line', true), asked('purlin', 'line', true)]).toEqual([true, true, false]); expect(asked('line', 'column', true)).toBe(false); });
  it('נספרים רק בהחלטה מפורשת, והחתימה משתנה', () => {
    const p = shed(), a = buildAnalysisModel(p, derive(p)).model; expect('tied' in a).toBe(false);
    const q: Project = { ...p, basis: { ...p.basis, set: { ...p.basis.set, ties: { value: 'yes', source: 'החלטת המתכנן' } } } }, b = buildAnalysisModel(q, derive(q)).model; expect(b.tied!.length).toBeGreaterThan(50); expect(b.tied!.every((k) => /\/HR/.test(k))).toBe(true); expect(b.elements.some((e) => e.role === 'line' && !b.tied!.includes(e.member))).toBe(true); expect(b.inputKey).not.toBe(a.inputKey);
    const n = shed({ lines: 0 }); n.basis = q.basis; expect('tied' in buildAnalysisModel(n, derive(n)).model).toBe(false);
  });
});
