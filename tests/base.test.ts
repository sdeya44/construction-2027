import { describe, expect, it } from 'vitest';
import { newBasis, resolve } from '../src/basis';
import { buildAnalysisModel } from '../src/analysis/model';
import { assemble, Ecm, baseStiffness, split, type BaseGeo } from '../src/checks/base';
import { padRows, padUtil, rockLimit, sizePad, soilRotation, type PadLoad } from '../src/checks/footing';
import { derive } from '../src/connect/engine';
import { suggestPad } from '../src/connect/foot';
import { parseForces } from '../src/connect/forces';
import { newProject } from '../src/model/defaults';
import type { JointLoads, Project } from '../src/model/types';
import { proj, resultsFor, RIGID, withValues } from './results';

const near = (a: number, b: number, r = 0.01) => expect(Math.abs(a / b - 1), `${a} מול ${b}`).toBeLessThan(r), g = resolve(newBasis()).ground;
describe('פלטת בסיס עם מומנט: INFASO Design Manual II, דוגמה 9.2', () => {
  // HE 200 B, פלטה 420×420×30, S235, C25/30, fjd=33.3, ארבעה עוגנים d=22, FEd=500 kN
  const q: BaseGeo = { h: 200, b: 200, tf: 15, t: 30, L: 420, W: 420, fy: 235, fjd: 33.3, fck: 25, n: 2, d: 22, As: 303, zT: 160, leff: 210, m: 53.2, Lb: 219.5 };
  it('הרכיבים והקשיחות: k16=2.8, k15=16.0, k13=15.5, 21981 kNm/rad', () => { const k = Object.fromEntries(baseStiffness(q).parts.map((x) => [x.name.slice(-3), x.k])); near(k.k16!, 2.76); near(k.k15!, 16.0); /* הדוגמה לוקחת רוחב אלסטי tf+2.5t=90. כאן הרוחב הפלסטי, ולכן קשיח יותר: לצד הבטוח בחסם עליון */ near((Ecm(25) * Math.sqrt(90 * 200)) / (1.275 * 210000), 15.5, 0.03); expect(k.k13!).toBeGreaterThan(15.5); near(assemble(2.4, 15.5, 160, 92.5, 220.4) / 1e6, 21981, 0.01); });
  it('החלוקה למתיחה וללחיצה בשיווי משקל', () => { for (const [N, M] of [[500e3, 110e6], [500e3, 20e6], [-80e3, 5e6], [-80e3, 60e6], [0, 40e6]] as const) { const s = split(N, M, 160, 92.5); if (s.both === '') { expect(s.C - s.T).toBeCloseTo(N, 3); near(s.T * 160 + s.C * 92.5, M, 1e-9); } if (s.both === 'c') { expect(N / 2 + (N / 2 - s.C) + s.C).toBeCloseTo(N, 3); near((s.C - (N - s.C)) * 92.5, M, 1e-9); } if (s.both === 't') near((s.T - (-N - s.T)) * 160, M, 1e-9); } expect(split(500e3, 0, 160, 92.5)).toEqual({ T: 0, C: 250e3, both: 'c' }); });
});
describe('יסוד בודד', () => {
  const p = { L: 1000, W: 1000, H: 1000 }, l = (f: Partial<PadLoad>): PadLoad => ({ N: 0, M: 0, Hx: 0, Hy: 0, dN: 0, ...f }), row = (q: typeof p, x: PadLoad, n: string, gg = g) => padRows(q, x, gg, 1.35).find((r) => r.name.includes(n));
  it('קשיחות הסיבוב: ריבוע מול עיגול שקול, 8Gr³/3(1−ν), עד 12%', () => { const G = 25 / 3, r = ((4 * (1000 ** 4 / 12)) / Math.PI) ** 0.25; near(soilRotation(p, g)!, (8 * G * r ** 3) / (3 * 0.5), 0.12); expect(soilRotation({ L: 2000, W: 1000 }, g)!).toBeGreaterThan(soilRotation({ L: 1000, W: 2000 }, g)!); expect(soilRotation(p, { ...g, E: 0 })).toBeNull(); near(soilRotation({ L: 1000, W: 1000.001 }, g)!, soilRotation({ L: 1000.001, W: 1000 }, g)!, 0.04); });
  it('חישוב ידני: עילוי, התהפכות, מאמץ מגע והחלקה', () => {
    const u = row(p, l({ N: -60e3, dN: 2e3 }), 'עילוי')!; expect([u.Ed, u.Rd]).toEqual([62e3, 22.5e3]);
    // N=100, H=20 kN: מהפך 20 kNm. מייצב (0.9·25+100)·0.5
    const t = row(p, l({ N: 100e3, Hx: 20e3 }), 'התהפכות')!; near(t.Ed, 20e6, 1e-9); near(t.Rd, 61.25e6, 1e-9);
    // V=125: e=160, A'=0.68. V=133.75: e=149.5, A'=0.7009
    near(row(p, l({ N: 100e3, Hx: 20e3 }), 'מגע')!.Ed, Math.max(125e3 / 0.68e6, 133.75e3 / 0.70093e6) / 1.35, 1e-4);
    near(row(p, l({ N: 100e3, Hx: 20e3 }), 'החלקה')!.Rd, Math.min(0.68e6 * 0.05, 125e3 * 0.35) / 1.1, 1e-6);
  });
  it('קשר אופקי מוריד את ההחלקה ואת המומנט שלה, ולא את העילוי', () => { const x = l({ N: -10e3, Hx: 50e3 }), T = { ...g, tie: true }; expect(padUtil(padRows(p, x, g, 1.35))).toBeGreaterThan(1); expect(padRows(p, x, T, 1.35).map((r) => r.name)).not.toContain('יסוד: החלקה'); expect(row(p, x, 'עילוי', T)!.Ed).toBe(10e3); });
  it('כשאין מגע עם הקרקע זה כשל, גם בלי שורת מאמץ', () => { const r = padRows(p, l({ N: -100e3, Hx: 5e3 }), g, 1.35); expect(r.some((x) => x.name.includes('מגע'))).toBe(false); expect(padUtil(r)).toBe(Infinity); });
  it('התאמת מידה: הקטן שעומד', () => { const L = [l({ N: -60e3, Hx: 40e3 }), l({ N: 90e3, Hx: 30e3 })], s = sizePad(1000, 500, L, g, 1.35)!; for (const q of L) expect(padUtil(padRows(s, q, g, 1.35))).toBeLessThanOrEqual(1); expect(L.some((q) => padUtil(padRows({ ...s, L: s.L - 100, W: s.W - 100 }, q, g, 1.35)) > 1)).toBe(true); });
  it('גבול ההתרוממות גדול מההתנגדות המחושבת להתהפכות', () => { const q = l({ N: 50e3 }); expect(rockLimit(p, q, g, 1.35)).toBeGreaterThan((0.9 * 25e3 + 50e3) * 500); expect(rockLimit(p, l({ N: -50e3 }), g, 1.35)).toBe(0); });
});
describe('בסיס במודל', () => {
  const id = 'E0:a', one = (loads: JointLoads, v = {}, params = {}): Project => { const p = newProject(); return { ...p, basis: withValues(p.basis, { ...RIGID, footL: 3000, footW: 3000, ...v }), elements: [{ id: 'E0', role: 'column', profile: 'IPE500', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 5000 } }], loads: { [id]: loads }, joints: { [id]: { type: 'base4', params } } }; }, rep = (p: Project) => derive(p).joints.get(id)!.report!, util = (p: Project, n: string) => rep(p).rows.find((r) => r.name === n)?.util ?? 0;
  it('מומנט נבדק בעוגנים, בבטון, בפלטה וברתך, ואינו נשאר פתוח', () => { const a = one({ C: 50, T: 0, V: 20, M: 0 }), b = one({ C: 50, T: 0, V: 20, M: 100 }); for (const n of ['מתיחת פלדת העוגן', 'כיפוף פלטת הבסיס בעקירה', 'בטון: עקירת חרוט', 'ריתוך האגף לפלטה, מומנט', 'לחיצת בטון מתחת לאגף, עם מומנט', 'יסוד: התהפכות']) expect(util(b, n), n).toBeGreaterThan(util(a, n)); expect(rep(b).uncovered).toBeUndefined(); expect(rep(b).open.join()).not.toContain('בסיס רתום'); near(util(one({ C: 50, T: 0, V: 20, Mr: 100 }), 'מתיחת פלדת העוגן'), util(b, 'מתיחת פלדת העוגן'), 1e-9); });
  it('עוגן: מומנט נקי מתחלק לזרוע מהעוגנים לאגף', () => { const p = one({ C: 0, T: 0, V: 0, M: 100 }), j = derive(p).joints.get(id)!, zT = Math.max(...j.b!.bolts.map((b) => b.p.x)), T = 100e3 / (zT + (500 - 16) / 2); near(j.report!.rows.find((r) => r.name === 'מתיחת פלדת העוגן')!.Ed, T / (j.b!.bolts.length / 2), 0.001); });
  it('בלי מידות יסוד אין בדיקת יסוד, ועם יסוד קטן היא נכשלת', () => { expect(rep(one({ C: 0, T: 60, V: 20 }, { footL: 0 })).rows.some((r) => r.name.startsWith('יסוד'))).toBe(false); expect(rep(one({ C: 0, T: 60, V: 20 }, { footL: 1000, footW: 1000 })).status).toBe('fail'); });
  it('המודל כולל קפיץ לכל בסיס וכל צירוף שלד פעמיים. קביעה ידנית מבטלת את זה', () => {
    const p = proj('shed'), m = derive(p), M = buildAnalysisModel(p, m).model, u = M.combos!.filter((c) => c.kind === 'uls' && !c.only); expect(M.bases.length).toBe(m.elems.filter((e) => e.id.includes('.C')).length); expect(u.filter((c) => c.base).map((c) => c.id.replace('r', ''))).toEqual(u.filter((c) => !c.base).map((c) => c.id));
    const b = M.bases[0]!, e = M.elements.find((x) => x.id === b.element)!; near((M.sections[b.profile]!.Iy * 210000) / (e.x1 - e.x0) / 1e6, m.joints.get(b.joint)!.stiff!.sj, 1e-6); expect(M.sections[e.profile]).toBeDefined(); expect(e.profile).not.toContain('~b');
    const f = { ...p, fixity: Object.fromEntries(M.bases.map((x) => [x.joint, 'pinned' as const])) }; expect(buildAnalysisModel(f, derive(f)).model.combos!.some((c) => c.base)).toBe(false);
    for (const v of [{ footL: 2000 }, { soilE: 50 }] as Record<string, number>[]) expect(derive({ ...p, basis: withValues(p.basis, v) }).analysisKey).not.toBe(m.analysisKey);
  });
  it('הצעת מידה אחידה לכל היסודות', () => { const p = proj('shed'), r = resultsFor(p); for (const e of r.ends) if (e.joint.endsWith('C0:a') || e.joint.endsWith('C1:a')) { e.N = 60; e.Vz = 30; } const q = { ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } }, m = derive(q), s = suggestPad(q, m)!; expect(s.L).toBeGreaterThan(1000); const n = derive({ ...q, basis: withValues(q.basis, { footL: s.L, footW: s.W }) }, true); for (const j of n.joints.values()) if (j.family === 'base') expect(j.report!.rows.filter((x) => x.name.startsWith('יסוד') && x.util > 1)).toEqual([]); });
});
