import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { derive } from '../src/connect/engine';
import { proj, withValues } from './results';

/** גג אגדים מתחילתו ועד סופו: A61 */
const make = (x: object = {}, phi: number | null = 0) => { const q = proj('truss'), o = q.objects[0]!, p = { ...q, objects: [{ ...o, params: { ...o.params, ...x } }], basis: withValues(q.basis, { phi }) }, m = derive(p); return { p, m, ...buildAnalysisModel(p, m) }; };
const errors = (m: ReturnType<typeof derive>) => m.issues.filter((i) => i.severity === 'error' && ['CLASH', 'GEOMETRY', 'JOINT', 'TRUSS_WEB'].includes(i.code)).map((i) => i.message);

describe.each([['חגורה אחת', {}], ['חגורה כפולה', { chordKind: 'twin' }], ['חגורה כפולה, וורן', { chordKind: 'twin', pattern: 'warren' }]])('גג אגדים, %s', (_, x) => {
  const { m, model, problems } = make(x);
  it('נבנה בלי התנגשויות, ולכל צומת יש מחבר והתנהגות', () => {
    expect(errors(m)).toEqual([]); expect(problems).toEqual([]);
    expect([...m.joints.values()].filter((j) => !j.type || j.error || (j.family !== 'cross' && j.fixity === null)).map((j) => j.id)).toEqual([]);
  });
  it('הרוח היא של גג פתוח דו-שיפועי', () => {
    expect(model.noWind).toEqual([]); const s = model.shapes[0]!; expect(s.canopy?.kind).toBe('duo'); expect(model.combos!.some((c) => Object.keys(c.factors).some((k) => k.startsWith('WY')))).toBe(true);
  });
  it('קצה החגורה בעמוד משוחרר במישור המסבך בלבד', () => {
    const chord = model.elements.filter((e) => e.role === 'chord'), rel = new Set(chord.flatMap((e) => [e.relI, e.relJ])); expect([...rel].sort()).toEqual(['', 'My']);
    expect(chord.filter((e) => e.relI || e.relJ)).toHaveLength(16);
  });
  it('כוח הייצוב של 5.3.3 פועל בכל חגורה, עליונה ותחתונה', () => {
    const l = model.stays.filter((s) => s.role === 'chord'); expect(l).toHaveLength(8); expect(l.every((s) => s.m === 2 && s.L > 17000)).toBe(true); expect(l.every((s) => s.pts.length >= 3)).toBe(true);
  });
});

describe('גג אגדים, פרטים', () => {
  it('בלי מקדם חסימה אין רוח, ויש הסבר', () => { expect(make({}, null).model.noWind.length).toBe(1); });
  it('מוט המסבך בחגורה כפולה מחזיק אותה מפני פיתול, ומשוחרר רק במישור', () => {
    const w = make({ chordKind: 'twin' }).model.elements.filter((e) => e.role === 'web'); expect(w.every((e) => e.relI.length === 2 || e.relJ.length === 2)).toBe(true); expect(w.some((e) => e.relI === 'My,Mz')).toBe(false);
  });
  it('בחגורה כפולה ריתוך ההמשך מחבר כל פרופיל להמשך שלו', () => {
    const { m } = make({ chordKind: 'twin' }); for (const j of m.joints.values()) if (j.family === 'splice') { expect(j.type!.key).toBe('miter'); const w = j.b!.welds; expect(w).toHaveLength(2); expect(new Set(w.flatMap((q) => q.between)).size).toBe(4); }
  });
  it('קובץ קודם, בלי הפרמטרים החדשים, נשאר בלי הקשירות שנוספו', () => {
    const p = proj('truss'), o = p.objects[0]!, { roofBr: _a, lowBr: _b, wallEnds: _c, tieAt: _d, strut: _e, chordKind: _f, chordU: _g, batten: _h, ...old } = o.params; const ids = (q: typeof p) => derive(q).elems.filter((e) => e.role === 'brace' || e.role === 'beam').map((e) => e.id);
    const a = ids({ ...p, objects: [{ ...o, params: old }] }); expect(a.some((i) => /\/R[TB]|\/BW\dL/.test(i))).toBe(false); expect(ids(p).some((i) => /\/RT/.test(i))).toBe(true);
  });
});
