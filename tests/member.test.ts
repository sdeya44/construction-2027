import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { catalogNames } from '../src/profiles/library';
import { buildAnalysisModel } from '../src/analysis/model';
import { deferCheck, runChecks } from '../src/app/checks';
import * as A from '../src/app/actions';
import { get, load, releaseRefusals, settled, shownIssues } from '../src/app/store';
import { statuses } from '../src/checks/centre';
import { derive } from '../src/connect/engine';
import type { Elem, Project } from '../src/model/types';
import { parseForces } from '../src/connect/forces';
import { newProject } from '../src/model/defaults';
import { proj, resultsFor, withValues } from './results';
import { describe, expect, it } from 'vitest';
import { chiLT, crossSection, sectionClass, stability } from '../src/checks/member/ec3-member';
import { Mcr, Ncr, shapeOf } from '../src/checks/member/lib';

const S = (n: string) => shapeOf(n)!, fy = 355, g = { M0: 1, M1: 1 }, near = (a: number, b: number, t: number) => expect(Math.abs(a / b - 1), `${a} מול ${b}`).toBeLessThan(t);
/** JRC, Eurocodes: Background & Applications, Design of Steel Buildings (2015), פרק 1.3. מהספר מועתקות התוצאות בלבד */
describe('דוגמאות פתורות של JRC', () => {
  it('3: עמוד HEB340, Nb,Rd', () => { const s = S('HEB340'), r = stability(s, fy, g, { N: 3326e3, My: 0, Mz: 0, MyLT: 0, Ly: 4335, Lz: 4335 }, 1); near((3326e3 / r.e62) / 1e3, 4186.2, 0.01); });
  it('4: קורה IPE400, עומס באגף העליון ותמיכה באמצע', () => { const s = S('IPE400'); near(Mcr(s, 6000, 1.8, 1.6, 200) / 1e6, 164.7, 0.01); });
  it('6: קורה-עמוד IPE360', () => { const s = S('IPE360'), r = stability(s, fy, g, { N: 280e3, My: 220e6, Mz: 0, MyLT: 220e6 / 0.85, Ly: 6000, Lz: 3000, Cmy: 0.6, CmLT: 0.8 }, 2); near(Mcr(s, 3000, 1.31) / 1e6, 649.9, 0.01); near(r.kyy, 0.624, 0.01); near(r.kzy, 0.966, 0.01); near(r.e62, 0.88, 0.015); });
  it('7: עמוד HEB320, מומנטים הפוכים', () => { const s = S('HEB320'), psi = -10.4 / 24.8, C = 0.6 + 0.4 * psi, x = chiLT(s, fy, 1, 4335, 1.88 - 1.4 * psi + 0.52 * psi * psi), r = stability(s, fy, g, { N: 1704e3, My: 24.8e6, Mz: 0, MyLT: 24.8e6 / x.X, Ly: 4335, Lz: 4335, Cmy: C, CmLT: C }, 1); near(r.kyy, 0.46, 0.015); near(r.kzy, 0.82, 0.01); near(r.e61, 0.34, 0.015); near(r.e62, 0.46, 0.015); });
});
describe('חתך', () => {
  const q = { x: 0, N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 };
  it('כל רכיב לבדו מול היכולת שלו, והסכום ליניארי', () => { const s = S('HEA240'); near(crossSection(s, fy, g, { ...q, N: -s.A * fy }, 1).bend, 1, 1e-9); near(crossSection(s, fy, g, { ...q, My: s.Wply * fy }, 1).bend, 1, 1e-9); near(crossSection(s, fy, g, { ...q, Mz: s.Welz * fy }, 3).bend, 1, 1e-9); near(crossSection(s, fy, g, { ...q, N: -s.A * fy * 0.3, My: s.Wply * fy * 0.4, Mz: s.Wplz * fy * 0.2 }, 1).bend, 0.9, 1e-9); });
  it('גזירה מעל חצי היכולת מקטינה את חוזק הכפיפה, ופיתול מקטין את הגזירה', () => { const s = S('IPE300'), V = (s.Avz * fy) / Math.sqrt(3), M = 0.5 * s.Wply * fy; near(crossSection(s, fy, g, { ...q, Vz: 0.5 * V, My: M }, 1).bend, 0.5, 1e-9); near(crossSection(s, fy, g, { ...q, Vz: 0.75 * V, My: M }, 1).bend, 0.5 / 0.75, 1e-9); expect(crossSection(s, fy, g, { ...q, Vz: 0.5 * V, Mx: 0.5e6 }, 1).shear).toBeGreaterThan(0.5); });
  it('γM0 מקטין את היכולת', () => { const s = S('IPE300'); near(crossSection(s, fy, { M0: 1.1, M1: 1 }, { ...q, My: 1e8 }, 1).bend / crossSection(s, fy, g, { ...q, My: 1e8 }, 1).bend, 1.1, 1e-9); });
});
describe('סיווג', () => {
  it.each([['HEA240', 275, 0, 1], ['HEA300', 355, 0, 3], ['IPE330', 275, 0, 1], ['IPE330', 275, 1e9, 3], ['IPE330', 275, 40e3, 1], ['IPE600', 355, 1e9, 4], ['CHS139.7x3', 355, 0, 3], ['SHS150x4', 355, 1e9, 4], ['SHS150x5', 355, 1e9, 2]])('%s S%i N=%i: מחלקה %i', (n, f, N, c) => expect(sectionClass(S(n), f, N)).toBe(c));
});
it('סיווג לבדיקה מול eurocodepy (engine/tests/classes.json)', () => {
  const out = catalogNames().flatMap((g) => g.names).filter((n) => shapeOf(n)?.kind === 'I').flatMap((n) => [235, 355].flatMap((f) => [0, 0.05, 0.2, 1].map((k) => { const s = S(n); return [n, f, k, sectionClass(s, f, k * s.A * f)]; }))), f = 'engine/tests/classes.json';
  if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(out)); expect(out).toEqual(JSON.parse(readFileSync(f, 'utf8')));
});
it('כל פרופיל בקטלוג: צורה תקינה או סירוב מפורש, בלי חריגה', () => { let n = 0; for (const x of catalogNames().flatMap((g) => g.names)) { const s = shapeOf(x); if (!s) continue; n++; for (const v of [s.A, s.Iy, s.Iz, s.It, s.Wply, s.Wplz, s.Avy, s.Avz]) expect(v > 0 && Number.isFinite(v), x).toBe(true); expect(s.Avz).toBeLessThan(s.A); expect(s.Wply).toBeGreaterThan(s.Wely); } expect(n).toBeGreaterThan(400); });
it('יסודות: אוילר, חתך חלול ו-χ', () => { const s = S('SHS100x5'); near(Ncr(s.Iy, 3000), (Math.PI ** 2 * 210000 * s.Iy) / 9e6, 1e-9); expect(chiLT(s, fy, 1, 9000, 1).X).toBe(1); expect(shapeOf('C150x50x20x2')).toBeNull(); expect(shapeOf('UPN200')!.kind).toBe('U'); expect(shapeOf('L70x7')).toBeNull(); });

/** כוחות מלאכותיים וידועים לאורך אלמנט אחד, בצירוף אחד. שאר האלמנטים כמעט בלי כוח */
const forced = (p: Project, id: string, st: (x: number, L: number) => Partial<Record<'N' | 'Vy' | 'Vz' | 'Mx' | 'My' | 'Mz', number>>): Project => {
  const r = resultsFor(p), M = buildAnalysisModel(p, derive(p)).model, l = M.elements.filter((e) => e.member === id), L = l[l.length - 1]!.x1, x = Array.from({ length: 21 }, (_, i) => (i * L) / 20), c = M.combos![0]!.id;
  r.members[id] = { x, f: Object.fromEntries(Object.keys(r.members[id]!.f).map((k) => [k, x.flatMap((q) => { const v = k === c ? st(q, L) : {}; return [v.N ?? 0, v.Vy ?? 0, v.Vz ?? 0, v.Mx ?? 0, v.My ?? 0, v.Mz ?? 0]; })])) };
  return { ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } };
};
const rep = (p: Project, id: string) => derive(p).memberReports.get(id)!, row = (p: Project, id: string, n: string) => rep(p, id).rows.find((r) => r.name === n)?.util ?? 0;
describe('תמיכות מתוך המודל', () => {
  const p = proj('shed'), RL = 'S1/F2.RL0', C = 'S1/F2.C0';
  it('עמוד: בסיס וברך. קורת גג: לצד ולפיתול הרכס אינו תמיכה, מעמוד לעמוד. במישור: לפי קשיחות הברך והעמוד, A51', () => {
    const c = rep(forced(p, C, () => ({ N: -10, My: 10 })), C).L!; near(c.y, 5834, 0.01); near(c.z, 5834, 0.01); const r = rep(forced(p, RL, () => ({ N: -10, My: 10 })), RL).L!; expect(r.y).toBeGreaterThan(18090 / 2); expect(r.y).toBeLessThan(0.75 * 18090); near(r.lt, 18090, 0.01); expect(r.lto).toBeLessThan(1700);
  });
  it('פטה תומכת רק באגף שלה: לחיצה באגף העליון נבדקת בין פטות, ובתחתון לכל האורך', () => {
    // My שלילי: לחיצה בגב, הצד של הפטות
    const top = row(forced(p, RL, () => ({ My: -80 })), RL, 'קריסה צידית-פיתולית'), bot = row(forced(p, RL, () => ({ My: 80 })), RL, 'קריסה צידית-פיתולית'), M = (shapeOf('IPE330')!.Wply * 275) / 1e6; near(top, 80 / M / chiLT(shapeOf('IPE330')!, 275, 1, rep(forced(p, RL, () => ({ My: -80 })), RL).L!.lto!, 1).X, 0.01); expect(bot).toBeGreaterThan(2.5 * top);
  });
  it('עמודי החזית וקורות הקשר נתמכים בקצותיהם, ומוט הלחיצה תומך בקורת הגג של החזית', () => { const E0 = 'S1/E0.0', G0 = 'S1/F0.RL0'; near(rep(forced(p, E0, () => ({ N: -10 })), E0).L!.z, 6000, 0.01); expect(rep(forced(p, G0, () => ({ My: 10 })), G0).L!.lt).toBeLessThan(6200); });
  it('אורך שקבע המתכנן מחליף את האורך מהמודל, ומופיע בהנחות', () => { const q = { ...p, overrides: { [RL]: { buckling: { lt: 3000, why: 'מוט תמיכה לאגף הפנימי' } } } }, a = rep(forced(q, RL, () => ({ My: 80 })), RL); near(a.L!.lt, 3000, 1e-9); expect(a.util).toBeLessThan(rep(forced(p, RL, () => ({ My: 80 })), RL).util); expect(a.open.join()).toContain('מוט תמיכה לאגף הפנימי'); });
  it('זוויתן קשירה: מתיחה בלבד, לפי שטח מלא', () => { const id = [...derive(p).byId.values()].find((q) => q.role === 'brace' && q.profile === 'L70x7')!.id; near(row(forced(p, id, () => ({ N: 100 })), id, 'מתיחה'), 100e3 / (940 * 275), 0.01); });
  it('פטות דקות דופן נבדקות לפי 1-3 ולא לפי 1-1: חיפוי רך מהנדרש אינו נותן מסקנה, וזה נאמר', () => { const m = derive(((x) => ({ ...x, basis: withValues(x.basis, { sheetE: '2', sheetH: 100 }) }))(forced(p, C, () => ({})))), l = [...m.memberReports.values()].filter((r) => m.byId.get(r.id)!.role === 'purlin'); expect(l.length).toBeGreaterThan(50); for (const r of l) { expect(r.status).toBe('none'); expect(r.open.join()).toContain('קטנה מהנדרש'); } });
});
it('קצה חופשי: אין מסקנה עד שהמתכנן קובע אורך', () => {
  const el = (id: string, role: Elem['role'], profile: string, a: number[], b: number[]): Elem => ({ id, role, profile, a: { x: a[0]!, y: a[1]!, z: a[2]! }, b: { x: b[0]!, y: b[1]!, z: b[2]! } }), p: Project = { ...newProject(), elements: [el('C', 'column', 'HEB200', [0, 0, 0], [0, 0, 4000]), el('B', 'beam', 'IPE200', [0, 0, 3000], [2500, 0, 3000])] }, m = derive(p); p.basis = withValues(p.basis, { wind: false });
  const x = [0, 2500], f = { x, f: { U1: [0, 0, 5, 0, -12, 0, 0, 0, 5, 0, 0, 0] } }; const q: Project = { ...p, forces: { engine: '', version: '', at: '', modelKey: derive(p).analysisKey, joints: Object.fromEntries([...m.joints.values()].map((j) => [j.id, [{ member: j.site.sec.id, combo: 'U1', N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 }]])), members: { B: f } } };
  expect(rep(q, 'B')).toMatchObject({ status: 'none' }); expect(rep(q, 'B').open[0]).toContain('קצה חופשי'); expect(rep({ ...q, elements: [q.elements[0]!, { ...q.elements[1]!, buckling: { lt: 5000, why: 'חישוב' } }] }, 'B').status).toBe('partial');
});
describe('בדיקת האלמנטים במרכז הבדיקות', () => {
  const st = (id: string) => { const s = get(); return statuses(s.p, s.m, s.env).find((c) => c.id === id)!.state; };
  it('כשל מוצג רק אחרי הפעלה, חוסם ייצור גם בלעדיה, ושינוי γM מתיישן בלי לפסול אנליזה', async () => {
    const p = forced(proj('shed'), 'S1/F2.C0', () => ({ My: 400 })); load(p); expect(st('members')).toBe('not-run'); expect(shownIssues(get())).toEqual([]); expect(releaseRefusals(get(), 'production').some((r) => r.code === 'RELEASE_BLOCKED')).toBe(true); expect(releaseRefusals(get(), 'draft')).toEqual([]);
    await runChecks(['members']); expect(st('members')).toBe('fail'); expect(shownIssues(get()).filter((i) => i.code === 'MEMBER').map((i) => i.elementId)).toEqual(['S1/F2.C0']); expect(st('thin')).toBe('not-run');
    A.setBasis('M1', 1.1, 'נספח'); await settled(); expect(st('members')).toBe('stale'); expect(st('analysis')).toBe('pass'); deferCheck('members', 'x'); expect(st('members')).toBe('deferred');
  });
  it('תוצאה בלי כוחות לאורך האלמנטים היא חלקית', () => { const p = proj('shed'), r = resultsFor(p) as Partial<ReturnType<typeof resultsFor>>; delete r.members; const m = derive({ ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } }); expect(m.forces.state).toBe('partial'); expect(m.forces.reasons.join()).toContain('לאורך'); expect(m.memberReports.size).toBe(0); const b = resultsFor(p); b.members['S1/F2.C0']!.f['U1X+'] = [1, 2]; expect(() => parseForces(JSON.stringify(b))).toThrow('פגומים'); });
});
