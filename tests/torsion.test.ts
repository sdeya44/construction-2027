import { describe, expect, it } from 'vitest';
import * as C from '../src/checks/ec3';
import { crossSection } from '../src/checks/member/ec3-member';
import { belowKnee } from '../src/checks/member/haunch';
import { E, G, shapeOf, type Shape } from '../src/checks/member/lib';
import { torsionTerm, twisted, warping } from '../src/checks/member/torsion';

const near = (v: number, ref: number, t: number, what: string) => expect(Math.abs(v / ref - 1), `${what}: ${v.toFixed(4)} מול ${ref}`).toBeLessThanOrEqual(t);
/** SCI P385, Design of Steel Beams in Torsion, דוגמה 1: 254UKC73 S275, 4 מ׳, 100 kN באמצע באקסצנטריות 75 מ"מ. מהמקור מועתקים קלט ותוצאות בלבד */
const U: Shape = { ...shapeOf('HEA260')!, h: 254.1, b: 254.6, tw: 8.6, tf: 14.2, r: 12.7, A: 9310, Iz: 3910e4, It: 57.6e4, Iw: 0.562e12, Wply: 992e3, Wplz: 465e3, Avz: C.iSec({ h: 254.1, b: 254.6, tw: 8.6, tf: 14.2, r: 12.7 }).Avz };
const T = 3.75e6, fy = 275, st = [0, 500, 1000, 1500, 2000, 2000, 2500, 3000, 3500, 4000].map((x, i) => ({ x, N: 0, Vy: 0, Vz: x === 2000 ? 50e3 : 52e3, Mx: i < 5 ? T : -T, My: (x <= 2000 ? x : 4000 - x) * 50e3 + 0.97 * (x * (4000 - x)) / 2, Mz: 0 }));
describe('P385 דוגמה 1: כפיפה עם פיתול', () => {
  const w = warping(U, st), mid = twisted(U, fy, st)[4]!;
  it('מומנט באגף, סיבוב ומומנט בציר החלש', () => { near(Math.abs(w[4]!.M) / 1e6, 21.1, 0.015, 'Mw'); near(Math.abs(w[4]!.phi), 0.053, 0.02, 'φ'); near(mid.Mz / 1e6, 5.4, 0.02, 'Mz'); expect(w[0]!.M).toBeCloseTo(0, 3); expect(Math.abs(w[9]!.M)).toBeLessThan(1e3); });
  it('חתך: כל רכיב כמו במקור, והסכום הליניארי לצד הבטוח', () => { const r = crossSection(U, fy, { M0: 1, M1: 1 }, mid, 1); near(mid.My / (U.Wply * fy), 102 / 273, 0.01, 'My'); near((2 * mid.Mw!) / (U.Wplz * fy), 0.33, 0.015, 'אגף'); expect(r.bend).toBeGreaterThan(0.51); near(r.bend, 102 / 273 + 21.1 / 64 + 5.4 / 128, 0.01, 'סכום'); });
  it('קריסה, EN 1993-6 נספח A', () => near(torsionTerm(21.1, 64, 5.4, 128, 102, 1049), 0.63 * 0.96 * 1.11 * 0.33, 0.015, 'הרכיב של הפיתול'));
});
describe('עמוד בגובה הברך', () => {
  // SCI P397 נספח D: 1101 בציר הקורה, 1034 בתחתית הברך. בסיס פרקי, ציר הקורה ב-13100
  const l = [0, 6000, 12000, 13100].map((x) => ({ x, N: -1, Vy: 0, Vz: 0, Mx: 0, My: (-1101 * x) / 13100, Mz: x }));
  it('המומנט נעצר בתחתית הברך, והשאר לא משתנה', () => { const b = belowKnee(l, 12300, 13100), at = (x: number) => b.find((p) => p.x === x)!; near(at(12300).My, -1034, 0.001, 'תחתית הברך'); near(at(13100).My, -1034, 0.001, 'ציר הקורה'); expect(at(12000)).toEqual(l[2]); expect(at(13100).Mz).toBe(13100); });
  it('מומנט קטן מזה שבתחתית הברך נשאר', () => { const k = l.map((p) => (p.x === 13100 ? { ...p, My: 5 } : p)); expect(belowKnee(k, 12300, 13100).find((p) => p.x === 13100)!.My).toBe(5); });
  it('עמוד שהוגדר מלמעלה למטה', () => { const t = l.map((p) => ({ ...p, x: 13100 - p.x })).reverse(), b = belowKnee(t, 800, 0); near(b[0]!.My, -1034, 0.001, 'ציר הקורה'); expect(b.map((p) => p.x)).toEqual([...b.map((p) => p.x)].sort((x, y) => x - y)); });
});
describe('פיתול', () => {
  const s = shapeOf('IPE300')!, run = (L: number, f: (x: number) => number, n = 40) => warping(s, Array.from({ length: n + 1 }, (_, i) => ({ x: (i * L) / n, Mx: f((i * L) / n) })));
  it('מומנט מפורס אחיד מול הפתרון הסגור', () => {
    // Td אחיד t, קצוות חופשיים לעיוות: B(mid)=t·a²(1−1/cosh(L/2a))
    const L = 6000, t = 1e3, a = Math.sqrt((E * s.Iw) / (G * s.It)), B = t * a * a * (1 - 1 / Math.cosh(L / 2 / a)); near(Math.abs(run(L, (x) => t * (L / 2 - x))[20]!.M), B / (s.h - s.tf), 0.005, 'B');
  });
  it('מומנט קבוע בין קצוות חופשיים: סן-ונאן בלבד', () => { for (const w of run(5000, () => 2e6)) expect(Math.abs(w.M)).toBeLessThan(1); });
  it('בלי פיתול, או בצינור: התחנות אינן משתנות', () => { const p = st.map((x) => ({ ...x, Mx: 0 })); expect(twisted(U, fy, p)).toBe(p); expect(twisted(shapeOf('SHS150x5')!, fy, st)).toBe(st); });
  it('קרוב לעומס הקריטי התוספת אינה חסומה', () => expect(torsionTerm(1, 10, 0, 10, 10, 10)).toBe(Infinity));
});
