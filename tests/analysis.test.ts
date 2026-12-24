import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import * as A from '../src/app/actions';
import { get, load } from '../src/app/store';
import { derive } from '../src/connect/engine';
import { loadsKey, parseForces } from '../src/connect/forces';
import { parseProject } from '../src/app/files';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';

const proj = (gen: string, f: Partial<Project> = {}, rot = 0): Project => { const g = generatorOf(gen); return { ...newProject(), objects: [{ id: 'S1', gen, name: g.name, origin: { x: 0, y: 0, z: 0 }, rot, params: defaultParams(g) }], ...f }; };
const build = (p: Project) => { const m = derive(p); return { ...buildAnalysisModel(p, m), m }; };
const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); };

describe('מודל חישובי', () => {
  const b = build(proj('shed')), M = b.model;
  it('זהה למודל שמנועי האנליזה נבדקים עליו. אחרי שינוי מכוון מעדכנים את engine/tests/shed.json', () => {
    expect(b.problems).toEqual([]); expect(JSON.parse(JSON.stringify(M))).toEqual(JSON.parse(readFileSync('engine/tests/shed.json', 'utf8')));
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
    expect(build(proj('building')).problems.join()).toContain('רצפות'); expect(build(proj('truss')).problems.join()).toContain('בלי הגדרה');
    const p = proj('shed'), id = [...derive(p).joints.values()].find((j) => j.family === 'base')!.id; expect(build({ ...p, fixity: { [id]: { sj: 5000 } } }).problems.join()).toContain('חצי-קשיח');
  });
});

const forcesFor = (p: Project, extra: object = {}) => { const m = derive(p); return { format: 'k27-forces/1', units: { force: 'kN', moment: 'kNm' }, engine: { name: 'OpenSees', version: '3' }, modelKey: m.analysisKey, loadsKey: loadsKey(p), ends: [...m.joints.values()].filter((j) => j.family !== 'cross').map((j) => ({ joint: j.id, member: j.site.sec.id, combo: 'U1', N: 1, Vy: 0, Vz: 1, Mx: 0, My: 0, Mz: 0 })), ...extra }; };
const report = (status: string, ok = true) => ({ status, check: 'PyNite', reasons: ['סיבה'], facts: [], notes: [], combos: [{ id: 'U1', kind: 'uls', text: '', ok }] });
describe('קליטת כוחות', () => {
  const p = proj('shed');
  it('מקור העומסים אינו משנה חתימה, וערך כן', () => {
    const k = loadsKey(p), w = (a: Partial<Project['actions']>) => loadsKey({ actions: { ...p.actions, ...a } }); expect(w({ source: 'ת"י 414' })).toBe(k); for (const a of [{ dead: 0.2 }, { live: 1 }, { snow: 1 }, { vb: 31 }, { terrain: 'III' as const }, { wind: false }]) expect(w(a)).not.toBe(k); expect(w({ wind: false, vb: 31 })).toBe(w({ wind: false }));
  });
  it('שינוי עומס מוציא את הכוחות משימוש', () => {
    const q = { ...p, forces: { ...parseForces(JSON.stringify(forcesFor(p))), at: '' } }; expect(derive(q).forcesValid).toBe(true); const c = derive({ ...q, actions: { ...q.actions, vb: 40 } }); expect(c.forcesValid).toBe(false); expect(c.issues.find((i) => i.code === 'STALE_FORCES')?.message).toContain('העומסים השתנו');
  });
  it('הרצה שלא הושלמה אינה נקלטת, גם אם יש בה כוחות', () => { for (const r of [report('failed'), report('mismatch'), report('ok', false)]) expect(() => parseForces(JSON.stringify(forcesFor(p, { report: r })))).toThrow('לא הושלמה'); expect(() => parseForces(JSON.stringify(forcesFor(p, { report: {} })))).toThrow('אינו תקין'); });
  it('קליטה, סירוב לעומסים או מודל אחרים, ושמירה בקובץ', async () => {
    load(p); const f = JSON.stringify(forcesFor(p, { report: report('ok') })); A.importForces(f); await idle(); expect(get().m.forcesValid).toBe(true); const back = parseProject(JSON.stringify(get().p)); expect(back.forces?.report?.status).toBe('ok'); expect(derive(back).forcesValid).toBe(true);
    A.clearForces(); A.setAction('vb', 40); await idle(); expect(() => A.importForces(f)).toThrow('לעומסים אחרים'); A.setAction('vb', 30); A.setParam('S1', 'height', 7000); await idle(); expect(() => A.importForces(f)).toThrow('למודל אחר'); expect(get().p.forces).toBeNull();
  });
  it('קובץ קודם בלי עומסים מקבל ערכי התחלה', () => { const { actions: _, ...old } = p; expect(parseProject(JSON.stringify(old)).actions).toEqual(p.actions); });
});
