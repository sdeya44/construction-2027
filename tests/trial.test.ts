import { describe, expect, it } from 'vitest';
import * as A from '../src/app/actions';
import { parseProject } from '../src/app/files';
import { get, load } from '../src/app/store';
import { hasForces, strengthen, tried } from '../src/connect/design';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Project } from '../src/model/types';
import { proj, resultsFor, withValues } from './results';

const idle = async () => { for (let i = 0; i < 400 && get().busy; i++) await new Promise((r) => setTimeout(r, 25)); };
const KNEE = 'S1/F1.RL0:a';
/** תוצאות עם מומנט אמיתי בברך אחת */
const text = (p: Project, My: number) => { const f = resultsFor(p); for (const e of f.ends) if (e.joint === KNEE) { e.My = My; e.Vz = -40; } return JSON.stringify(f); };
describe('ניסיון של פרט מול הכוחות מהאנליזה האחרונה', () => {
  it('שינוי פרט ברך: הייצור נחסם, והסטודיו ממשיך לבדוק מול אותם כוחות', async () => {
    load(proj('shed')); await idle(); A.importForces(text(get().p, 90)); await idle(); const m0 = get().m, j0 = m0.joints.get(KNEE)!; expect([m0.forcesValid, m0.trial]).toEqual([true, false]); expect(j0.report!.maxUtil).toBeGreaterThan(0.1);
    A.setJoint([KNEE], { type: j0.type!.key, params: { ...j0.params, hH: Number(j0.params.hH) + 100 } }); await idle(); const { p, m } = get(), j = m.joints.get(KNEE)!;
    expect([m.forcesValid, m.trial, m.forces.state]).toEqual([false, true, 'stale']); expect(m.issues.some((i) => i.code === 'STALE_FORCES' && i.severity === 'error')).toBe(true); expect(j.report?.rows.length ?? 0).toBe(0);
    const t = tried(p, m, j); expect(t.trial).toBe(true); expect(t.j.report!.rows.length).toBeGreaterThan(5); expect(t.j.report!.rows).not.toEqual(j0.report!.rows);
    // אותה תוצאה כמו חישוב מלא שבו הכוחות האלה בתוקף
    const same = derive({ ...p, forces: { ...parseForces(text(p, 90)), at: '' } }); expect(same.forcesValid).toBe(true); expect(t.j.report!.maxUtil).toBeCloseTo(same.joints.get(KNEE)!.report!.maxUtil, 9);
    expect(strengthen(p, KNEE)).not.toBeNull(); expect(derive(parseProject(JSON.stringify(p))).trial).toBe(true);
  }, 120000);
  it('שינוי בעומס, בפרופיל, במידה או בהגדרת מפרק: אין ניסיון, צריך אנליזה', async () => {
    const { p } = get(); expect(derive(p).trial).toBe(true); const o = p.objects[0]!;
    for (const q of [{ ...p, basis: withValues(p.basis, { vb: 40 }) }, { ...p, objects: [{ ...o, params: { ...o.params, rafter: 'IPE360' } }] }, { ...p, objects: [{ ...o, params: { ...o.params, height: 7000 } }] }, { ...p, fixity: { [KNEE]: 'pinned' as const } }, { ...p, forces: { ...p.forces!, frameKey: undefined } }] as Project[]) { const m = derive(q), j = m.joints.get(KNEE)!; expect(m.trial).toBe(false); expect(tried(q, m, j).trial).toBe(false); }
    expect(hasForces(p, KNEE, false)).toBe(false);
  }, 120000);
});
