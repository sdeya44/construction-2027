import { describe, expect, it } from 'vitest';
import { asked } from '../src/analysis/contract';
import { buildAnalysisModel } from '../src/analysis/model';
import { parabola, twinsOf } from '../src/checks/member/purlins';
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
describe('קשירה במפתח השני, תמיכות וקווי תלייה באולם גדול', () => {
  const big = { span: 30000, bays: Array(6).fill(7200), height: 6226, slope: 8.75, column: 'HEA500', rafter: 'IPE600', purlin: 'Z300350', purlinStep: 1700, girt: 'Z300300', girtStep: 1400, girtTop: true, post: 'HEA240', eave: 'HEA160', strut: 'HEA180', braced: 'second', fly: 1, flyCol: 1, flyP: 'L70x9', hangP: 'L60x8', tiers: 2, lines: 2 };
  const m = derive(shed(big)), ids = (q: typeof m, k: RegExp) => q.elems.filter((e) => k.test(e.id)).map((e) => e.id);
  it('האלכסונים במפתח השני מכל קצה, ומוט לחיצה בגג מעביר אליהם את הרוח מהחזית', () => {
    expect(new Set(ids(m, /\/BW/).map((i) => i.split('.')[1]))).toEqual(new Set(['1', '4'])); expect(new Set(ids(m, /\/BR[LR]0?/).map((i) => i.split('.')[1]))).toEqual(new Set(['1', '4']));
    expect(new Set(ids(m, /\/STL/).map((i) => i.split('.')[2]))).toEqual(new Set(['0', '1', '4', '5']));
  });
  it('אין התנגשות: התמיכות לא נכנסות לברך, והתלייה עוקפת אותן', () => {
    expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    const taller = derive(shed({ ...big, girt: 'Z260x67x24x3', girtStep: 1900 })); expect(taller.issues.filter((i) => i.code === 'CLASH').map((i) => i.message)).toEqual([]);
  }, 60000);
  it('עמודי החזית: התמיכה היא בחירה נפרדת', () => { expect(ids(m, /\/FP/).length).toBeGreaterThan(0); const n = derive(shed({ ...big, flyPost: 'no' })); expect(ids(n, /\/FP/)).toEqual([]); expect(ids(n, /\/FC/).length).toBe(ids(m, /\/FC/).length); }, 60000);
  it('מוט לחיצה גבוה בקיר מתרחק ממוט התמיכה של העמוד. עד 180 מ"מ המקום לא השתנה', () => {
    const run = (strut: string) => { const m = derive(shed({ ...big, strut })), bs = m.elems.filter((e) => e.id.includes('/BS')); return { z: bs[0]!.a.z, hits: m.issues.filter((i) => i.code === 'CLASH' && bs.some((e) => i.message.includes(e.profile)) && i.message.includes('תמיכה')) }; };
    const a = run('HEA180'), b = run('HEB180'), c = run('HEB200'); expect(b.z).toBe(a.z); expect(a.z - c.z).toBeCloseTo(10, 3); expect(c.hits).toEqual([]);
  });
});
describe('הצירוף המקביל ללחץ המקומי', () => {
  const W = 'רוח X−, סימני גג +−, לחץ פנימי -0.3', L = 'רוח X−, לחץ מקומי לפי השטח העמוס, סימני גג +−, לחץ פנימי -0.3', c = (id: string, text: string, kind = 'uls') => ({ id, kind, text });
  const t = twinsOf([c('U2X+', '1.35G + 1.5 שלג. סטיית עמודים X+'), c('U2kX+', '1.35G + 1.5 שלג. כוחות בקווי הקשירה של הפטות'), c('U44', `1.35G + 1.5S + 0.9W. ${W}. סטיית עמודים X−`), c('U43', `1.35G + 1.5W + 0.75S. ${W}. סטיית עמודים X−`), c('U104', `1.35G + 1.5S + 0.9W. ${L}, לפטות בלבד`), c('U44k', `1.35G + 1.5S + 0.9W. ${W}. כוחות בקווי הקשירה של הפטות`), c('S9', `G + W. ${W}`, 'sls')]);
  it('אותם מקדמים ואותו מצב רוח בלבד', () => { expect(t.get('U104')).toEqual(['U44', 'U104', 'U44k']); expect(t.get('U43')).toEqual(['U43']); expect(t.get('U2X+')).toEqual(['U2X+', 'U2kX+']); expect(t.has('S9')).toBe(false); expect(twinsOf(undefined).size).toBe(0); });
});
describe('העומס על הפטה מתוך המומנטים', () => {
  const at = (x: number, My: number) => ({ x, N: 0, Vy: 0, Vz: 0, Mx: 0, My: My * 1e6, Mz: 0 });
  it('רכיב רגיל נותן את העומס, ורכיב של מילימטרים אינו נותן עומס מדומה', () => { expect(parabola([at(690, -1.874), at(1110, -3.793), at(1530, -5.286)]).q).toBeCloseTo(2.41, 1); expect(parabola([at(6510, 10.103), at(6519, 10.183), at(6528, 10.265)])).toEqual({ q: 0, peak: null }); });
});
