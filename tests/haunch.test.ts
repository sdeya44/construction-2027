import { describe, expect, it } from 'vitest';
import * as C from '../src/checks/ec3';
import { beffFlange, compound, eased, haunchRows, stressAt, teeBuckling, tipRule, tipWeb, type Haunch } from '../src/checks/member/haunch';
import { shapeOf } from '../src/checks/member/lib';
import type { Station } from '../src/checks/member/ec3-member';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import { strengthen } from '../src/connect/design';
import type { Project } from '../src/model/types';
import { proj, resultsFor } from './results';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a / b - 1), `${a} מול ${b}`).toBeLessThan(tol);
describe('ברך מול דוגמאות שפורסמו', () => {
  it('Steel Buildings in Europe חלק 4, נספח D, טבלה 2: IPE450 עם ברך', () => {
    const s = { h: 450, b: 190, tw: 9.4, tf: 14.6, A: 9880, Iy: 33740e4 }, q = { b: 210, tf: 17.2, tw: 9.4 };
    for (const [d, A, I, W] of [[503, 15045, 200500e4, 4055e3], [378, 13870, 144031e4, 3348e3], [252, 12686, 98115e4, 2685e3], [126, 11501, 62258e4, 2074e3]] as const) { const c = compound(s, q, d, false); near(c.A, A, 0.002); near(c.I, I, 0.01); /* הדוגמה מודדת עד אמצע האגף העליון, ולא עד פניו */ near(c.I / (s.h + d - c.out - s.tf / 2), W, 0.005); }
  });
  it('SCI P397, נספח D: חתך 1, ומוט שקול בלחיצה', () => {
    const s = { h: 536.7, b: 210, tw: 10.8, tf: 17.4, A: 12900, Iy: 61500e4 }, q = { b: 229, tf: 19.6, tw: 11.9 }, t = teeBuckling(s, q, 913 - 536.7, 2773, 210, 345, { M0: 1, M1: 1 }); near(t.N, 1310e3, 0.005); near(t.i, 56, 0.01); near(t.X, 0.77, 0.01); near(t.Rd, 1657e3, 0.015);
  });
  it('New Steel Construction, אפריל 2023: 480 kNm בקצה הברך של 457×191×67', () => {
    const s = { h: 453.4, b: 189.9, tw: 8.5, tf: 12.7, r: 10.2, A: 8550, Iy: 29380e4 }, c = compound(s, { b: 189.9, tf: 12.7, tw: 8.5 }, 0, true), sig = stressAt(c, 0, 480e6, c.mid); near(sig, 219, 0.01); near(sig * c.Af, 533e3, 0.01); near(sig * c.Af * Math.tan((8 * Math.PI) / 180), 74e3, 0.02);
    near(beffFlange(s, 12.7, 355, 355), 118, 0.005); expect(tipRule(s, 189.9, 12.7, { fy: 355, fu: 470, bw: 0.9 }, { fy: 355, fu: 470, bw: 0.9 })).toBeCloseTo(143.4 / 117.8, 2);
  });
});
describe('שיווי משקל ומקרי קצה', () => {
  const s = shapeOf('IPE450')!, q: Haunch = { x0: 280, x1: 1630, h: 403, b: 190, tf: 16, tw: 10, aW: 5, aT: 11.2, alpha: 0.29, side: -1, stiff: false }, st = (M: number, N = 0): Station[] => [0, 9000].map((x) => ({ x, N, Vy: 0, Vz: 0, Mx: 0, My: M, Mz: 0 })), g = { M0: 1, M1: 1 }, rows = (h: Haunch, l: Station[]) => Object.fromEntries(haunchRows(s, h, l, 3000, 'S275', g).map((r) => [r.key, r]));
  it('המאמצים בחתך המורכב מחזירים את הכוח ואת המומנט', () => {
    const c = compound(s, q, 300, true), N = 80e3, M = 150e6; let F = 0, m = 0; const add = (A: number, z: number, I: number) => { F += A * stressAt(c, N, M, z - c.z); m += A * stressAt(c, N, M, z - c.z) * z + ((M - N * c.z) / c.I) * I; };
    add(s.A, 0, s.Iy); add(q.b * q.tf, s.h / 2 + 300 - 8, (q.b * q.tf ** 3) / 12); add(q.tw * 284, s.h / 2 + 142, (q.tw * 284 ** 3) / 12); near(F, N, 1e-9); near(m, M, 1e-9);
  });
  it('כוח ניצב ביד, וכיוון הפוך נבדק במתיחה', () => {
    const a = rows(q, st(150e6)), c = compound(s, q, 0, true), F = (150e6 * c.mid * c.Af) / c.I, T = F * Math.tan(0.29); expect(a.hp!.detail).toContain(`${(T / 1e3).toFixed(0)} kN מול`); expect(a.hp!.ref).toContain('6.2.6.2'); expect(a.hb).toBeTruthy();
    const b = rows(q, st(-150e6)); expect(b.hp!.ref).toContain('4.10'); expect(b.hb).toBeUndefined(); expect(b.hw).toBeUndefined(); expect(b.hs!.detail).toContain('מתיחה');
  });
  it('מקשחים מחליפים את בדיקת הגוף, וברך בצד השני רואה סימן הפוך', () => { expect(rows({ ...q, stiff: true }, st(150e6)).hp).toBeUndefined(); expect(rows({ ...q, side: 1 }, st(-150e6)).hs!.util).toBeCloseTo(rows(q, st(150e6)).hs!.util, 9); });
  it('גוף הברך: המאמץ הגדול יכול להיות גם בצד הקורה, ואז היחס מתהפך', () => { const r = rows(q, st(1e3, -200e3)).hw!; expect(Number(/ψ=(-?[\d.]+)/.exec(r.detail)![1])).toBeLessThanOrEqual(1); expect(r.util).toBeLessThan(1); });
  it('מאמץ לאורך הגוף מעל 0.7fy מקטין את ההתנגדות', () => { const r = (x: number) => tipWeb(s, 16, 11.2, 0.29, 275, x); expect(r(100)).toBe(r(192)); near(r(250) / r(100), 1.7 - 250 / 275, 1e-9); });
});
describe('הקורה בקטע הברך: מומנט שקול', () => {
  const s = shapeOf('IPE450')!, fy = 355, q: Haunch = { x0: 0, x1: 2740, h: 503, b: 210, tf: 17.2, tw: 9.4, aW: 5, aT: 10, alpha: Math.atan(503 / 2740), side: -1, stiff: false }, St = (x: number, My: number, N = 0): Station => ({ x, N, Vy: 0, Vz: 0, Mx: 0, My, Mz: 0 }), W = s.Wply * fy;
  const pub = [[0, 661, 1440], [685, 562, 1189], [1370, 471, 953], [2055, 383, 736]] as const, line = [...pub.map(([x, M]) => St(x, M * 1e6)), St(2740, 298e6), St(8000, -300e6)], at = (l: Station[], x: number) => l.find((p) => Math.abs(p.x - x) < 1)!;
  it('Steel Buildings in Europe חלק 4, נספח D: הניצול האלסטי בארבעת החתכים', () => {
    // אגף הברך מחולק כאן ב-cos² של השיפוע, 1.034, והמקור אינו מחלק. מודול החתך שם נמדד עד אמצע האגף
    const e = eased(s, q, line, s.Wply, fy, fy); for (const [x, M, Rd] of pub) { const u = at(e, x).My / W, v = M / Rd; expect(u / v, `${x}: ${u} מול ${v}`).toBeGreaterThan(0.97); expect(u / v, `${x}: ${u} מול ${v}`).toBeLessThan(1.06); }
  });
  it('בקצה הברך ואחריה המומנט מלא, ולפניו לעולם לא יותר מהמומנט בפועל', () => {
    const e = eased(s, q, line, s.Wply, fy, fy); expect(at(e, 2740).My).toBe(298e6); expect(at(e, 8000).My).toBe(-300e6); for (const p of line) expect(Math.abs(at(e, p.x).My)).toBeLessThanOrEqual(Math.abs(p.My));
    const off = eased(s, q, [St(0, 400e6, -50e3), St(9000, 0, -50e3)], s.Wply, fy, fy), tip = at(off, 2740); expect(tip.My).toBeCloseTo(400e6 * (1 - 2740 / 9000), 0); expect(tip.N).toBe(-50e3);
  });
  it('בתוך העמוד נלקח המומנט בתחילת הברך. ברך זעירה כמעט אינה מקלה, וסימן הפוך נשאר הפוך', () => {
    const e = eased(s, { ...q, x0: 280, x1: 3020 }, line, s.Wply, fy, fy); expect(at(e, 0).My).toBe(at(e, 280).My);
    const t = eased(s, { ...q, h: 15, alpha: 0.005 }, [St(0, 500e6), St(8000, 500e6)], s.Wply, fy, fy); near(at(t, 0).My, 500e6, 0.02); const r = eased(s, q, line.map((p) => ({ ...p, My: -p.My })), s.Wply, fy, fy); expect(at(r, 0).My).toBeCloseTo(-at(eased(s, q, line, s.Wply, fy, fy), 0).My, 0);
  });
});
describe('הברך בסככה', () => {
  const p = proj('shed'), id = 'S1/F2.RL0', bent = (q: Project, M: number): Project => { const r = resultsFor(q); for (const k of Object.keys(r.members)) if (k.includes('.R')) for (const c of Object.keys(r.members[k]!.f)) r.members[k]!.f[c]!.forEach((_, i, a) => { a[i] = i % 6 === 4 ? M : 0; }); return { ...q, forces: { ...parseForces(JSON.stringify(r)), at: '' } }; };
  it('קצה האגף מרותך לקורה, וכל השורות מגיעות לדוח הקורה', () => {
    const m = derive(bent(p, 60)), J = [...m.joints.values()].find((j) => j.type?.key === 'haunch' && j.site.sec.id === id)!, r = m.memberReports.get(id)!; expect(J.problems).toEqual([]); expect(J.b!.welds.some((w) => w.between[0].endsWith('#hf') && w.between[1] === id)).toBe(true);
    const n = r.rows.filter((x) => x.name.startsWith('ברך')).map((x) => x.name); expect(n.length).toBe(6); expect(r.open.join()).toContain('4.3.2.1(3)');
  });
  it('אגף רחב ודק: כלל 4.10(3) דורש מקשחים, והחיזוק מוסיף אותם בלי התנגשות', () => {
    const q = { ...bent(proj('shed', { objects: [{ ...p.objects[0]!, params: { ...p.objects[0]!.params, rafter: 'HEA240', column: 'HEB300' } }] }), 60) }, m = derive(q), J = [...m.joints.values()].find((j) => j.type?.key === 'haunch' && j.site.sec.id === id)!; expect(J.report!.rows.find((x) => x.name.startsWith('קצה הברך'))!.util).toBeGreaterThan(1);
    const c = strengthen(q, J.id)!; expect(c.choice.params!.tip).toBe(true); const n = derive({ ...q, joints: { [J.id]: c.choice } }).joints.get(J.id)!; expect(n.problems).toEqual([]); expect(n.plates.filter((x) => x.key.startsWith('T')).length).toBe(2);
  });
  it('קצה הברך של הנתונים הוא קצה הגוף במודל', () => { const m = derive(p), J = [...m.joints.values()].find((j) => j.type?.key === 'haunch' && j.site.sec.id === id)!, h = J.type!.haunch!(J.site, { v: J.params, n: (k: string) => Number(J.params[k]), b: (k: string) => J.params[k] === true, s: String } as never)!; expect(h.x1).toBeGreaterThan(h.x0 + 900); expect(h.x0).toBeGreaterThan(100); expect(h.x0).toBeLessThan(200); expect(h.side).toBe(-1); expect(C.steel('S275', h.tf).fy).toBeGreaterThan(200); });
});
