import { setValue, type Value } from '../src/basis';
import { newProject } from '../src/model/defaults';
import { withValues } from './results';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import * as A from '../src/app/actions';
import { get, load } from '../src/app/store';
import { derive } from '../src/connect/engine';
import { loadsKey, parseForces } from '../src/connect/forces';
import { parseProject } from '../src/app/files';
import type { Project } from '../src/model/types';
import { proj, resultsFor } from './results';

const build = (p: Project) => { const m = derive(p); return { ...buildAnalysisModel(p, m), m }; };
const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); };

describe('מודל חישובי', () => {
  const b = build(proj('shed')), M = b.model;
  it('זהה למודל שמנועי האנליזה נבדקים עליו. אחרי שינוי מכוון: UPDATE=1', () => {
    expect(b.problems).toEqual([]); if (process.env.UPDATE) writeFileSync('engine/tests/shed.json', JSON.stringify(M)); expect(JSON.parse(JSON.stringify(M))).toEqual(JSON.parse(readFileSync('engine/tests/shed.json', 'utf8')));
  });
  it('לכל מחבר נקראים כוחות, וכל ההפניות קיימות', () => {
    const N = new Set(Object.keys(M.nodes)), E = new Set([...M.elements, ...M.links].map((e) => e.id)); for (const e of [...M.elements, ...M.links]) expect(N.has(e.i) && N.has(e.j)).toBe(true);
    expect(M.ends.every((e) => E.has(e.link ?? e.element!))).toBe(true); expect(new Set(M.ends.map((e) => e.joint)).size).toBe([...b.m.joints.values()].filter((j) => j.family !== 'cross').length);
  });
  it('רצועות ההעמסה מכסות את כל שטח הגג', () => {
    const s = M.shapes[0]!, len = (a: number[], c: number[]) => Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!, a[2]! - c[2]!), area = M.areas.filter((a) => a.kind === 'roof').reduce((q, a) => q + a.width * len(a.from, a.to), 0), roof = (s.span * s.length) / Math.cos((s.slope * Math.PI) / 180);
    expect(area / roof).toBeGreaterThan(0.99); expect(area / roof).toBeLessThan(1.05);
  });
  it('סיבוב המבנה אינו משנה את העומסים', () => { const r = build(proj('shed', {}, 90)).model, w = (x: typeof M) => x.areas.map((a) => [a.element, a.side, a.width, ...a.from, ...a.to].map((q) => (typeof q === 'number' ? Math.round(q) : q)).join()).sort(); expect(w(r)).toEqual(w(M)); });
  it('מה שאינו נתמך עוצר את ההרצה', () => {
    const fl = build(proj('building')).model; expect(fl.shapes).toHaveLength(0); expect(fl.combos).toBeNull(); expect(fl.areas.some((a) => a.kind === 'floor')).toBe(true); const q = proj('truss'), o = q.objects[0]!; expect(build({ ...q, objects: [{ ...o, params: { ...o.params, tie: 'SHS100x4' } }] }).problems.join()).toContain('בלי הגדרה');
    const p = proj('shed'), id = [...derive(p).joints.values()].find((j) => j.family === 'seat')!.id; expect(build({ ...p, fixity: { [id]: { sj: 5000 } } }).problems.join()).toContain('חצי-קשיח');
  });
});

const report = (status: string, ok = true) => { const r = resultsFor(proj('shed')).report!; return { ...r, status, reasons: ['סיבה'], combos: r.combos.map((c, i) => ({ ...c, ok: i ? c.ok : ok })) }; };
const forcesFor = (p: Project, extra: object = {}) => ({ ...resultsFor(p), ...extra });
describe('קליטת כוחות', () => {
  const p = proj('shed');
  it('מקור העומסים אינו משנה חתימה, וערך כן', () => {
    const k = loadsKey(p), w = (a: Record<string, Value>) => loadsKey({ basis: withValues(p.basis, a) }); expect(loadsKey({ basis: setValue(p.basis, 'vb', 30, 'ת"י 414', '', '') })).toBe(k); for (const a of [{ dead: 0.2 } as Record<string, Value>, { live: 1 }, { snow: 1 }, { vb: 31 }, { terrain: 'III' }, { wind: false }]) expect(w(a)).not.toBe(k); expect(w({ wind: false, vb: 31 })).toBe(w({ wind: false }));
  });
  it('שינוי עומס מוציא את הכוחות משימוש', () => {
    const q = { ...p, forces: { ...parseForces(JSON.stringify(forcesFor(p))), at: '' } }; expect(derive(q).forcesValid).toBe(true); const c = derive({ ...q, basis: withValues(q.basis, { vb: 40 }) }); expect(c.forcesValid).toBe(false); expect(c.issues.find((i) => i.code === 'STALE_FORCES')?.message).toContain('העומסים השתנו');
  });
  it('הרצה שלא הושלמה אינה נקלטת, גם אם יש בה כוחות', () => { for (const r of [report('failed'), report('mismatch'), report('ok', false)]) expect(() => parseForces(JSON.stringify(forcesFor(p, { report: r })))).toThrow('לא הושלמה'); expect(() => parseForces(JSON.stringify(forcesFor(p, { report: {} })))).toThrow('אינו תקין'); });
  it('קליטה, סירוב לעומסים או מודל אחרים, ושמירה בקובץ', async () => {
    load(p); const f = JSON.stringify(forcesFor(p, { report: report('ok') })); A.importForces(f); await idle(); expect(get().m.forcesValid).toBe(true); const back = parseProject(JSON.stringify(get().p)); expect(back.forces?.report?.status).toBe('ok'); expect(derive(back).forcesValid).toBe(true);
    A.clearForces(); A.setBasis('vb', 40); await idle(); expect(() => A.importForces(f)).toThrow('לעומסים אחרים'); A.setBasis('vb', 30); A.setParam('S1', 'height', 7000); await idle(); expect(() => A.importForces(f)).toThrow('למודל אחר'); expect(get().p.forces).toBeNull();
  });
  it('קובץ בלי הגדרות הנדסיות מקבל את ערכי הקטלוג', () => { const { basis: _, ...old } = p; expect(parseProject(JSON.stringify(old)).basis).toEqual(newProject().basis); });
});
