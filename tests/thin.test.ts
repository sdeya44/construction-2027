import { newBasis, resolve } from '../src/basis';
import { connection, flexural, rotational, shearS } from '../src/checks/member/sheeting';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { runChecks } from '../src/app/checks';
import { get, load, releaseRefusals, shownIssues } from '../src/app/store';
import { statuses } from '../src/checks/centre';
import { chiFz, delta, effective, fbv, freeCheck, freeFlange, kappa, kh, lamW, lfz, modes, Rof, shearNeed, spring, stiffener, strongAxis, thinGeo, thinSection, warping, type Geo } from '../src/checks/member/thin';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Project } from '../src/model/types';
import { designProps } from '../src/profiles/design';
import { catalogNames } from '../src/profiles/library';
import { sec } from '../src/profiles/sec';
import { sectionProps } from '../src/profiles/section';
import { proj, resultsFor, withValues } from './results';

const near = (a: number, b: number, t: number, n = '') => expect(Math.abs(a / b - 1), `${n} ${a} מול ${b}`).toBeLessThan(t);
const G = (n: string) => { const g = thinGeo(n); if (typeof g === 'string') throw new Error(g); return g; }, one = { M0: 1, M1: 1 }, Q = { x: 0, N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 };

/** מהמקורות מועתקות התוצאות בלבד */
describe('דוגמאות מפורסמות', () => {
  it('ULiège 2025: חתך C 239.4x64x17.67x1.43 בכפיפה, כל ערכי הביניים', () => {
    const g: Geo = { kind: 'C', hp: 237.97, bp: 62.57, cp: 16.96, t: 1.43, r: 0 }, E0 = 208192, s = stiffener(g, 424.44, 4, 1, 62.57 / 2, 0, E0), e = effective(g, 424.44, 'My', E0);
    near(s.be2, 29.27, 1e-3); near(s.ce, 16.96, 1e-3); near(s.X, 0.538, 2e-3); near(e.web.psi, -0.847, 1e-3); near(e.web.rho, 0.532, 2e-3); near(118.985 - e.v, 142.9, 1e-3); near(e.A, 437.29, 1e-3); near(e.Iy, 3527426, 1e-3); near(Math.min(...e.Wv), 24684.5, 1e-3);
  });
  it('SCIA Benchmark 43, פטה KU80/40x3 פשוטה בעילוי: קפיץ, R, אורך קריסה, χ, κR והניצול לפי (10.7)', () => {
    // a=20, CD=0.4064 kNm/m, bmod=a. Mfz בדוגמה הוא פתרון מדויק של קורה על קפיצים (0.22202 גם ב-engine/tests). טבלה 10.1 נותנת 5.8% יותר, לצד הבטוח
    const K = spring(80, 3, 406.4, 20), R = Rof(K, 3000, 24074), l = lfz(R, 3000, true), X = chiFz(l / Math.sqrt(24074 / 149.97) / (Math.PI * Math.sqrt(210000 / 390))), M0 = ((32.67 / 80) * 7.5022 * 3000 ** 2) / 8, M = 0.222e6;
    near(K, 0.0618854, 1e-4); near(R, 10.179, 1e-3); near(l, 952.933, 1e-4); near(X, 0.68025, 1e-4); near((kappa(R, true) * M0) / M, 1.058, 0.002); near((8.44e6 / 10433.19 / X + M / 1017.5) / 390, 3.61, 0.005);
  });
  it('ECCS TC7, דוגמה H: חתך C 102x120x26x2 בלחיצה. אצלנו עד 10% לצד הבטוח', () => {
    // רדיוס 10, חמש פעמים העובי: תיקון הפינות המקורב של 5.1(4) גדול כאן במיוחד. בדוגמה הפינות מדויקות
    const g: Geo = { kind: 'C', hp: 100, bp: 118, cp: 25, t: 2, r: 10 }, o = effective(g, 355, 'gross'), n = effective(g, 355, 'N'), side = (a: number, b: number, k: string) => { expect(a / b, k).toBeLessThan(1.01); expect(a / b, k).toBeGreaterThan(0.9); };
    near(o.A, 734, 0.01); near(o.u, 50.96, 0.01); near(o.Iy, 139.1e4, 0.025); near(o.Iz, 140.45e4, 0.01);
    side(n.A, 467, 'A'); near(n.u, 42.72, 0.01); side(n.Iy, 87.24e4, 'Iy'); side(n.Iz, 94.8e4, 'Iz');
  });
});

describe('חתך אפקטיבי', () => {
  const names = catalogNames().filter((g) => g.family === 'C' || g.family === 'Z').flatMap((g) => g.names);
  it('חתך מלא מול מצולע החתך, בכל הקטלוג', () => { let n = 0; for (const x of names) { const g = thinGeo(x); if (typeof g === 'string') continue; const e = effective({ ...g, r: 0 }, 235, 'gross'), D = designProps(x), P = sectionProps(sec(x).p.outline); n++; near(e.A, P.area, 0.02, x); near(e.Iy, P.Iy, 0.02, x); if (g.kind === 'Z') near(Math.abs(e.Iyz), Math.abs(D.Iyz), 0.05, x); } expect(n).toBeGreaterThan(20); });
  it('בכל הקטלוג: סופי, חיובי, לא גדול מהמלא, ויורד כשהפלדה חזקה יותר', () => {
    for (const x of names) { const g = thinGeo(x); if (typeof g === 'string') continue; const a = modes(x, g, 235), b = modes(x, g, 355); for (const k of ['N', 'My'] as const) { for (const v of [a[k].A, ...a[k].Wv]) expect(v > 0 && Number.isFinite(v), `${x} ${k}`).toBe(true); expect(a[k].A).toBeLessThanOrEqual(a.gross.A * (1 + 1e-9)); expect(b[k].A).toBeLessThanOrEqual(a[k].A * (1 + 1e-9)); expect(Math.min(...a[k].Wv)).toBeLessThanOrEqual(Math.min(...a.gross.Wv) * (1 + 1e-9)); } }
  });
  it('גאומטריה מחוץ לסעיפים: סיבה ולא מספר', () => { expect(thinGeo('C150x50x5x2')).toContain('יחס שפה'); expect(thinGeo('Z200x80x2')).toContain('שפתיים'); expect(thinGeo('C200x130x30x2')).toContain('מחוץ לתחום'); expect(thinGeo('IPE200')).toContain('C או Z'); });
  it('לבדיקה מול חישוב נפרד ומול eurocodepy (engine/tests/thin.json)', () => {
    const o = ['C150x50x20x2', 'C200x70x20x2', 'Z200x80x20x2', 'Z200x80x20x3', 'Z250x80x20x1.5', 'C300x90x25x2'].flatMap((x) => [235, 355].map((fy) => { const g = G(x), r = (v: number) => Number(v.toPrecision(7)); return { x, fy, g, d: r(delta(g)), ...Object.fromEntries((['gross', 'N', 'My'] as const).map((k) => { const e = effective(g, fy, k); return [k, { A: r(e.A), u: r(e.u), v: r(e.v), Iy: r(e.Iy), Iz: r(e.Iz), Iyz: r(e.Iyz), X: r(e.st?.X ?? 1) }]; })) }; })), f = 'engine/tests/thin.json';
    if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(o)); expect(JSON.parse(JSON.stringify(o))).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
});

describe('חוזק חתך', () => {
  const z = 'Z200x80x20x2', g = G(z), m = modes(z, g, 275), W = Math.min(...m.My.Wv), S = (q: object) => thinSection(m, g, 275, one, { ...Q, ...q });
  it('כפיפה וגזירה מול חישוב ידני', () => {
    near(S({ My: 1e6 }).bend, 1e6 / (W * 275), 1e-9);
    // λw = 0.346·99·√(275/210000) = 1.24, fbv = 0.48·275/1.24
    const l = 0.346 * 99 * Math.sqrt(275 / 210000); near(lamW(198, 2, 275), l, 1e-9); near(S({ Vz: 10e3 }).shear, 10e3 / ((198 * 2 * 0.48 * 275) / l), 1e-9); expect(fbv(0.8, 275)).toBeCloseTo(159.5, 6); near(fbv(2, 275), (0.67 * 275) / 4, 1e-9);
  });
  it('גזירה מעל חצי היכולת מקטינה את הכפיפה', () => { const v = 1 / S({ Vz: 1 }).shear; near(S({ My: 1e6, Vz: 0.75 * v }).bend - S({ My: 1e6 }).bend, 0.25, 1e-6); near(S({ My: 1e6, Vz: 0.5 * v }).bend, S({ My: 1e6 }).bend, 1e-9); });
  it('קריסה בציר החזק מול חישוב ידני', () => {
    // λ = √(Aeff·fy·L²/(π²·E·Iy)), עקומה c
    const l = Math.sqrt((m.N.A * 275 * 6000 ** 2) / (Math.PI ** 2 * 210000 * m.gross.Iy)), F = 0.5 * (1 + 0.49 * (l - 0.2) + l * l), X = 1 / (F + Math.sqrt(F * F - l * l)), r = strongAxis(m, 275, one, 20e3, 3e6, 6000); near(r.X, X, 1e-6); near(r.util, (20e3 / (X * m.N.A * 275)) ** 0.8 + (3e6 / (W * 275)) ** 0.8, 1e-6); expect(r.util).toBeGreaterThan(20e3 / (X * m.N.A * 275) + 3e6 / (W * 275));
  });
});

describe('האגף החופשי, 10.1', () => {
  const g = G('Z200x80x20x2'), m = modes('Z200x80x20x2', g, 275);
  it('עיוות מלוכד ומרכז גזירה מול הנוסחאות הסגורות', () => {
    const z: Geo = { kind: 'Z', hp: 200, bp: 80, cp: 1e-6, t: 2, r: 0 }, c = (cp: number): Geo => ({ ...z, kind: 'C', cp }); near(warping(z).Iw, (2 * 80 ** 3 * 200 ** 2 * (80 + 2 * 200)) / (12 * (2 * 80 + 200)), 1e-4); near(warping(c(1e-6)).Iw, ((2 * 80 ** 3 * 200 ** 2) / 12) * ((3 * 80 + 2 * 200) / (6 * 80 + 200)), 1e-4); near(warping(c(1e-6)).e, (3 * 80 ** 2) / (6 * 80 + 200), 1e-4);
    // עם שפתיים: e = b²h²t/(4Iy)·(1 + 2c/b − 8c³/(3bh²))
    const l = c(20), I = effective(l, 235, 'gross').Iy; near(warping(l).e, ((80 ** 2 * 200 ** 2 * 2) / (4 * I)) * (1 + 40 / 80 - (8 * 20 ** 3) / (3 * 80 * 200 ** 2)), 1e-6);
  });
  it('הכוח הצידי ב-Z: h·t(b²+2cb−2c²b/h)/(4Iy), ובעילוי פחות a/h', () => { const { hp: h, bp: b, cp: c, t } = g, k0 = (h * t * (b * b + 2 * c * b - (2 * c * c * b) / h)) / (4 * effective({ ...g, r: 0 }, 275, 'gross').Iy); near(kh(g, m, 0, true), k0, 0.001); near(kh(g, m, 50, true), Math.abs(k0 - 50 / 200), 0.01); expect(kh(g, m, 40, false)).toBeGreaterThanOrEqual(kh(g, m, 40, true)); });
  it('אגף חופשי בלי שפה ובלי עיגול, מול חישוב ידני', () => { const F = freeFlange({ kind: 'C', hp: 200, bp: 80, cp: 1e-9, t: 2, r: 0 }), u = (160 * 40) / 240; near(F.A, 240, 1e-6); near(F.I, (2 * 80 ** 3) / 12 + 160 * (40 - u) ** 2 + 80 * u * u, 1e-6); });
  it('הקשיחות הנדרשת מול חישוב ידני של (10.1a)', () => { const k = (Math.PI / 6000) ** 2; near(shearNeed(g, m, 1000, 6000), ((210000 * warping(g).Iw * k + 81e6 + 210000 * m.gross.Iz * k * 0.25 * 200 ** 2) * 70) / 200 ** 2, 1e-9); });
  it('פחות ריסון, מפתח ארוך יותר או לחיצה: ניצול גדול יותר. בלי קפיץ: מפתח מלא', () => {
    const u = (o = {}) => freeCheck(g, m, 275, one, { Mf: 5e6, C: 0, q: 1.1, la: 6000, simple: true, CD: 2000, a: 40, ...o }).util; expect(u({ CD: 500 })).toBeGreaterThan(u()); expect(u({ la: 9000 })).toBeGreaterThan(u()); expect(u({ C: 5e3 })).toBeGreaterThan(u()); expect(u({ simple: false })).toBeGreaterThan(u()); expect(lfz(0, 6000, false)).toBe(6000); expect(Number.isFinite(u({ CD: 0 }))).toBe(true);
    for (const R of [0, 1, 5, 20, 40, 200, 1e4]) expect(lfz(R, 6000, true), `${R}`).toBeLessThanOrEqual(lfz(Math.min(R, 200), 6000, false) * 1.001);
  });
  it('לבדיקה מול פתרון נומרי של קורה על קפיצים (engine/tests/thin-free.json)', () => {
    const f = 'engine/tests/thin-free.json', r = (v: number) => Number(v.toPrecision(7)), o = { R: [0, 0.5, 2, 10, 40, 150].map((R) => ({ R, simple: r(lfz(R, 1, true)), uniform: r(lfz(R, 1, false)), k: r(kappa(R, true)), ks: r(kappa(R, false)) })), kh: ['Z200x80x20x2', 'C150x50x20x2'].map((x) => { const q = G(x), M = modes(x, q, 235); return { x, g: q, Iy: r(M.gross.Iy), k0: r(kh(q, M, 0, true)) }; }) };
    if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(o)); expect(JSON.parse(JSON.stringify(o))).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
});

/** מומנט פרבולי בפטה אחת, בצירוף אחד */
const bent = (p: Project, id: string, My: number, Mz = 0): Project => {
  const r = resultsFor(p), M = buildAnalysisModel(p, derive(p)).model, c = M.combos![0]!.id, x = Array.from({ length: 13 }, (_, i) => i * 500); for (const k of Object.keys(r.members)) for (const n of Object.keys(r.members[k]!.f)) r.members[k]!.f[n]!.fill(0);
  r.members[id] = { x, f: Object.fromEntries(Object.keys(r.members[id]!.f).map((k) => [k, x.flatMap((q) => { const s = k === c ? (4 * q * (6000 - q)) / 36e6 : 0; return [0, 0, 0, 0, My * s, Mz * s]; })])) }; return { ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } };
};
describe('בסככה', () => {
  const p = proj('shed'), id = 'S1/PL0.2.1', rep = (q: Project, k = id) => derive(q).memberReports.get(k)!, W = Math.min(...modes('Z200x80x20x2', G('Z200x80x20x2'), 275).My.Wv), cap = (W * 275) / 1e6;
  it('כוחות נדרשים גם לאורך הפטות', () => { const M = buildAnalysisModel(p, derive(p)).model; expect(M.track).toContain(id); expect(new Set(M.track)).toEqual(new Set(M.elements.map((e) => e.member))); });
  const clad = (q: Project, S = 1e6, C = 3000): Project => ({ ...q, basis: withValues(q.basis, { roofS: S, roofC: C }, 'יצרן') });
  const soft = (q: Project): Project => ({ ...q, basis: withValues(q.basis, { sheetE: '2', sheetH: 100 }) });
  it('S ו-CD מהפח, מול חישוב ידני של (10.1b), (10.16) ו-(10.17)', () => {
    const q = resolve(newBasis()).thin.sheet; expect(q).toEqual({ t: 0.6, zinc: 0.04, h: 38, pitch: 200, every: 1, at: 'trough' });
    // 1000·√(0.56³)=419.07; 50+10·∛12000=278.94; ·1500/38
    near(shearS(q, 12000, 1500) / 1e3, (419.07 * 278.94 * 1500) / 38 / 1e3, 0.001); near(shearS({ ...q, every: 2 }, 12000, 1500), 0.2 * shearS(q, 12000, 1500), 1e-9);
    // 2600·0.67²·0.8^1.5·(185/200)
    near(connection(q, 67)!, 2600 * 0.4489 * 0.71554 * 0.925, 0.001); near(connection({ ...q, every: 2 }, 67)! / connection(q, 67)!, 17 / 26, 1e-9); expect(connection({ ...q, at: 'crest' }, 67)).toBeNull(); expect(rotational({ ...q, at: 'crest' }, 67, 1500)).toBeNull();
    near(1 / rotational(q, 67, 1500)!, 1 / connection(q, 67)! + 1 / flexural(q, 1500), 1e-9);
  });
  it('בלי ערך מהיצרן: בעילוי נלקח CD מהטבלה, ובכבידה אפס, כי הנוסחה אינה תקפה לפח דק', () => { const a = rep(bent(p, id, 0.3 * cap)), t = a.rows.find((r) => r.name.includes('האגף החופשי'))!.detail; expect(t).toMatch(/CD=[1-9]/); expect(a.status).not.toBe('none'); expect(a.open.join()).toContain('עוד לא אושר מול היצרן'); });
  it('חיפוי רך מהנדרש, לפי הפח שבהגדרות: אין מסקנה, גם בניצול נמוך, ונאמר מה חסר. כשל נשאר כשל', () => {
    for (const k of [-0.3, 0.3]) { const a = rep(soft(bent(p, id, k * cap))); expect(a.status).toBe('none'); expect(a.open[0]).toMatch(/קשיחות הגזירה של חיפוי הגג, \d+\.\d kN לפי הפח.*קטנה מהנדרש, \d+\.\d kN/); expect(a.rows.some((r) => r.name.includes('האגף החופשי'))).toBe(false); expect(a.open[0]!.includes('נלחץ האגף החופשי')).toBe(k > 0); }
    const c = rep(soft(bent(p, id, -1.1 * cap))); expect(c.status).toBe('fail'); near(c.util, 1.1, 0.01);
  });
  it('עם נתונים: כבידה נשארת בחוזק החתך, עילוי נבדק באגף החופשי. חיפוי רך מדי: אין מסקנה', () => {
    const dn = rep(clad(bent(p, id, -0.5 * cap))), up = rep(clad(bent(p, id, 0.5 * cap))), soft = rep(clad(bent(p, id, 0.3 * cap), 1)); near(dn.util, 0.5, 0.01); expect(dn.status).toBe('partial'); expect(dn.rows.some((r) => r.name.includes('האגף החופשי'))).toBe(false);
    const w = up.rows[0]!; expect(w.name).toContain('האגף החופשי'); const g = G('Z200x80x20x2'), m = modes('Z200x80x20x2', g, 275); near(w.util, freeCheck(g, m, 275, one, { Mf: 0.5 * cap * 1e6, C: 0, q: (8 * 0.5 * cap * 1e6) / 36e6, la: 6000, simple: true, CD: 3000, a: 0.5 * g.bp }).util, 0.005); expect(w.util).toBeGreaterThan(0.5);
    expect(soft.status).toBe('none'); expect(soft.open[0]).toContain('קטנה מהנדרש'); expect(up.open.join()).toContain('לפי נתוני המתכנן');
  });
  it('נתוני הגג אינם מחזיקים את פטות הקיר', () => { const q = proj('shed'), w = 'S1/W0.0.1', r = rep(clad(soft(bent(q, w, 0.1))), w); expect(r.status).toBe('none'); expect(r.open[0]).toContain('חיפוי הקיר'); });
  it('כבידה עם לחיצה: קריסה בציר החזק, והאגף החופשי נבדק רק היכן שהוא לחוץ', () => { const q = bent(p, id, -0.2 * cap), F = q.forces!.members![id]!; for (const a of Object.values(F.f)) for (let i = 0; i < a.length; i += 6) if (a[i + 4]! || i === 0) a[i] = -10; const r = rep(clad(q)); expect(r.rows.map((x) => x.name).join()).toContain('קריסה בציר החזק'); expect(r.rows.find((x) => x.name.includes('האגף החופשי'))!.detail).toContain('N=-10.0 kN'); });
  it('פטה רציפה: המומנט המרבי במפתח מחושב גם כשהוא נופל בין התחנות', () => {
    // שני מפתחים של 5 מ', q=1: שיא של 9qL²/128 ב-3L/8. התחנות הן התחלה, אמצע וסוף
    const c0 = proj('canopy'), c = { ...c0, basis: withValues(c0.basis, { wind: false }) }, k = 'S1/P2.0', r = resultsFor(c), M = buildAnalysisModel(c, derive(c)).model, n = M.combos![0]!.id, m1 = (x: number) => -(0.375 * 5 * x - (x * x) / 2), ml = [0, 2.5, 5, 5, 7.5, 10].map((x) => m1(x > 5 ? 10 - x : x)); r.members[k] = { x: [250, 2750, 5250, 5250, 7750, 10250], f: Object.fromEntries(Object.keys(r.members[k]!.f).map((q) => [q, ml.flatMap((v) => [0, 0, 0, 0, q === n ? v : 0, 0])])) };
    const o = rep({ ...clad({ ...c, forces: { ...parseForces(JSON.stringify(r)), at: '' } }) }, k), g = G('C150x50x20x2'), W1 = Math.min(...modes('C150x50x20x2', g, 275).My.Wv); near(o.rows.find((x) => x.name.includes('כפיפה וכוח'))!.util, 25e6 / 8 / (W1 * 275), 0.01); expect(o.open.join()).toContain('המקרה המחמיר'); expect(o.rows.some((x) => x.name.includes('האגף החופשי'))).toBe(true);
  });
  it('פטה מחוץ לתחום הסעיפים: אין מסקנה', () => { const q = { ...p, overrides: { [id]: { profile: 'Z200x130x20x2' } } }; expect(rep(bent(q, id, 1))).toMatchObject({ status: 'none', rows: [] }); });
  it('כוח התמיכה מהמוט מכופף את הפטה, מול חישוב ידני', () => {
    const q = proj('shed'); q.objects[0]!.params = { ...q.objects[0]!.params, fly: 2 }; const r = resultsFor(q), c = Object.keys(Object.values(r.members)[0]!.f)[0]!; for (const k of Object.keys(r.members)) for (const n of Object.keys(r.members[k]!.f)) r.members[k]!.f[n]!.fill(0); const x = Array.from({ length: 21 }, (_, i) => i * 452); r.members['S1/F2.RL0'] = { x, f: Object.fromEntries(Object.keys(r.members['S1/F2.RL0']!.f).map((k) => [k, x.flatMap(() => [0, 0, 0, 0, k === c ? 150 : 0, 0])])) };
    const m = derive({ ...q, forces: { ...parseForces(JSON.stringify(r)), at: '' } }), f = m.memberReports.get('S1/FBL0.4.2')!.restraint!, J = m.joints.get('S1/FBL0.4.2:a')!, pur = m.memberReports.get(J.site.main!.id)!, w = pur.rows.find((x) => x.name.includes('כוח התמיכה'))!, a = 6000 - J.site.t > 3000 ? J.site.t : 6000 - J.site.t, M = (f.N / Math.SQRT2) * ((a * (6000 - a)) / 6000); expect(Number(/M=([\d.]+)/.exec(w.detail)![1])).toBeCloseTo(M / 1e6, 1); expect(w.util).toBeGreaterThan(M / (W * 275));
  });
  it('במרכז הבדיקות: לא מוצגת בלי הפעלה, כשל חוסם ייצור ואינו חוסם טיוטה, והבדיקה לעולם אינה "הושלם"', async () => {
    const st = () => { const s = get(); return statuses(s.p, s.m, s.env).find((c) => c.id === 'thin')!; }; load(bent(p, id, 2 * cap)); expect(st().state).toBe('not-run'); expect(shownIssues(get())).toEqual([]); expect(releaseRefusals(get(), 'production').some((r) => r.code === 'RELEASE_BLOCKED')).toBe(true); expect(releaseRefusals(get(), 'draft')).toEqual([]);
    await runChecks(['thin']); expect(st().state).toBe('fail'); expect(shownIssues(get()).map((i) => [i.code, i.elementId])).toEqual([['THIN', id]]); expect(st().why.join()).toContain('רק כשנמסרה קשיחות החיפוי');
    load(bent(clad(p), id, 0.1 * cap)); await runChecks(['thin']); expect(st().state).toBe('partial');
  });
});
