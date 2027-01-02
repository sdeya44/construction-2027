import { describe, expect, it } from 'vitest';
import { kneeEnd, heldFactor, ridgeLength } from '../src/checks/member/inplane';
import { Ncr, reduction } from '../src/checks/member/lib';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Project } from '../src/model/types';
import { proj, resultsFor, withValues } from './results';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1), `${a} מול ${b}`).toBeLessThan(tol);
describe('מוט על קפיצים סיבוביים', () => {
  it('מקרי הקצה של אוילר', () => { expect(heldFactor(0, 0)).toBe(1); near(heldFactor(1e8, 1e8), 0.5, 1e-3); near(heldFactor(1e8, 0), 0.69916, 1e-3); });
  it('קפיצים שווים: tan(φ/2) = −φ/r', () => { for (const r of [0.5, 2, 6, 20, 100]) { const p = Math.PI / heldFactor(r, r); near(Math.tan(p / 2), -p / r, 1e-4); } });
  it('קפיץ בקצה אחד: tan φ = φ·r/(r + φ²)', () => { for (const r of [0.5, 3, 20]) { const p = Math.PI / heldFactor(r, 0); near(Math.tan(p), (p * r) / (r + p * p), 1e-4); } });
  it('סימטרי, ויורד כשהקפיץ מתקשח', () => { expect(heldFactor(3, 9)).toBeCloseTo(heldFactor(9, 3), 9); let o = 1.0001; for (const r of [0, 1, 5, 25, 1e3]) { const k = heldFactor(r, r); expect(k).toBeLessThan(o); o = k; } });
});
const FRAMES: [number, number, number, number, number, number, number, number][] = [[6000, 30000, 5, 48200e4, 33740e4, 150000, 113072, 15.4], [6000, 30000, 5, 16270e4, 33740e4, 150000, 100207, 18.4], [6000, 18000, 5.7, 7763e4, 11770e4, 90000, 37271, 13.6], [6000, 18000, 5.7, 67120e4, 33740e4, 90000, 43045, 10.0], [6000, 30000, 20, 48200e4, 33740e4, 150000, 106656, 14.8], [6000, 30000, 35, 48200e4, 33740e4, 150000, 98719, 17.1], [9000, 24000, 10, 48200e4, 33740e4, 120000, 52652, 15.0],];
const stiff = { sj: Infinity, c: 1e30, n: 0 }, hinge = { sj: 0, c: 1e9, n: 0 };
describe('דוגמאות פתורות, מפתח 30 מ\'', () => {
  it('SCI P397 נספח D, 10.2.3: 15083 מ"מ, χy=0.741, Nb=3300 kN', () => { const L = 15000 / Math.cos((6 * Math.PI) / 180), r = ridgeLength([L, L], 1, [stiff, stiff]).L; near(r, 15083, 2e-4); /* המקור מדפיס i=188, אבל λ=0.889 שלו מתאים ל-√(I/A)=218 */ const X = reduction(r / Math.sqrt(61500e4 / 12900) / (Math.PI * Math.sqrt(210000 / 345)), 0.21); near(X, 0.741, 0.003); near(X * 12900 * 345, 3300e3, 0.003); });
  it('Steel Buildings in Europe חלק 4, 7.10: 15057 מ"מ, Nb=2175 kN', () => { const X = reduction(Math.sqrt((9880 * 355) / Ncr(33740e4, ridgeLength([15057, 15057], 1, [stiff, stiff]).L)), 0.21); near(X * 9880 * 355, 2175e3, 0.003); });
  it('אותה מסגרת עם העמוד האמיתי: ארוך יותר מעמוד-רכס, והרבה פחות מהמפתח', () => { const k = kneeEnd(Infinity, 210000 * 48200e4, 6000, 1), q = ridgeLength([15057, 15057], 210000 * 33740e4, [k, k]); expect(q.L).toBeGreaterThan(15057); expect(q.L).toBeLessThan(17500); });
  it('מול ערכים עצמיים של מסגרת שלמה, קריסה סימטרית: לא קצר ביותר מ-3%, ולא ארוך ביותר מ-20%', () => {
    // verify/ridge.py: עומס אנכי אחיד, בסיסים פרקיים. Nc ו-Nr מאותה מסגרת
    for (const [h, span, deg, Ic, Ir, Nc, Nr, ref] of FRAMES) { const leg = span / 2 / Math.cos((deg * Math.PI) / 180), k = kneeEnd(Infinity, 210000 * Ic, h, 1, Nc), L = ridgeLength([leg, leg], 210000 * Ir, [k, k], Nr).L / 1e3; expect(L / ref, `${Ic} ${deg}: ${L} מול ${ref}`).toBeGreaterThan(0.97); expect(L / ref, `${Ic} ${deg}: ${L} מול ${ref}`).toBeLessThan(1.2); }
  });
  it('קצה פרקי: כל האורך, כי הרכס אינו תמיכה', () => expect(ridgeLength([15057, 15057], 1e14, [hinge, hinge]).L).toBe(30114));
});
describe('בתוכנה', () => {
  const press = (q: Project): Project => { const r = resultsFor(q); for (const [k, m] of Object.entries(r.members)) for (const a of Object.values(m.f)) a.fill(0).forEach((_, i) => { if (k.includes('.R')) a[i] = i % 6 === 0 ? -50 : i % 6 === 4 ? 40 : 0; }); return { ...q, forces: { ...parseForces(JSON.stringify(r)), at: '' } }; };
  const shed = (x: object): Project => { const p = proj('shed'); return { ...p, basis: withValues(p.basis, { wind: false }), objects: [{ ...p.objects[0]!, params: { ...p.objects[0]!.params, ...x } }] }; }, Ly = (q: Project, id: string) => { const m = derive(press(q)), e = m.elems.find((x) => x.id === id)!; return { m, L: m.memberReports.get(id)!.L!.y, leg: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y, e.b.z - e.a.z), r: m.memberReports.get(id)! }; };
  it('ברך קשיחה: לא פחות מעמוד-רכס. עמוד חזק מקצר מול עמוד חלש, ונאמר למה', () => { const { L, leg, r } = Ly(shed({}), 'S1/F2.RL0'); expect(L).toBeGreaterThanOrEqual(leg - 1); expect(L).toBeLessThan(1.35 * leg); expect(Ly(shed({ column: 'HEB400' }), 'S1/F2.RL0').L).toBeLessThan(L); expect(r.open.join()).toContain('P397'); }, 60000);
  it('ברך שהוצהרה פרקית: כל האורך מעמוד לעמוד', () => { const p = shed({}), m = derive(p), fixity = Object.fromEntries([...m.joints.values()].filter((j) => j.family === 'beamColumn' && j.site.sec.id.startsWith('S1/F2.R')).map((j) => [j.id, 'pinned' as const])), { L, leg, r } = Ly({ ...p, fixity }, 'S1/F2.RL0'); near(L, 2 * leg, 1e-3); expect(r.open.join()).not.toContain('P397'); }, 60000);
  it('רכס שהוצהר פרקי: כל האורך', () => { const p = shed({}), j = [...derive(p).joints.values()].find((x) => x.family === 'apex' && x.site.sec.id.startsWith('S1/F2.'))!, { L, leg } = Ly({ ...p, fixity: { [j.id]: 'pinned' } }, 'S1/F2.RL0'); near(L, 2 * leg, 1e-3); }, 60000);
  it('חד-שיפועי: אין רכס, ולכן האורך המלא', () => { const { L, leg } = Ly(shed({ roof: 'mono', span: 12000 }), 'S1/F2.R0'); near(L, leg, 1e-3); }, 60000);
  it('שני מפתחים: כל רכס לבדו, והעמוד האמצעי מתחלק בין שתי קורות', () => { const { L, leg } = Ly(shed({ nspan: 2 }), 'S1/F2.RL0'); expect(L).toBeGreaterThan(leg); expect(L).toBeLessThan(2 * leg); }, 60000);
});
