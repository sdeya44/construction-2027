import { describe, expect, it } from 'vitest';
import * as C from '../src/checks/ec3';
import { endPlateResistance } from '../src/checks/endplate';
import { derive } from '../src/connect/engine';
import { toCase } from '../src/connect/forces';
import { RIGID, withValues } from './results';
import { newProject } from '../src/model/defaults';
import type { EndForces, JointLoads, Project } from '../src/model/types';
import { buildStructure, defaultParams, generatorOf } from '../src/structures';

const within = (a: number, b: number, rel: number, what: string) => expect(Math.abs(a / b - 1), `${what}: ${a} מול ${b}`).toBeLessThanOrEqual(rel);
/** SCI P398, דוגמה C.1: UKB 533x210x92 אל UKC 254x254x107, שני צדדים, S275, M24 8.8. הערכים המודפסים, ולידם תוצאת SDS2 לאותה דוגמה. */
describe('פלטת קצה מול SCI P398, דוגמה C.1', () => {
  const beam = C.iSec({ h: 533.1, b: 209.3, tw: 10.1, tf: 15.6, r: 12.7 }), col = C.iSec({ h: 266.7, b: 258.8, tw: 12.8, tf: 20.5, r: 12.7 }), fy = (t: number) => (t > 16 ? 265 : 275), sf = 12 / Math.SQRT2;
  const run = (rowsY: number[]) => endPlateResistance({ beam, col, steel: 'S275', rowsY, d: 24, grade: '8.8', tp: 25, bp: 250, gauge: 100, ex: 50, aFlange: sf, aWeb: 8 / Math.SQRT2, shearRows: 0, stiffened: false, proj: 46.9, beta: 0, fy });
  const ys = [565, 465, 375];
  it('רכיבים בודדים', () => {
    const Ft = C.Ft(24, '8.8'), m = (100 - 12.8) / 2 - 0.8 * 12.7, e = (258.8 - 100) / 2, L = C.leffRow(m, e); within(Ft / 1e3, 203, 0.005, 'Ft'); within(m, 33.4, 0.002, 'm'); within(L.l1, 210, 0.002, 'leff,1'); within(L.l2, 233, 0.002, 'leff,2');
    within(C.tstub(L, 20.5, 265, m, 75, Ft) / 1e3, 398, 0.005, 'אגף עמוד'); within(C.colWebTension(col, L.l2, 265, 0) / 1e3, 790, 0.005, 'גוף עמוד במתיחה');
    // בדוגמה המודפסת הרגל בלחיצה היא 8 במקום 12, ולכן 841 ולא 867
    within(C.colWebCompression(col, 15.6, 8 / Math.SQRT2, 25, 265, Infinity, 46.9, 0) / 1e3, 841, 0.005, 'גוף עמוד בלחיצה, רגל 8'); within(C.colWebCompression(col, 15.6, sf, 25, 265, Infinity, 46.9, 0) / 1e3, 867, 0.005, 'גוף עמוד בלחיצה, רגל 12');
    within((beam.Wply * 275) / (533.1 - 15.6) / 1e3, 1254, 0.005, 'אגף הקורה בלחיצה');
  });
  it('כוחות השורות והמומנט', () => {
    const r = run(ys); within(r.rows[0]!.F / 1e3, 377, 0.005, 'שורה 1'); within(r.rows[1]!.F / 1e3, 320, 0.005, 'שורה 2'); within(r.rows[2]!.F / 1e3, 169.3, 0.01, 'שורה 3'); within(r.Mj / 1e6, 425.9, 0.005, 'Mj מול SDS2'); within(r.Mj / 1e6, 416, 0.03, 'Mj מודפס'); expect(r.capName).toBe('לחיצת גוף העמוד');
  });
  it('פלטה בלי בליטה מצמצמת את הפיזור', () => { expect(C.colWebCompression(col, 15.6, sf, 25, 265, Infinity, 10, 0)).toBeLessThan(C.colWebCompression(col, 15.6, sf, 25, 265, Infinity, 46.9, 0)); });
});

const el = (id: string, role: 'column' | 'rafter', profile: string, a: number[], b: number[]) => ({ id, role, profile, a: { x: a[0]!, y: a[1]!, z: a[2]! }, b: { x: b[0]!, y: b[1]!, z: b[2]! } });
const knee = (loads: JointLoads, params = {}, type = 'endplate', slope = 0) => {
  const p = newProject(); p.elements = [{ ...el('c', 'column', 'HEB260', [0, 0, 0], [0, 0, 6000]), up: { x: 1, y: 0, z: 0 } }, el('b', 'rafter', 'IPE330', [0, 0, 3000], [6000, 0, 3000 + slope * 6000])];
  const id = [...derive(p).joints.values()].find((j) => j.family === 'beamColumn')!.id; p.loads[id] = loads; p.joints[id] = { type, params }; return { p, id };
};
const rep = (k: { p: Project; id: string }) => derive(k.p).joints.get(k.id)!.report!;
const row = (l: JointLoads, n: string, params: object = sym) => rep(knee(l, params)).rows.find((x) => x.name.startsWith(n));
const sym = { extT: true, extB: true, stiff: true }, M0 = 'מומנט: קבוצות', TWO = 'מתיחה צירית';
describe('כוח צירי עם מומנט', () => {
  const base = row({ V: 0, M: 100, Mr: 0 }, M0)!, ax = (330 - 11.5) / 2 / 1000;
  it('מתיחה מוסיפה N כפול המרחק לאגף הלוחץ', () => { const r = row({ V: 0, M: 100, T: 50, Mr: 0 }, M0)!; expect(r.Ed).toBeCloseTo(100 + 50 * ax, 6); expect(r.Rd).toBeCloseTo(base.Rd, 9); });
  it('מתיחה טהורה בפלטה סימטרית מתחלקת שווה בין שתי הקבוצות', () => {
    const r = row({ V: 0, M: 0, T: 200 }, TWO)!, z = rep(knee({ V: 0, M: 100, C: 1e-6, Mr: 0 }, sym)); expect(r).toBeDefined();
    // ΣF מתוך הלחיצה: C = M/ȳ, ולכן ΣF = Mj/ȳ
    const y = 100 / z.rows.find((x) => x.name.startsWith('לחיצה באגף'))!.Ed; expect(r.util).toBeCloseTo(100 / (base.Rd / y), 3);
  });
  it('רצף בין שני המצבים, ועלייה עם הכוח', () => { let last = 0; for (let T = 0; T <= 600; T += 20) { const x = rep(knee({ V: 0, M: 40, T, Mr: 0 }, sym)).rows.find((q) => q.name.startsWith(M0) || q.name.startsWith(TWO))!.util; expect(x).toBeGreaterThanOrEqual(last - 1e-9); expect(x - last).toBeLessThan(0.3); last = x; } });
  it('לחיצה: כל הכוח נוסף באגף הלוחץ, בלי להקל על הברגים', () => { const a = row({ V: 0, M: 100, C: 80, Mr: 0 }, M0)!, c = row({ V: 0, M: 100, C: 80, Mr: 0 }, 'לחיצה באגף')!, c0 = row({ V: 0, M: 100, C: 1e-9, Mr: 0 }, 'לחיצה באגף')!; expect(a.util).toBeCloseTo(base.util, 9); expect(c.Ed - c0.Ed).toBeCloseTo(80, 5); });
});
describe('רכיבים מחוץ למישור', () => {
  const S = 'גזירה בברגים', P4 = { ...sym, rows: 2, g: 100 };
  it('ערך זעיר נותן אותו ניצול כמו בלי הרכיב', () => { const l = { V: 80, M: 60, Mr: 0 }; for (const n of [S, 'ריתוך אגף']) for (const k of ['Vy', 'Mx', 'Mz'] as const) expect(row({ ...l, [k]: 1e-9 }, n)!.util, `${n} ${k}`).toBeCloseTo(row(l, n)!.util, 5); });
  it('פיתול בלבד: בורג רחוק נושא Mx·r/Σr²', () => {
    const k = knee({ V: 0, M: 0, Mr: 0, Mx: 10 }, P4), j = derive(k.p).joints.get(k.id)!, b = j.b!.bolts, c = b.reduce((a, x) => ({ y: a.y + x.p.y / b.length, z: a.z + x.p.z / b.length }), { y: 0, z: 0 }), rr = b.map((x) => Math.hypot(x.p.y - c.y, x.p.z - c.z)), F = (10e6 * Math.max(...rr)) / rr.reduce((a, x) => a + x * x, 0), d = b[0]!.d;
    const got = j.report!.rows.find((x) => x.name === 'גזירה בברגים, עם מתיחה')!.util; expect(F / got).toBeLessThanOrEqual(C.Fv(d, '8.8') * 1.0001); expect(F / got).toBeGreaterThan(C.Fv(d, '8.8') * 0.6);
  });
  it('כל רכיב מעלה את הניצול', () => { const l = { V: 80, M: 60, Mr: 0 }; for (const k of ['Vy', 'Mx', 'Mz'] as const) expect(row({ ...l, [k]: 10 }, 'ריתוך אגף')!.util, k).toBeGreaterThan(row(l, 'ריתוך אגף')!.util); expect(row({ ...l, Mz: 10 }, 'ברגים: מומנט בשני')!.util).toBeGreaterThan(row(l, M0)!.util); });
  it('סימן הרכיב אינו משנה', () => { expect(rep(knee({ V: 80, M: 60, Mr: 0, Vy: -10, Mx: -2, Mz: -3 }, sym)).maxUtil).toBe(rep(knee({ V: 80, M: 60, Mr: 0, Vy: 10, Mx: 2, Mz: 3 }, sym)).maxUtil); });
});

const F = (x: Partial<EndForces>, member = 'b'): EndForces => ({ member, combo: 'U', N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0, ...x });
describe('מעבר מצירי האלמנט לצירי המחבר', () => {
  const at = (slope: number, x: Partial<EndForces>) => { const k = knee({ V: 1 }, {}, 'haunch', slope), j = derive(k.p).joints.get(k.id)!; return toCase(j.site, j.type!, 'U', [F(x)], 'S275', ['Vy', 'Mx', 'Mz']).loads; };
  it('קורה משופעת: שקול הכוח נשמר, וחלק מהגזירה הופך לכוח צירי', () => {
    const s = 0.2, c = Math.cos(Math.atan(s)), d = Math.sin(Math.atan(s));
    const v = at(s, { Vz: -50 }); expect(v.T).toBeCloseTo(50 * d, 6); expect(v.V).toBeCloseTo(50 * c, 6);
    const n = at(s, { N: -50 }); expect(n.C).toBeCloseTo(50 * c, 6); expect(n.V).toBeCloseTo(50 * d, 6); expect(at(0, { N: 30, Vz: 40, Vy: 7 })).toMatchObject({ T: 30, C: 0, V: 40, Vy: 7 });
  });
});

const shed = () => { const p = newProject(); p.objects = [{ id: 'S1', gen: 'shed', name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: defaultParams(generatorOf('shed')) }]; void buildStructure(p.objects[0]!); return p; };
describe('תושבת פטה', () => {
  const p = shed(), m = derive(p), j = [...m.joints.values()].find((x) => x.type?.key === 'cleatPlate' && x.site.sec2 && x.site.sec.role === 'purlin')!, one = [...m.joints.values()].find((x) => x.type?.key === 'cleatPlate' && !x.site.sec2 && x.site.sec.role === 'purlin')!;
  const run = (q: typeof j, l: JointLoads, params = {}) => derive({ ...p, loads: { [q.id]: l }, joints: { [q.id]: { type: 'cleatPlate', params } } }).joints.get(q.id)!.report!;
  const R = (r: ReturnType<typeof run>, n: string) => r.rows.find((x) => x.name.startsWith(n));
  it('כוח לאורך השיפוע: כיפוף התושבת מחישוב יד על הפלטה שנבנתה', () => {
    // רוחב, עובי וגובה הבורג העליון מעל הנושא נלקחים מהפלטה שנבנתה
    const r = run(j, { V: 0, T: 0, Vy: 1 }), pl = j.plates[0]!, xs = pl.contour.map((q) => q[0]), W = Math.max(...xs) - Math.min(...xs), t = pl.t, y = Math.max(...pl.holes.map((h) => h.y));
    expect(R(r, 'כיפוף התושבת')!.util).toBeCloseTo((1e3 * y * 4) / (W * t * t * 275), 2); expect(R(r, 'מתיחת ברגים')!.Ed).toBeCloseTo(1 / Number(j.params.rows), 6);
  });
  it('כוח לאורך הפטה: כפיפה וריתוך מחישוב יד, ותושבת קצה ברוחב תושבת הביניים', () => {
    const wide = (q: typeof j) => { const xs = q.plates[0]!.contour.map((c) => c[0]); return Math.max(...xs) - Math.min(...xs); }, W = wide(one), t = one.plates[0]!.t, hs = one.plates[0]!.holes.map((h) => h.y), y = hs.reduce((a, b) => a + b, 0) / hs.length;
    expect(W).toBe(130); expect(wide(j)).toBe(W);
    // זיז: מומנט = הכוח כפול הגובה של ציר הפטה. הפלטה פלסטית, W²t/4, ושני התפרים אלסטיים, 2·W²/6
    const top = (n: number) => { const r = run(one, { V: 0, T: 0, A: 20 }, { w: n }), M = 20e3 * y; expect(R(r, 'כיפוף התושבת')!.util).toBeCloseTo((4 * M) / (t * n * n * 275), 2); expect(R(r, 'ריתוך התושבת')!.Ed).toBeCloseTo(Math.hypot((3 * M) / (n * n), 20e3 / (2 * n)), 0); return r; };
    expect(top(130).status).not.toBe('fail'); expect(top(60).status).toBe('fail');
  });
  it('תושבת שרחבה מהאגף: הריתוך והכפיפה רק על מה שיושב עליו', () => { const a = run(one, { V: 0, T: 0, A: 20 }, { w: 190 }), b = run(one, { V: 0, T: 0, A: 20 }, { w: 260 }); expect(R(b, 'ריתוך התושבת')!.Ed).toBeCloseTo(R(a, 'ריתוך התושבת')!.Ed, 6); });
  it('מומנט בקצה פטה: זוג כוחות בשתי שורות, ובשורה אחת אין מסקנה', () => { const two = run(one, { V: 0, T: 0, Me: 1 }, { rows: 2 }), prm = Number(one.params.p); expect(R(two, 'גזירת ברגים')!.Ed).toBeCloseTo(1e3 / prm, 6); expect(run(one, { V: 2, T: 0, Me: 1 }, { rows: 1 }).status).toBe('none'); });
  it('הזנה ידנית של V בלבד משאירה את השיפוע כפתוח', () => { expect(run(j, { V: 4 }).open.some((x) => x.startsWith('כוח לאורך השיפוע'))).toBe(true); expect(run(j, { V: 4, Vy: 0.2 }).open.some((x) => x.startsWith('כוח לאורך השיפוע'))).toBe(false); });
});
describe('בסיס ופלטת ראש', () => {
  const p = { ...shed(), basis: withValues(newProject().basis, RIGID) }, m = derive(p), by = (k: string) => [...m.joints.values()].find((x) => x.type?.key === k)!, run = (k: string, l: JointLoads) => derive({ ...p, loads: { [by(k).id]: l } }).joints.get(by(k).id)!.report!, u = (r: ReturnType<typeof run>, n: string) => r.rows.find((x) => x.name.startsWith(n))!;
  it('פיתול בבסיס מגיע לעוגנים ולריתוך', () => { const a = run('base4', { V: 20, C: 50, T: 0 }), b = run('base4', { V: 20, C: 50, T: 0, Mx: 2 }); expect(u(b, 'גזירת עוגנים').Ed).toBeGreaterThan(u(a, 'גזירת עוגנים').Ed); expect(u(b, 'ריתוך העמוד').Ed).toBeGreaterThan(u(a, 'ריתוך העמוד').Ed); });
  it('הרמה בפלטת ראש: פלטה, אגף וריתוך נבדקים', () => { const r = run('cap', { V: 5, C: 0, T: 20 }); expect(r.status).toBe('partial'); for (const n of ['כיפוף פלטת הראש', 'כיפוף אגף הקורה', 'ריתוך העמוד']) expect(u(r, n), n).toBeDefined(); expect(r.open.some((x) => x.includes('בעילוי'))).toBe(false); });
});
