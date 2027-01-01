import { describe, expect, it } from 'vitest';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { buildAnalysisModel } from '../src/analysis/model';
import { P } from '../src/connect/conntype';
import { derive } from '../src/connect/engine';
import type { Project } from '../src/model/types';
import { newProject } from '../src/model/defaults';
import { defaultParams, generatorOf } from '../src/structures';

const shed = (f: Partial<Project> = {}, par = {}): Project => { const g = generatorOf('shed'); return { ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: g.name, origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(g), ...par } }], ...f }; };
const KNEE = 'S1/F2.RL0:a';
describe('ממצא ביקורת F-01: הקשיחות של הברך והרכס באנליזה', () => {
  const p = shed(), m = derive(p), M = buildAnalysisModel(p, m).model, j = m.joints.get(KNEE)!;
  it('חושבה מהפרט, נכנסה כקטע קצר עם EI=S·l בין ציר העמוד לפאה שלו', () => {
    expect(j.fixity).toEqual({ sj: j.stiff!.sj }); expect(j.stiff!.cls).toBe('rigid'); const e = M.elements.find((x) => x.member === 'S1/F2.RL0' && x.x0 === 0)!, l = e.x1 - e.x0; expect(l).toBeCloseTo(275, 0);
    expect((M.sections[e.profile]!.Iy * 210000) / l / (j.stiff!.sj * 1e6)).toBeCloseTo(1, 6); expect(M.sections[e.profile]!.Iz).toBe(M.sections[e.profile.split('~')[0]!]!.Iz);
    const top = M.elements.filter((x) => x.member === 'S1/F2.RL0').pop()!; expect((M.sections[top.profile]!.Iy * 210000) / 200).toBeCloseTo(2 * m.joints.get('S1/F2.RL0:b~S1/F2.RR0:b')!.stiff!.sj * 1e6, -3);
  });
  it('הברך במודל: החתך המורכב, עומק שיורד עד הקצה, בלי לשנות את הציר החלש. בחיבור פרקי אינה נספרת', () => {
    const l = M.elements.filter((x) => x.member === 'S1/F2.RL0' && x.profile.includes('~h')), q = j.type!.haunch!(j.site, new P(j.params))!, B = M.sections['IPE450']!; expect(l[0]!.x0).toBeCloseTo(q.x0, 0); expect(l[l.length - 1]!.x1).toBeCloseTo(q.x1, 0);
    const I = l.map((x) => M.sections[x.profile]!.Iy); expect(I).toEqual([...I].sort((a, b) => b - a)); expect(I[0]! / B.Iy).toBeGreaterThan(3); expect(I[0]! / B.Iy).toBeLessThan(7); expect(I[I.length - 1]!).toBeGreaterThan(B.Iy); for (const x of l) { expect(M.sections[x.profile]!.Iz).toBe(B.Iz); expect(M.sections[x.profile]!.It).toBe(B.It); }
    const r = M.elements.filter((x) => x.member === 'S1/F2.RR0' && x.profile.includes('~h')); expect(r.length).toBe(l.length);
    const pin = shed({ fixity: { [KNEE]: 'pinned' } }), N = buildAnalysisModel(pin, derive(pin)).model; expect(N.elements.some((x) => x.member === 'S1/F2.RL0' && x.profile.includes('~h'))).toBe(false);
  });
  it('שינוי של הפרט משנה את הקשיחות ואת חתימת המודל: כוחות קודמים אינם תקפים', () => { const q = derive({ ...p, joints: { [KNEE]: { type: 'haunch', params: { ...j.params, t: 15 } } } }); expect(q.joints.get(KNEE)!.stiff!.sj).toBeLessThan(j.stiff!.sj); expect(q.analysisKey).not.toBe(m.analysisKey); });
  it('קביעה של המתכנן גוברת. בסיס עם קשיחות מקובל, ומחבר שאין לו קפיץ נעצר', () => {
    const r = shed({ fixity: { [KNEE]: 'rigid' } }), R = buildAnalysisModel(r, derive(r)).model; expect(R.elements.find((x) => x.member === 'S1/F2.RL0' && x.x0 === 0)!.profile).toBe('IPE450');
    const b = shed({ fixity: { 'S1/F2.C0:a': { sj: 20000 } } }), B = buildAnalysisModel(b, derive(b)); expect(B.problems).toEqual([]); const e = B.model.elements.find((x) => x.member === 'S1/F2.C0')!; expect(e.relI).toBe('Mz'); expect(B.model.supports.find((s) => s.joint === 'S1/F2.C0:a')!.fix).toEqual([1, 1, 1, 1, 1, 1]);
    const seat = [...m.joints.values()].find((x) => x.family === 'seat')!.id, x = shed({ fixity: { [seat]: { sj: 5 } } }); expect(buildAnalysisModel(x, derive(x)).problems.join()).toMatch(/חצי-קשיחים/);
  });
  it('סככת ברירת המחדל למנוע (engine/tests/knee.json)', () => { const f = 'engine/tests/knee.json', t = JSON.stringify(M); if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, t); expect(JSON.parse(t)).toEqual(JSON.parse(readFileSync(f, 'utf8'))); });
});
