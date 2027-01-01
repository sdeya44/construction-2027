import { describe, expect, it } from 'vitest';
import { cantilever, flangeArea, split } from '../src/checks/base';
import * as C from '../src/checks/ec3';
import { chiLT, crossSection, sectionClass, stability, type Cls } from '../src/checks/member/ec3-member';
import { shapeOf, type Shape } from '../src/checks/member/lib';
import { Report } from '../src/checks/report';
import { derive } from '../src/connect/engine';
import { finGroup } from '../src/connect/types/fin';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';

/*
 * דוגמאות פתורות שפורסמו, דרך הפונקציות של התוכנה. מהמקור מועתקים נתוני הקלט והתוצאות בלבד.
 * P364: SCI, Steel Building Design: Worked Examples – Open Sections. P397: SCI, Elastic Design of Single-Span Steel Portal Frame Buildings, נספח D.
 * הדוגמאות בנספח הבריטי: γM0=γM1=1.0, fy לפי EN 10025-2. בקריסה צידית הן משתמשות ב-6.3.2.3, והתוכנה ב-6.3.2.2 השמרני.
 */
const g = { M0: 1, M1: 1 }, q0 = { x: 0, N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 }, kN = 1e3, kNm = 1e6;
const near = (v: number, ref: number, what: string, t = 0.013) => expect(Math.abs(v / ref - 1), `${what}: ${v.toFixed(3)} מול ${ref}`).toBeLessThanOrEqual(t);
/** base: פרופיל אירופי עם אותן עקומות קריסה. A, iy, iz, It, Iw ומודולי החתך מהדוגמה */
const ukb = (base: string, [h, b, tw, tf, r]: number[], [A, iy, iz]: number[], It: number, Iw: number, Wply: number, Wely: number, Welz: number, Wplz = 1.55 * Welz): Shape =>
  ({ ...shapeOf(base)!, h: h!, b: b!, tw: tw!, tf: tf!, r: r!, A: A!, Iy: A! * iy! ** 2, Iz: A! * iz! ** 2, It, Iw, Wply, Wely, Welz, Wplz, Avz: C.iSec({ h: h!, b: b!, tw: tw!, tf: tf!, r: r! }).Avz });
const U457x67 = ukb('IPE450', [453.4, 189.9, 8.5, 12.7, 10.2], [8550, 185, 41.2], 37.1e4, 0.705e12, 1470e3, 1300e3, 153e3);
const U457x82 = ukb('IPE450', [460, 191.3, 9.9, 16, 10.2], [10400, 188, 42.3], 69.2e4, 0.922e12, 1830e3, 1610e3, 196e3, 304e3);
const U686x125 = ukb('IPE600', [677.9, 253, 11.7, 16.2, 15.2], [15900, 272, 52.4], 116e4, 4.8e12, 3990e3, 3480e3, 346e3);
const C305x97 = ukb('HEB300', [307.9, 305.3, 9.9, 15.4, 15.2], [12300, 134, 76.9], 91.2e4, 1.56e12, 1590e3, 1450e3, 479e3);
const C356x129 = ukb('HEA360', [355.6, 368.6, 10.4, 17.5, 15.2], [16400, 156, 94.3], 153e4, 4.18e12, 2480e3, 2260e3, 793e3);
const C203x46 = ukb('HEA200', [203.2, 203.6, 7.2, 11, 10.2], [5870, 88.2, 51.3], 22.2e4, 0.143e12, 497e3, 450e3, 152e3, 231e3);
const C254x89 = ukb('HEB260', [260.3, 256.3, 10.3, 17.3, 12.7], [11300, 112, 65.5], 102e4, 0.717e12, 1220e3, 1100e3, 379e3, 575e3);
const Nb = (s: Shape, fy: number, Ly: number, Lz: number, c: Cls) => { const r = stability(s, fy, g, { N: 1, My: 0, Mz: 0, MyLT: 0, Ly, Lz }, c); return { y: (r.Xy * s.A * fy) / kN, z: (r.Xz * s.A * fy) / kN }; };
const Vc = (s: Shape, fy: number) => 1 / crossSection(s, fy, g, { ...q0, Vz: kN }, 1).shear;

describe('P364: אלמנטים', () => {
  it('3: קורה בלי תמיכה צידית, 9 מ׳, מומנטים בקצוות', () => {
    const x = chiLT(U457x67, 275, 1, 9000, 2.65); expect(sectionClass(U457x67, 275, 0)).toBe(1); near(Vc(U457x67, 275), 650, 'Vc'); near(260 / crossSection(U457x67, 275, g, { ...q0, My: 260 * kNm }, 1).bend, 404, 'Mc');
    near(x.Mcr / kNm, 355.7, 'Mcr מול LTBeam'); near(x.lam, 1.07, 'λLT'); expect(x.X).toBeLessThan(0.72);
  });
  it('4: קורה עם תמיכות בנקודות העומס', () => { expect(sectionClass(U457x82, 275, 0)).toBe(1); near(Vc(U457x82, 275), 756, 'Vc'); expect(chiLT(U457x82, 275, 1, 3000, 1.18).X).toBeLessThan(0.92); });
  it('5: קורה במחלקה 3', () => {
    const x = chiLT(C305x97, 355, 3, 9000, 1.32); expect(sectionClass(C305x97, 355, 0)).toBe(3); near(Vc(C305x97, 355), 721, 'Vc', 0.015); near(crossSection(C305x97, 355, g, { ...q0, My: 330 * kNm }, 3).bend, 0.64, 'חתך'); near(x.Mcr / kNm, 607.7, 'Mcr מול LTBeam'); expect(x.X).toBeLessThan(0.79);
  });
  it('6: כפיפה עם פיתול. מאמצי העיוות המלוכד אינם בחישוב, והפיתול גדול מהסף שמעליו נרשמת הסתייגות', () => {
    const r = crossSection(C254x89, 265, g, { ...q0, My: 92 * kNm, Vz: 47 * kN, Mx: 3.375 * kNm }, 1); near(Vc(C254x89, 265), 467, 'Vc'); near(r.bend, 0.285, 'כפיפה בלבד'); expect(r.bend).toBeLessThan(0.66); expect(r.tors).toBeGreaterThan(0.05);
  });
  it('9: עמוד פרקי במחלקה 3', () => { expect(sectionClass(C356x129, 345, 3500 * kN)).toBe(3); const n = Nb(C356x129, 345, 6000, 6000, 3); near(n.z, 3678, 'Nb,z'); near(n.y, 5010, 'Nb,y'); });
  it('10: עמוד עם תמיכה באמצע', () => { expect(sectionClass(C305x97, 275, 2850 * kN)).toBe(2); const n = Nb(C305x97, 275, 6000, 3000, 2); near(n.z, 2943, 'Nb,z'); near(n.y, 2970, 'Nb,y'); });
  it('11: לחיצה וכפיפה בשני הצירים', () => {
    const s = C203x46, N = 590 * kN, My = 30 * kNm, Mz = kNm, L = { Ly: 5000, Lz: 5000 }, r = stability(s, 275, g, { N, My, Mz, MyLT: My / 0.947, ...L, Cmy: 0.6, Cmz: 0.6, CmLT: 0.6 }, 1); near(r.kyy, 0.73, 'kyy'); near(r.kzz, 1.25, 'kzz'); near(r.kzy, 0.78, 'kzy'); near(r.e61, 0.64, '6.61', 0.015); near(r.e62, 0.98, '6.62');
    near(crossSection(s, 275, g, { ...q0, N: -N, My, Mz }, 1).bend, 0.6, 'חתך, סכום ליניארי'); const p = stability(s, 275, g, { N, My, Mz, MyLT: My / chiLT(s, 275, 1, 5000, 1.77).X, ...L }, 1); expect(p.e61).toBeGreaterThan(0.64); expect(p.e62).toBeGreaterThan(0.98);
  });
  it('12: לחיצה עם כפיפה, מחלקה 3', () => {
    const s = U457x67, N = 1100 * kN, My = 146 * kNm, L = { Ly: 6000, Lz: 3000 }; expect(sectionClass(s, 355, N)).toBe(3); near(crossSection(s, 355, g, { ...q0, N: -N, My: 146.1 * kNm }, 3).bend, 241 / 355, 'מאמץ');
    const r = stability(s, 355, g, { N, My, Mz: 0, MyLT: My, ...L, Cmy: 0.9, CmLT: 0.63 }, 3); near(r.kyy, 0.99, 'kyy'); near(r.kzy, 0.93, 'kzy'); near(r.e61, 0.7, '6.61'); near(r.e62, 0.88, '6.62');
    const p = stability(s, 355, g, { N, My, Mz: 0, MyLT: My / chiLT(s, 355, 3, 3000, 1.78).X, ...L }, 3); expect(p.e61).toBeGreaterThan(0.7); expect(p.e62).toBeGreaterThan(0.88);
  });
  it('13: עמוד בבניין פשוט', () => {
    const s = C203x46, n = Nb(s, 275, 5000, 5000, 1), x = chiLT(s, 275, 1, 5000, 1.77); expect(sectionClass(s, 275, 589 * kN)).toBe(1); near(n.y, 1291, 'Nb,y'); near(n.z, 759, 'Nb,z'); near(x.Mcr / kNm, 345.7, 'Mcr');
    near(stability(s, 275, g, { N: 589 * kN, My: 11.11 * kNm, Mz: 0.35 * kNm, MyLT: (11.11 * kNm) / x.X, Ly: 5000, Lz: 5000 }, 1).e62, 0.87, '6.62');
  });
});

describe('P397 נספח D: עמוד של מסגרת 30 מ׳', () => {
  const s = U686x125, fy = 345, N = 271 * kN;
  it('כל הגובה בלי תמיכה', () => { const n = Nb(s, fy, 13100, 12300, 1), x = chiLT(s, fy, 1, 12300, 1.77); near(n.y, 4837, 'Nb,y'); near(n.z, 536, 'Nb,z'); near(x.Mcr / kNm, 548, 'Mcr'); expect(x.X * 1376.6).toBeLessThan(494); });
  it.each([[1950, 1.11, 1034, 4898, 8908, 1377, 0.937, 0.8], [3900, 1.26, 870, 3414, 2671, 1187, 0.849, 0.8], [6450, 1.77, 542, 1710, 1507, 1042, 0.6, 0.66]])('קטע %i מ"מ', (L, C1, M, nb, mcr, mb, CmLT, ref) => {
    const x = chiLT(s, fy, 1, L, C1), My = M * kNm, i = { N, My, Mz: 0, Ly: 13100, Lz: L }; near(Nb(s, fy, 13100, L, 1).z, nb, 'Nb,z'); near(x.Mcr / kNm, mcr, 'Mcr');
    near(stability(s, fy, g, { ...i, MyLT: (My * 1376.6) / mb, Cmy: 0.6, CmLT }, 1).e62, ref, '6.62'); expect(stability(s, fy, g, { ...i, MyLT: My / x.X }, 1).e62).toBeGreaterThan(ref);
  });
});

describe('Steel Buildings in Europe חלק 4: עמוד IPE500', () => {
  it.each([[1475, 1.16, 616, 1, 0.888, 5887, 3731, 0.832], [3800, 1.77, 444, 640 / 779, 0.6, 1556, 2092, 0.758]])('קטע %i מ"מ', (L, C1, M, X, CmLT, mcr, nb, ref) => {
    const s = shapeOf('IPE500')!, My = M * kNm; near(chiLT(s, 355, 1, L, C1).Mcr / kNm, mcr, 'Mcr'); near(Nb(s, 355, 6000, L, 1).z, nb, 'Nb,z', 0.015); near(stability(s, 355, g, { N: 168 * kN, My, Mz: 0, MyLT: My / X, Ly: 6000, Lz: L, Cmy: 0.6, CmLT }, 1).e62, ref, '6.62');
  });
});

describe('P364: מחברים ובסיסים', () => {
  const m = { fy: 275, fu: 410, bw: 0.85 }, beam = C.iSec({ h: 303.4, b: 165, tw: 6, tf: 10.2, r: 8.9 });
  it('14: פלטת קצה לגזירה', () => { near((6 * 0.8 * C.Fv(20, '8.8')) / kN, 451.7, 'ברגים'); near(C.Fb(20, '8.8', 10, 410, 45, 70, 50, 100) / kN, 112, 'לחץ דופן'); near((2 * C.shearGross(2300, 275)) / 1.27 / kN, 575, 'פלטה'); near((0.9 * C.shearGross(230 * 6, 275)) / kN, 197, 'גוף הקורה'); });
  it('15: פלטת גוף', () => {
    const R = new Report(); finGroup(R, { V: 100 * kN, N: 0, z: 60, n: 3, pt: 70, e: 45, eh: 50, d: 20, grade: '8.8', t: 10, tw: 6, h: 303.4, steel: 'S275' });
    // התוכנה: fu=430 לפי EN 1993-1-1 טבלה 3.1. הדוגמה: 410 לפי EN 10025-2
    const u = R.done().rows.map((x) => 100 / x.util), k = 410 / C.steel('S275', 10).fu; near(u[0]!, 173, 'ברגים'); near(u[1]! * k, 219, 'לחץ דופן בפלטה'); near(u[2]! * k, 140.7, 'לחץ דופן בגוף');
    near(C.shearGross(2300, 275) / 1.27 / kN, 288, 'פלטה מלאה'); near(C.blockGroup(3, 1, 70, 0, 45, 50, 22, 10, m, true) / kN, 270, 'קריעת גוש'); near(C.shearGross(beam.Avz, 275) / kN, 319, 'גוף הקורה'); expect(C.shearNet(1640, 410) / kN).toBeLessThan(388);
  });
  it('16 עד 18: חיבורי המשך של עמוד', () => {
    near(C.Fb(20, '8.8', 16, 410, null, null, 94, 120) / kN, 262, '16 לחץ דופן'); near((C.fvw(m) * 4.2), 937, '16 ריתוך'); near(C.stripBuckling(12, 66, 210, 355) / kN, 877, '17 פלטה בלחיצה');
    near(C.Fb(24, '8.8', 12, 470, 50, null, 55, 100) / kN, 173, '17 בורג קצה'); near(C.Fb(24, '8.8', 12, 470, null, 80, 55, 100) / kN, 211, '17 בורג פנימי'); near(C.tensionGross(2520, 355) / kN, 895, '18 מלא'); near((C.tensionNet((210 - 52) * 12, 470) * 1.25) / 1.1 / kN, 729, '18 נטו, γM2=1.1');
  });
  const c = { h: 320.5, b: 309.2, tw: 13.8, tf: 21.7 }, f = 14.2;
  it('19: פלטת בסיס פרקית', () => { near(cantilever(31.6, 265, f), 79, 'c'); near(C.basePlateAxial(c, 600, 600, 31.6, 265, f) / kN, 2635, 'N', 0.015); expect(C.fjd(25)).toBeLessThan(f); });
  it('20: פלטת בסיס עם מומנט', () => { near(split(1380 * kN, 185 * kNm, 200, 149.4).C / kN, 1309, 'כוח באגף'); near(cantilever(40, 265, f), 99.8, 'c'); const a = flangeArea({ ...c, t: 85.2 / Math.sqrt(265 / (3 * f)), L: 600, W: 600, fy: 265, fjd: f }); near((a.beff * a.leff * f) / kN, 1309, 'FC,Rd'); });
});

describe('עומס מרוכז על גוף קורה, EN 1993-1-5 פרק 6', () => {
  const s = C.iSec({ h: 533.1, b: 209.3, tw: 10.1, tf: 15.6, r: 12.7 });
  it('P364 דוגמה 2: תגובה בקצה חופשי, 326 kN', () => near(C.patchLoad(s, 50, 275, 0) / kN, 326, 'FRd'));
  it('ההתנגדות עולה עם המרחק מהקצה, עד המקרה שרחוק ממנו', () => { let last = 0; for (let c = 0; c <= 600; c += 20) { const v = C.patchLoad(s, 50, 275, c); expect(v).toBeGreaterThanOrEqual(last - 1e-6); last = v; } expect(last).toBeCloseTo(C.patchLoad(s, 50, 275), 6); });
  it('גם במגע ארוך אין פיזור מעבר לקצה', () => expect(C.patchLoad(s, 480, 275, 0)).toBeLessThan(0.9 * C.patchLoad(s, 480, 275)));
  it('אורך המגע אינו עולה על גובה הגוף', () => expect(C.patchLoad(s, 900, 275)).toBe(C.patchLoad(s, 501.9, 275)));
  const cap = (x: number, up = { x: 1, y: 0, z: 0 }) => {
    const p: Project = newProject(), v = (x0: number, z: number) => ({ x: x0, y: 0, z }); p.elements = [{ id: 'b', role: 'beam', profile: 'IPE300', a: v(0, 3000), b: v(6000, 3000) }, { id: 'c', role: 'column', profile: 'IPE160', a: v(x, 0), b: v(x, 2850), up }] as Project['elements'];
    const id = [...derive(p).joints.values()].find((j) => j.family === 'cap')!.id; p.loads[id] = { V: 0, C: 100 }; p.joints[id] = { type: 'cap', params: { stiff: false } }; return derive(p).joints.get(id)!.report!.rows.find((r) => r.name === 'גוף הקורה מעל העמוד')!.Rd;
  };
  it('במודל: עמוד בקצה הקורה חלש מעמוד באמצע, ועמוד מסובב לפי הרוחב שלו', () => { expect(cap(135)).toBeLessThan(0.97 * cap(3000)); expect(cap(5865)).toBeCloseTo(cap(135), 6); expect(cap(3000, { x: 0, y: 1, z: 0 })).toBeLessThan(cap(3000)); });
});
