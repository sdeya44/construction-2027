import { describe, expect, it } from 'vitest';
import * as C from '../src/checks/ec3';
import { battened, battenRd, battenStiffness, ieff, modules, mu, pairOf, pairSection, pairStability } from '../src/checks/member/builtup';
import { crossSection, flangeW, stability } from '../src/checks/member/ec3-member';
import { Ncr, ncrTF, reduction, shapeOf, type Shape } from '../src/checks/member/lib';
import { twisted, warping } from '../src/checks/member/torsion';
import { buildAnalysisModel } from '../src/analysis/model';
import { memberReports } from '../src/checks/member/members';
import { auditContacts } from '../src/geometry/audit';
import { memberSolid } from '../src/geometry/solid';
import { derive } from '../src/connect/engine';
import { twinOwner } from '../src/connect/twin';
import { computeBom } from '../src/fab/bom';
import { computeFabrication } from '../src/fab/marks';
import { newProject } from '../src/model/defaults';
import type { Elem, Project, Twin } from '../src/model/types';
import { channel } from '../src/profiles/design';

const g = { M0: 1, M1: 1 }, near = (v: number, ref: number, what: string, t = 0.013) => expect(Math.abs(v / ref - 1), `${what}: ${v.toFixed(3)} מול ${ref}`).toBeLessThanOrEqual(t);
const S = (n: string) => shapeOf(n)!;

describe('SX017a, Access Steel: מיתר כפול עם פסי קישור', () => {
  const t: Twin = { gap: 80, a: 1000, l: 200, t: 4 }, fy = 355;
  it('מיתר עליון, 2 UPE 160: תכונות, כוח בפרופיל אחד ופס הקישור', () => {
    const s = S('UPE160'), p = pairOf(s, t), L = 3010, N = 721e3, b = battened(s, t, { N, M: 0, Vy: 0, L, a: 1000 });
    near(p.h0, 125.4, 'h0'); near(p.I1, 19.2e6, 'I1'); near(ieff(s, p, L), 19.2e6, 'Ieff'); near(b.Ncr / 1e3, 4392, 'Ncr'); near(b.Nch / 1e3, 405.9, 'Nch');
    // המקור מניח פסים קשיחים לגמרי, התוכנה מחשבת את הגמישות שלהם. כאן הגמישות מקטינה את Sv ב-11% ומשנה את הכוח בפרופיל בפחות מאחוז
    const Sv = battenStiffness(s, p.h0, 1000, Infinity); near(Sv / 1e3, 4435, 'Sv'); expect(b.Sv).toBeLessThanOrEqual(Sv); near(b.M / 1e6, 6.6, 'MEd', 0.03); near(b.V / 1e3, 6.9, 'VEd', 0.03); near(b.Mch / 1e6, 1.7, 'Mch', 0.03);
    // במקור 53.4 ו-3.35, עם VEd=6.7 במקום 6.9 שחושב בו עמוד קודם
    near(b.Vb / 1e3, 6.9 / 0.1254, 'גזירה בפס', 0.03); near(b.Mb / 1e6, 6.9 / 2, 'מומנט בפס', 0.03); const R = battenRd(t, fy, 1); near(R.V / 1e3, 164, 'VRd'); near(R.M / 1e6, 14.2, 'MRd');
  });
  it('מיתר תחתון, 2 UPE 140, עם Ncr של המקור לתמיכה אלסטית', () => {
    const s = S('UPE140'), p = pairOf(s, t), b = battened(s, t, { N: 253e3, M: 0, Vy: 0, L: 12400, a: 1000 }, 365e3);
    near(p.h0, 123.4, 'h0'); near(ieff(s, p, 12400), 14.0e6, 'Ieff'); near(b.M / 1e6, 20.4, 'MEd'); near(b.Nch / 1e3, 292, 'Nch'); near(b.V / 1e3, 5.2, 'VEd'); near(b.Mch / 1e6, 1.3, 'Mch');
  });
  it('הבדיקה כולה: קרובה למקור, ולצד הבטוח כי היא כוללת קריסה עם פיתול והתקן מחמיר ב-Cm=1', () => {
    const r = pairStability(S('UPE160'), t, fy, g, { N: 721e3, My: 0, Mz: 0, Vy: 0, Ly: 1510, Lz: 3010, LT: 3010, C1: 1, a: 1000 }, 1, C.fvw(C.steel('S355', 4)));
    near(r.Xy, 0.947, 'χy'); expect(r.z).toBeGreaterThan(0.81); expect(r.z).toBeLessThan(0.95); near(r.batten, 53.4 / 164, 'פס', 0.05); expect(r.throat).toBeLessThan(4);
  });
  it('טבלה 6.8 ומספר שדות', () => { expect([mu(75), mu(112.5), mu(150), mu(44.9)]).toEqual([1, 0.5, 0, 1]); expect([modules(3000, 1000), modules(3010, 1000), modules(500, 1000)]).toEqual([3, 4, 1]); });
  it('מומנט מהאנליזה בציר החלש נכנס לזוג הכוחות, וגם במתיחה', () => {
    const s = S('UPE160'), q = { x: 0, N: 400e3, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 10e6 }; near(pairSection(s, t, fy, g, q, 1000, 1).bend, (200e3 + 10e6 / pairOf(s, t).h0) / (s.A * fy), 'חתך', 1e-9);
  });
  it('לחיצה מעל העומס הקריטי: כשל ולא מספר שלילי', () => { const r = pairStability(S('UPE80'), t, fy, g, { N: 9e6, My: 0, Mz: 0, Vy: 0, Ly: 3000, Lz: 9000, LT: 9000, C1: 1, a: 1000 }, 1, 250); expect(r.z).toBe(Infinity); expect(r.batten).toBe(Infinity); });
});

describe('SCI P385: פרופיל U בפיתול', () => {
  it.each([[430, 100, 11, 19, 32.7, 0.219], [300, 100, 9, 16.5, 36.7, 0.0813], [200, 75, 6, 12.5, 29.1, 0.0107], [100, 50, 5, 8.5, 19.3, 0.000491]])('טבלה A.3, %i×%i: מרכז הגזירה ו-Iw', (h, b, tw, tf, e, Iw) => { const c = channel({ h, b, tw, tf }); near(c.e0, e, 'e0', 0.04); near(c.Iw / 1e12, Iw, 'Iw', 0.05); });
  // דוגמה 4: משקוף 300×100 UKPFC S275, 5 מ׳
  const b = 100, tf = 16.5, L = 5000, U: Shape = { ...S('UPE300'), h: 300, b, tw: 9, tf, r: 15, A: 5800, Iz: 5800 * 31.3 ** 2, It: 36.8e4, Iw: 81.3e9, Wply: 641e3, Wplz: 148e3, u: { y0: 62.7, ea: 62.7, ys: 30.5, Wf: (tf * b * b) / 4, Wfe: (tf * b * b) / 6 } };
  const st = Array.from({ length: 41 }, (_, i) => { const x = (i * L) / 40; return { x, N: 0, Vy: 0, Vz: 11.9 * (L / 2 - x), Mx: (1.3e6 * (L / 2 - x)) / L, My: (11.9 * x * (L - x)) / 2, Mz: 0 }; });
  it('דוגמה 4: סיבוב, מומנט באגף ויכולות', () => {
    const w = warping(U, st)[20]!; near(Math.abs(w.phi), 0.0225, 'φ', 0.02); near(Math.abs(w.M) / 1e6, 0.48, 'Mw', 0.04); near((flangeW(U, 1) * 265) / 1e6, 10.9, 'Mw,Rd');
    const r = crossSection(U, 265, g, { ...st[20]!, Mw: Math.abs(w.M), Mz: Math.abs(w.phi) * st[20]!.My }, 1); near(r.bend, 37.2 / 170 + 0.48 / 10.9 + 0.837 / 39, 'סכום', 0.02);
  });
  it('המרחק בין ציר השרטוט למרכז הגזירה יוצר פיתול, והכיוון הגרוע קובע', () => { const a = twisted(U, 265, st)[0]!, V = st[0]!.Vz * 62.7; near(Math.abs(a.Mx), V + 0.65e6, 'Mx', 1e-6); expect(twisted(U, 265, st)[20]!.Mw!).toBeGreaterThan(0.48e6); });
});

describe('קריסה בכיפוף עם פיתול, 6.3.1.4', () => {
  const s = S('UPE200');
  it('קטנה משני העומסים שמרכיבים אותה, ומקטינה את היכולת במוט קצר', () => {
    const N = ncrTF(s, 2000, 2000), free = reduction(Math.sqrt((s.A * 275) / Ncr(s.Iy, 2000)), 0.49); expect(N).toBeLessThan(Ncr(s.Iy, 2000)); expect(stability(s, 275, g, { N: 1, My: 0, Mz: 0, MyLT: 0, Ly: 2000, Lz: 2000 }, 1).Xy).toBeLessThan(free);
  });
  it('חתך סימטרי אינו מושפע', () => expect(ncrTF(S('IPE300'), 3000, 3000)).toBe(Infinity));
});

/** מסבך קטן: מיתר תחתון ועליון כפולים ושני אלכסונים */
const el = (id: string, role: Elem['role'], profile: string, a: number[], b: number[], x: Partial<Elem> = {}): Elem => ({ id, role, profile, a: { x: a[0]!, y: a[1]!, z: a[2]! }, b: { x: b[0]!, y: b[1]!, z: b[2]! }, ...x });
const T: Twin = { gap: 80, a: 1000, l: 200, t: 8 }, up = { x: 0, y: 1, z: 0 };
const model = (twin: Twin | null = T): Project => { const t = twin ? { twin } : {}; return { ...newProject(), elements: [
  el('C0', 'column', 'HEB200', [0, 0, 0], [0, 0, 4000]), el('C1', 'column', 'HEB200', [6000, 0, 0], [6000, 0, 4000]), el('B', 'chord', 'UPE160', [0, 0, 3000], [6000, 0, 3000], t), el('T', 'chord', 'UPE160', [0, 0, 3900], [6000, 0, 3900], t),
  el('W1', 'web', 'UPE80', [1500, 0, 3000], [2600, 0, 3900], { up }), el('W2', 'web', 'UPE80', [4500, 0, 3000], [3400, 0, 3900], { up })] }; };
describe('מיתר כפול במודל', () => {
  const p = model(), m = derive(p), M = buildAnalysisModel(p, m);
  it('הפרופיל השני והפסים הם חלקים אמיתיים, בלי התנגשויות, והמשקל כולל אותם', () => {
    expect(m.issues.filter((i) => ['CLASH', 'GEOMETRY', 'OVERLAP', 'JOINT', 'CHECK_FAILED'].includes(i.code)).map((i) => i.message)).toEqual([]);
    expect(m.byId.get('T~m')!.profile).toBe('UPE160'); expect(m.members.filter((q) => q.label === 'פס קישור').length).toBeGreaterThan(8);
    const one = model(null), kg = (x: Project, d = derive(x)) => computeBom(d, computeFabrication(x, d)).profiles.find((r) => r.profile === 'UPE160')!; expect(kg(p).count).toBe(2 * kg(one).count); near(kg(p).weight, 2 * kg(one).weight, 'משקל', 0.01);
  });
  it('האלכסון נכנס בין הפרופילים ומרותך לשניהם', () => { const j = [...m.joints.values()].filter((x) => x.family === 'web'); expect(j.length).toBe(4); for (const x of j) { expect(x.type?.key).toBe('twinWeld'); expect(x.b!.welds.map((w) => w.between[1]).sort()).toEqual([`${x.site.main!.id}`, `${x.site.main!.id}~m`]); } });
  it('מחבר שמיועד לפרופיל אחד נדחה עם הסבר', () => { const id = [...m.joints.values()].find((x) => x.family === 'web')!.id, q = derive({ ...p, joints: { [id]: { type: 'weld' } } }); expect(q.joints.get(id)!.error).toContain('מיתר כפול'); });
  it('באנליזה: שטח כפול ואינרציה אפקטיבית, ושינוי מרווח מיישן את הכוחות', () => { const k = M.model.elements.find((e) => e.member === 'T')!.profile, s = M.model.sections[k]!; near(s.A, 2 * 2170, 'A', 1e-9); near(s.Iz, 0.5 * 125.3 ** 2 * 2170 + 2 * mu(5800 / 66.5) * 1.07e6, 'Iz', 0.01); expect(derive(model({ ...T, gap: 100 })).analysisKey).not.toBe(m.analysisKey); });
  /** לחיצה אחידה במיתר העליון, בלי מומנטים */
  const forced = (N: number, own = new Map()) => memberReports([...m.byId.values()], m.joints, Object.fromEntries([['T', N], ['W1', 0], ['W2', 0]].map(([k, n]) => [k, { x: [0, 6000], f: { C1: [n, 0, 0, 0, 0, 0, n, 0, 0, 0, 0, 0] as number[] } }])), g, 'S275', own).get('T')!;
  it('נבדק כמיתר מורכב. במישור המסבך הצמתים מחזיקים, ומחוץ לו לא', () => { const r = forced(-300); expect(r.rows.map((x) => x.name)).toEqual(expect.arrayContaining(['פס קישור', 'מיתר כפול: פרופיל אחד בין הפסים'])); expect(r.L!.y).toBeLessThan(2700); near(r.L!.z, 6000, 'Lz', 0.03); expect(forced(-900).util).toBeGreaterThan(r.util); });
  it('פחות משלושה שדות בין תמיכות: אין מסקנה', () => { const r = forced(-300, new Map([['T', { z: 2000, why: 'פטות' }]])); expect(r.status).toBe('none'); expect(r.open[0]).toContain('3 שדות'); });
  it('בחירה בפרופיל השני או בפס בוחרת את האלמנט', () => { expect([twinOwner('T~m', m.byId), twinOwner('T~p3', m.byId), twinOwner('W1', m.byId), twinOwner('W1~m', m.byId)]).toEqual(['T', 'T', 'W1', 'W1~m']); });
  it('ההגדרה אינה חלה על פרופיל שאינו U', () => { const q = model(); q.elements = q.elements.map((e) => (e.id === 'T' ? { ...e, profile: 'SHS120x6' } : e)); expect(derive(q).byId.has('T~m')).toBe(false); });
});
it('פיצול המיתר: לכל חלק פרופיל שני משלו, בלי מזהה כפול', () => {
  const p = { ...model(), splices: { T: [3000] } } as Project, m = derive(p), ids = m.members.map((q) => q.id); expect(new Set(ids).size).toBe(ids.length); expect(ids.filter((x) => /^T(~\d+)?~m$/.test(x)).length).toBe(2);
});
it.each([false, true])('הגופים פונים פנימה והאגפים החוצה, mirror=%s', (mirror) => {
  const p = model(); p.elements = p.elements.map((e) => (e.id === 'B' ? { ...e, mirror } : e)); const m = derive(p), y = (id: string) => memberSolid(m.byId.get(id)!).startRing.map((q) => q.y), a = y('B'), b = y('B~m');
  for (const l of [a, b]) { const v = l.map(Math.abs); expect(Math.min(...v)).toBeCloseTo(40, 3); expect(Math.max(...v)).toBeCloseTo(110, 3); expect(v.filter((q) => Math.abs(q - 40) < 0.01).length).toBeGreaterThanOrEqual(2); expect(v.filter((q) => Math.abs(q - 45.5) < 0.01).length).toBeGreaterThanOrEqual(2); }
  expect(Math.sign(a[0]!)).toBe(-Math.sign(b[0]!)); expect(auditContacts(m).map((x) => x.message)).toEqual([]);
});
