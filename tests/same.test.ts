import { describe, expect, it } from 'vitest';
import { candidatesFor, evaluate, evaluateAll, placesOf } from '../src/connect/design';
import { altId, altJob, runAlt } from '../src/connect/alternatives';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';

/** שתי מסגרות עם אותם פרופילים: הקצה נושא פחות מהאמצע */
const EDGE = 'S1/F0.RL0:a', MID = 'S1/F1.RL0:a';
const shed = (): Project => ({ ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf('shed')), bays: [6000, 6000] } }], loads: { [EDGE]: { V: 40, M: 90 }, [MID]: { V: 90, M: 230 } } });
const p = shed(), m = derive(p), j = m.joints.get(EDGE)!, c = candidatesFor(p, j, []).find((x) => x.key === 'endplate')!;
const at = (id: string, choice: typeof c.choice) => derive({ ...p, joints: { [id]: choice } }).joints.get(id)!.report!;
describe('פרט אחד לכל הצמתים הזהים', () => {
  it('השחזור: פרט שהותאם למסגרת הקצה נכשל במסגרת האמצע', () => { const [one] = placesOf(p, m.joints, EDGE, [], false), r = evaluate(one!.local, one!.j, c); expect(r.state).toBe('ok'); expect(at(EDGE, r.choice).status).toBe('partial'); expect(at(MID, r.choice).status).toBe('fail'); });
  it('ההתאמה לכל הצמתים עומדת בשניהם, והניצול הוא של הצומת הקובע', () => { const pl = placesOf(p, m.joints, EDGE, [MID], false); expect(pl.map((x) => x.j.id)).toEqual([EDGE, MID]); const r = evaluateAll(pl, c); expect(r.state).toBe('ok'); const a = at(EDGE, r.choice), b = at(MID, r.choice); expect([a.status, b.status]).toEqual(['partial', 'partial']); expect(r.util).toBeCloseTo(Math.max(a.maxUtil, b.maxUtil), 9); expect(r.at).toBe(MID); });
  it('פרט שלא מגיע לכוחות של אף גרסה נשאר כשל, עם הסיבה', () => { const q = { ...p, loads: { ...p.loads, [MID]: { V: 90, M: 5000 } } }, mm = derive(q), r = evaluateAll(placesOf(q, mm.joints, EDGE, [MID], false), c); expect(r.state).toBe('fail'); expect(r.at).toBe(MID); expect(r.note).toMatch(/צומת זהה/); });
  it('החישוב ברקע מקבל נתונים בלבד ומחזיר בדיוק את אותה תוצאה', () => { const { job } = altJob(p, m.joints, EDGE, [MID], false, []), rows = [...runAlt(structuredClone(job))], pl = placesOf(p, m.joints, EDGE, [MID], false); expect(rows.length).toBeGreaterThan(5); expect(rows).toEqual(candidatesFor(p, j, []).map((x) => evaluateAll(pl, x))); }, 60000);
  it('עריכת הפרט אינה פוסלת את שאר החלופות, ושינוי בכוח או באלמנט כן', () => {
    const of = (q: Project) => altJob(q, derive(q).joints, EDGE, [MID], false, []), a = of(p), b = of({ ...p, joints: { [EDGE]: { type: 'endplate', params: { t: 30 } } } }), diff = b.job.list.filter((x) => !a.job.list.some((y) => altId(x) === altId(y)));
    expect(b.env).toBe(a.env); expect(diff.map((x) => x.key)).toEqual(['endplate']); expect(of({ ...p, loads: { ...p.loads, [MID]: { V: 91, M: 230 } } }).env).not.toBe(a.env);
    expect(of({ ...p, objects: [{ ...p.objects[0]!, params: { ...p.objects[0]!.params, slope: Number(p.objects[0]!.params.slope) + 1 } }] }).env).not.toBe(a.env);
  });
});
