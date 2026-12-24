import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { flangeLoad, flyStiffness, softness } from '../src/checks/member/spring';
import { memberReports } from '../src/checks/member/members';
import { derive } from '../src/connect/engine';
import type { ForceSet, Project } from '../src/model/types';
import { newProject } from '../src/model/defaults';
import { defaultParams, generatorOf } from '../src/structures';

const E = 210000, EI = E * 8.375e6, shed = (par = {}): Project => { const g = generatorOf('shed'); return { ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: g.name, origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(g), ...par } }] }; };

describe('קשיחות תמיכה לאגף, מול פתרונות סגורים', () => {
  const L = 6000, PE = (Math.PI ** 2 * EI) / L ** 2;
  it('בלי תמיכה: אוילר. תמיכה קשיחה באמצע: פי ארבעה', () => { expect(flangeLoad(EI, L, []) / PE).toBeCloseTo(1, 2); expect(flangeLoad(EI, L, [{ s: 3000, k: Infinity }]) / PE).toBeCloseTo(4, 2); });
  it('קפיץ באמצע: הקשיחות שנותנת תמיכה מלאה היא 16π²EI/L³ (Timoshenko)', () => {
    const k = (16 * Math.PI ** 2 * EI) / L ** 3; expect(flangeLoad(EI, L, [{ s: 3000, k: 1.02 * k }]) / PE).toBeCloseTo(4, 2); expect(flangeLoad(EI, L, [{ s: 3000, k: 0.9 * k }]) / PE).toBeLessThan(3.8);
    // קפיץ רך: עלייה ליניארית, N = NE + 3kL/16
    const s = 0.05 * k; expect(flangeLoad(EI, L, [{ s: 3000, k: s }]) / (PE + (3 * s * L) / 16)).toBeCloseTo(1, 1); expect(softness(EI, L, [{ s: 3000, k: 1.02 * k }])).toBeCloseTo(1, 2); expect(softness(EI, L, [{ s: 3000, k: 1e-6 }])).toBeCloseTo(2, 2);
  });
  it('מוט ופטה: שקיעה של קורה פשוטה מכוח מרוכז, וסיבוב', () => {
    const I = 1e7, Ls = 5000, c = 500, H = 500, F = 1000, V = (F * H) / c, d = (V * c ** 2 * (Ls - c) ** 2) / (3 * E * I * Ls); expect(flyStiffness({ I, L: Ls, c, H, A: 1e9, Ls: Math.hypot(c, H) }) / (F / ((d * H) / c))).toBeCloseTo(1, 4);
    expect(flyStiffness({ I, L: Ls, c, H, A: 100, Ls: Math.hypot(c, H) })).toBeLessThan(flyStiffness({ I, L: Ls, c, H, A: 700, Ls: Math.hypot(c, H) }));
  });
});

describe('ממצא ביקורת F-05: תמיכה חלשה אינה נספרת', () => {
  /** כבידה אחידה על כל אלמנט: לחיצה באגף הפנימי */
  const forces = (m: ReturnType<typeof derive>, My: number): NonNullable<ForceSet['members']> => Object.fromEntries(m.members.filter((q) => q.role).map((q) => { const l = Math.hypot(q.end.x - q.start.x, q.end.y - q.start.y, q.end.z - q.start.z), main = q.role === 'rafter'; return [q.id, { x: [0, l / 2, l], f: { U1: [0, 1, 2].flatMap(() => [main ? -30 : 0, 0, 0, 0, main ? My : 0, 0]) } }]; }));
  const run = (par: object, My: number) => { const p = shed(par), m = derive(p); return memberReports(m.members, m.joints, forces(m, My), { M0: 1, M1: 1 }, 'S275', new Map()).get('S1/F2.RL0')!; };
  it('מוט שנכשל בכוח התמיכה: אורך הקריסה חוזר לעמוד לעמוד, והדוח אומר זאת', () => {
    const ok = run({}, 150), bad = run({ flyP: 'L25x3' }, 150); expect(ok.L!.lt).toBeLessThan(3400); expect(bad.L!.lt).toBeGreaterThan(17000); expect(bad.status).toBe('fail'); expect(ok.status).toBe('partial'); expect(bad.open.join()).toMatch(/נכשלו בכוח התמיכה, ולכן לא נספרו/);
  });
  it('פטה רכה: התמיכה נשארת, ואורך הקריסה מתארך', () => { const ok = run({}, 60), soft = run({ purlin: 'Z100x50x15x1.5' }, 60); expect(soft.L!.lt).toBeGreaterThan(1.05 * ok.L!.lt); expect(soft.open.join()).toMatch(/התמיכה רכה/); });
});

describe('5.3.3: האגפים שהמנוע מייצב', () => {
  const S = buildAnalysisModel(shed(), derive(shed())).model.stays;
  it('כל קורת גג מעמוד לעמוד, וכל עמוד שיושבות עליו פטות', () => { const r = S.filter((s) => s.role === 'rafter'); expect(r).toHaveLength(5); for (const s of r) { expect(s.L).toBeCloseTo(2 * Math.hypot(9000, 900), -1); expect(s.pts.length).toBeGreaterThan(10); expect(Math.abs(s.dir[1])).toBeCloseTo(1, 6); expect(s.m).toBe(2); } expect(S.filter((s) => s.role === 'column')).toHaveLength(14); });
  it('עמודי החזית: הפטות לרוחב המבנה', () => { for (const s of S.filter((x) => x.id.startsWith('S1/G'))) expect(Math.abs(s.dir[0])).toBeCloseTo(1, 6); });
});
