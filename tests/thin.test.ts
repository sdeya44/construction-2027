import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { runChecks } from '../src/app/checks';
import { get, load, releaseRefusals, shownIssues } from '../src/app/store';
import { statuses } from '../src/checks/centre';
import { delta, effective, fbv, lamW, modes, stiffener, thinGeo, thinSection, type Geo } from '../src/checks/member/thin';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Project } from '../src/model/types';
import { designProps } from '../src/profiles/design';
import { catalogNames } from '../src/profiles/library';
import { sec } from '../src/profiles/sec';
import { sectionProps } from '../src/profiles/section';
import { proj, resultsFor } from './results';

const near = (a: number, b: number, t: number, n = '') => expect(Math.abs(a / b - 1), `${n} ${a} מול ${b}`).toBeLessThan(t);
const G = (n: string) => { const g = thinGeo(n); if (typeof g === 'string') throw new Error(g); return g; }, one = { M0: 1, M1: 1 }, Q = { x: 0, N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 };

/** מהמקורות מועתקות התוצאות בלבד */
describe('דוגמאות מפורסמות', () => {
  it('ULiège 2025: חתך C 239.4x64x17.67x1.43 בכפיפה, כל ערכי הביניים', () => {
    const g: Geo = { kind: 'C', hp: 237.97, bp: 62.57, cp: 16.96, t: 1.43, r: 0 }, E0 = 208192, s = stiffener(g, 424.44, 4, 1, 62.57 / 2, 0, E0), e = effective(g, 424.44, 'My', E0);
    near(s.be2, 29.27, 1e-3); near(s.ce, 16.96, 1e-3); near(s.X, 0.538, 2e-3); near(e.web.psi, -0.847, 1e-3); near(e.web.rho, 0.532, 2e-3); near(118.985 - e.v, 142.9, 1e-3); near(e.A, 437.29, 1e-3); near(e.Iy, 3527426, 1e-3); near(Math.min(...e.Wv), 24684.5, 1e-3);
  });
  it('ECCS TC7, דוגמה H: חתך C 102x120x26x2 בלחיצה ובציר החלש. אצלנו עד 10% לצד הבטוח', () => {
    // רדיוס 10, חמש פעמים העובי: תיקון הפינות המקורב של 5.1(4) גדול כאן במיוחד. בדוגמה הפינות מדויקות
    const g: Geo = { kind: 'C', hp: 100, bp: 118, cp: 25, t: 2, r: 10 }, o = effective(g, 355, 'gross'), n = effective(g, 355, 'N'), l = effective(g, 355, 'lip'), side = (a: number, b: number, k: string) => { expect(a / b, k).toBeLessThan(1.01); expect(a / b, k).toBeGreaterThan(0.9); };
    near(o.A, 734, 0.01); near(o.u, 50.96, 0.01); near(o.Iy, 139.1e4, 0.025); near(o.Iz, 140.45e4, 0.01);
    side(n.A, 467, 'A'); near(n.u, 42.72, 0.01); side(n.Iy, 87.24e4, 'Iy'); side(n.Iz, 94.8e4, 'Iz'); side(l.A, 686, 'A lip'); side(l.Iz, 122.49e4, 'Iz lip'); side(l.Wu[0], 25590, 'W web'); side(l.Wu[1], 17040, 'W lip');
  });
});

describe('חתך אפקטיבי', () => {
  const names = catalogNames().filter((g) => g.family === 'C' || g.family === 'Z').flatMap((g) => g.names);
  it('חתך מלא מול מצולע החתך, בכל הקטלוג', () => { let n = 0; for (const x of names) { const g = thinGeo(x); if (typeof g === 'string') continue; const e = effective({ ...g, r: 0 }, 235, 'gross'), D = designProps(x), P = sectionProps(sec(x).p.outline); n++; near(e.A, P.area, 0.02, x); near(e.Iy, P.Iy, 0.02, x); if (g.kind === 'Z') near(Math.abs(e.Iyz), Math.abs(D.Iyz), 0.05, x); } expect(n).toBeGreaterThan(20); });
  it('בכל הקטלוג: סופי, חיובי, לא גדול מהמלא, ויורד כשהפלדה חזקה יותר', () => {
    for (const x of names) { const g = thinGeo(x); if (typeof g === 'string') continue; const a = modes(x, g, 235), b = modes(x, g, 355); for (const k of ['N', 'My', 'web', 'lip'] as const) { for (const v of [a[k].A, ...a[k].Wv, ...a[k].Wu]) expect(v > 0 && Number.isFinite(v), `${x} ${k}`).toBe(true); expect(a[k].A).toBeLessThanOrEqual(a.gross.A * (1 + 1e-9)); expect(b[k].A).toBeLessThanOrEqual(a[k].A * (1 + 1e-9)); expect(Math.min(...a[k].Wv)).toBeLessThanOrEqual(Math.min(...a.gross.Wv) * (1 + 1e-9)); } }
  });
  it('גאומטריה מחוץ לסעיפים: סיבה ולא מספר', () => { expect(thinGeo('C150x50x5x2')).toContain('יחס שפה'); expect(thinGeo('Z200x80x2')).toContain('שפתיים'); expect(thinGeo('C200x130x30x2')).toContain('מחוץ לתחום'); expect(thinGeo('IPE200')).toContain('C או Z'); });
  it('לבדיקה מול חישוב נפרד ומול eurocodepy (engine/tests/thin.json)', () => {
    const o = ['C150x50x20x2', 'C200x70x20x2', 'Z200x80x20x2', 'Z200x80x20x3', 'Z250x80x20x1.5', 'C300x90x25x2'].flatMap((x) => [235, 355].map((fy) => { const g = G(x), r = (v: number) => Number(v.toPrecision(7)); return { x, fy, g, d: r(delta(g)), ...Object.fromEntries((['gross', 'N', 'My', 'web', 'lip'] as const).map((k) => { const e = effective(g, fy, k); return [k, { A: r(e.A), u: r(e.u), v: r(e.v), Iy: r(e.Iy), Iz: r(e.Iz), Iyz: r(e.Iyz), X: r(e.st?.X ?? 1) }]; })) }; })), f = 'engine/tests/thin.json';
    if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(o)); expect(JSON.parse(JSON.stringify(o))).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
});

describe('חוזק חתך', () => {
  const g = G('Z200x80x20x2'), S = (q: object, n = 'Z200x80x20x2') => thinSection(n, G(n), 275, one, { ...Q, ...q });
  it('כפיפה וגזירה מול חישוב ידני', () => {
    const W = Math.min(...modes('Z200x80x20x2', g, 275).My.Wv); near(S({ My: 1e6 }).held, 1e6 / (W * 275), 1e-9);
    // λw = 0.346·99·√(275/210000) = 1.24, fbv = 0.48·275/1.24
    const l = 0.346 * 99 * Math.sqrt(275 / 210000); near(lamW(198, 2, 275), l, 1e-9); near(S({ Vz: 10e3 }).shear, 10e3 / ((198 * 2 * 0.48 * 275) / l), 1e-9); expect(fbv(0.8, 275)).toBeCloseTo(159.5, 6); near(fbv(2, 275), (0.67 * 275) / 4, 1e-9);
  });
  it('Z חופשי לצד: המאמץ גדול יותר, כי הכיפוף אינו סביב ציר הגוף. ב-C אין הבדל', () => { const a = S({ My: 1e6 }), c = S({ My: 1e6 }, 'C150x50x20x2'); expect(a.free).toBeGreaterThan(1.8 * a.held); near(c.free, c.held, 1e-9); expect(S({ My: 1e6, Mz: 1e5 }, 'C150x50x20x2').free).toBeGreaterThan(c.held * 1.2); near(S({ My: 1e6, Mz: 1e5 }, 'C150x50x20x2').held, c.held, 1e-9); });
  it('גזירה מעל חצי היכולת מקטינה את הכפיפה', () => { const v = 1 / S({ Vz: 1 }).shear; near(S({ My: 1e6, Vz: 0.75 * v }).held - S({ My: 1e6 }).held, 0.25, 1e-6); near(S({ My: 1e6, Vz: 0.5 * v }).held, S({ My: 1e6 }).held, 1e-9); });
});

/** מומנט פרבולי בפטה אחת, בצירוף אחד */
const bent = (p: Project, id: string, My: number, Mz = 0): Project => {
  const r = resultsFor(p), M = buildAnalysisModel(p, derive(p)).model, c = M.combos![0]!.id, x = Array.from({ length: 13 }, (_, i) => i * 500); for (const k of Object.keys(r.members)) for (const n of Object.keys(r.members[k]!.f)) r.members[k]!.f[n]!.fill(0);
  r.members[id] = { x, f: Object.fromEntries(Object.keys(r.members[id]!.f).map((k) => [k, x.flatMap((q) => { const s = k === c ? (4 * q * (6000 - q)) / 36e6 : 0; return [0, 0, 0, 0, My * s, Mz * s]; })])) }; return { ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } };
};
describe('בסככה', () => {
  const p = proj('shed'), id = 'S1/PL0.2.1', rep = (q: Project, k = id) => derive(q).memberReports.get(k)!, W = Math.min(...modes('Z200x80x20x2', G('Z200x80x20x2'), 275).My.Wv), cap = (W * 275) / 1e6;
  it('כוחות נדרשים גם לאורך הפטות', () => { const M = buildAnalysisModel(p, derive(p)).model; expect(M.track).toContain(id); expect(new Set(M.track)).toEqual(new Set(M.elements.map((e) => e.member))); });
  it('עומדת בלי ריסון: עומדת במה שנבדק. עומדת רק עם ריסון: אין מסקנה. לא עומדת גם עם ריסון: כשל', () => {
    const a = rep(bent(p, id, -0.3 * cap)), b = rep(bent(p, id, -0.8 * cap)), c = rep(bent(p, id, -1.1 * cap)); expect([a.status, b.status, c.status]).toEqual(['partial', 'none', 'fail']); expect(b.open[0]).toMatch(/80%, ובלי ריסון \d+%.*אין מסקנה/); near(c.util, 1.1, 0.01); expect(c.rows[0]!.name).toContain('עם ריסון');
  });
  it('יציבות לעולם אינה מוצגת כנבדקה, ובעילוי נאמר איזה אגף לחוץ', () => { const up = rep(bent(p, id, 0.3 * cap)), dn = rep(bent(p, id, -0.3 * cap)); expect(up.open.join()).toMatch(/קריסה צידית-פיתולית לא נבדקה. בצירוף .* נלחץ האגף שהחיפוי אינו מחזיק/); expect(dn.open.join()).toContain('קריסה צידית-פיתולית לא נבדקה'); expect(dn.open.join()).not.toContain('שהחיפוי אינו מחזיק'); });
  it('פטה מחוץ לתחום הסעיפים: אין מסקנה', () => { const q = { ...p, overrides: { [id]: { profile: 'Z200x130x20x2' } } }; expect(rep(bent(q, id, 1))).toMatchObject({ status: 'none', rows: [] }); });
  it('כוח התמיכה מהמוט מכופף את הפטה, מול חישוב ידני', () => {
    const q = proj('shed'); q.objects[0]!.params = { ...q.objects[0]!.params, fly: 2 }; const r = resultsFor(q), c = Object.keys(Object.values(r.members)[0]!.f)[0]!; for (const k of Object.keys(r.members)) for (const n of Object.keys(r.members[k]!.f)) r.members[k]!.f[n]!.fill(0); const x = Array.from({ length: 21 }, (_, i) => i * 452); r.members['S1/F2.RL0'] = { x, f: Object.fromEntries(Object.keys(r.members['S1/F2.RL0']!.f).map((k) => [k, x.flatMap(() => [0, 0, 0, 0, k === c ? 150 : 0, 0])])) };
    const m = derive({ ...q, forces: { ...parseForces(JSON.stringify(r)), at: '' } }), f = m.memberReports.get('S1/FBL0.4.2')!.restraint!, J = m.joints.get('S1/FBL0.4.2:a')!, pur = m.memberReports.get(J.site.main!.id)!, w = pur.rows.find((x) => x.name.includes('כוח התמיכה'))!, a = 6000 - J.site.t > 3000 ? J.site.t : 6000 - J.site.t, M = (f.N / Math.SQRT2) * ((a * (6000 - a)) / 6000); expect(Number(/M=([\d.]+)/.exec(w.detail)![1])).toBeCloseTo(M / 1e6, 1); expect(w.util).toBeGreaterThan(M / (W * 275));
  });
  it('במרכז הבדיקות: לא מוצגת בלי הפעלה, כשל חוסם ייצור ואינו חוסם טיוטה, והבדיקה לעולם אינה "הושלם"', async () => {
    const st = () => { const s = get(); return statuses(s.p, s.m, s.env).find((c) => c.id === 'thin')!; }; load(bent(p, id, 2 * cap)); expect(st().state).toBe('not-run'); expect(shownIssues(get())).toEqual([]); expect(releaseRefusals(get(), 'production').some((r) => r.code === 'RELEASE_BLOCKED')).toBe(true); expect(releaseRefusals(get(), 'draft')).toEqual([]);
    await runChecks(['thin']); expect(st().state).toBe('fail'); expect(shownIssues(get()).map((i) => [i.code, i.elementId])).toEqual([['THIN', id]]); expect(st().why.join()).toContain('יציבות הפטות אינה מחושבת');
    load(bent(p, id, 0.1 * cap)); await runChecks(['thin']); expect(st().state).toBe('partial');
  });
});
