import { describe, expect, it, vi } from 'vitest';
import { derive } from '../src/connect/engine';
import { clash, CLASH_TOL } from '../src/geometry/clash';
import { localFrame } from '../src/geometry/frame';
import { overlaps } from '../src/geometry/kernel';
import { registerSlots } from '../src/geometry/solid';
import { newProject } from '../src/model/defaults';
import type { Elem, Member } from '../src/model/types';
import { getProfile } from '../src/profiles/library';
import { proj } from './results';

const v = (x: number, y: number, z: number) => ({ x, y, z }), R = (x: number) => +x.toFixed(4);
const mem = (id: string, profile: string, a: Elem['a'], b: Elem['b'], f: Partial<Member> = {}): Member => ({ id, kind: 'beam', role: 'beam', label: id, start: a, end: b, profile, material: 'S275', rollDeg: 0, mirror: false, anchor: 'center', refUp: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1 ? v(1, 0, 0) : v(0, 0, 1), source: 'manual', manualPlacement: true, ...f }) as unknown as Member;
const model = (A: Elem, B: Elem) => derive({ ...newProject(), elements: [A, B] }).issues.filter((i) => i.code === 'CLASH' && i.severity === 'error').length;

/** אותם 120 מקרים מהביקורת: אלכסון שעובר דרך גוף הקורה. הנפח אומת אז ב-Open CASCADE. בדגימת הנקודות הוחמצו 108. */
describe('120 חדירות מכוונות', () => {
  for (const [pa, pb] of [['IPE300', 'L50x5'], ['IPE300', 'CHS42.4x3'], ['HEB300', 'IPE200'], ['RHS200x100x5', 'L50x5'], ['C200x80x20x2', 'CHS33.7x3'], ['HEA200', 'L70x7']] as const) it(`${pa} ו-${pb}: 20 מתוך 20`, () => {
    let direct = 0, seen = 0;
    for (let k = 0; k < 20; k++) {
      const x = +(1000 + k * 537.3).toFixed(1), z = -60 + ((k * 37) % 120), a = v(0, 0, 0), b = v(12000, 0, 0), c = v(x, -1870, z), d = v(+(x + 20).toFixed(1), 2130, z);
      if (clash(mem('A', pa, a, b), mem('B', pb, c, d))) direct++; seen += model({ id: 'A', role: 'beam', profile: pa, a, b }, { id: 'B', role: 'brace', profile: pb, a: c, b: d });
    }
    expect([direct, seen]).toEqual([20, 20]);
  });
});

describe('מגע, מרווח וחדירה קטנה', () => {
  const at: Record<string, (g: number) => [Member, Member]> = {
    'צינור על אגף': (g) => [mem('A', 'IPE300', v(0, 0, 0), v(12000, 0, 0)), mem('B', 'RHS100x100x5', v(5130, -1870, R(200 + g)), v(5130, 2130, R(200 + g)))],
    'צינורות מקבילים': (g) => [mem('A', 'RHS100x100x5', v(0, 0, 0), v(6000, 0, 0)), mem('B', 'RHS100x100x5', v(0, R(100 + g), 0), v(6000, R(100 + g), 0))],
    'קצה על אגף עמוד': (g) => [mem('A', 'HEB240', v(0, 0, -2000), v(0, 0, 2130)), mem('B', 'RHS100x100x5', v(R(120 + g), 0, 300), v(3000, 0, 300))],
    'צינור ב-45 מעלות': (g) => [mem('A', 'IPE300', v(0, 0, 0), v(12000, 0, 0)), mem('B', 'RHS100x100x5', v(4000, -1300, R(200 + g)), v(7000, 1700, R(200 + g)))],
  };
  for (const [n, f] of Object.entries(at)) it.each([5, 1, 0.2, 0, -0.1, -0.5, -0.7, -0.9, -1, -2, -5])(`${n}: %s מ"מ`, (g) => {
    const [a, b] = f(g), c = clash(a, b); expect(!!c).toBe(-g > CLASH_TOL); if (c) { expect(c.depth).toBeCloseTo(-g, 2); expect(clash(b, a)!.volume).toBeCloseTo(c.volume, 1); }
  });
  it('הקואורדינטות רחוקות מהראשית: אותה תוצאה', () => { const far = (q: Member): Member => ({ ...q, start: v(q.start.x + 250000, q.start.y - 90000, q.start.z + 12000), end: v(q.end.x + 250000, q.end.y - 90000, q.end.z + 12000) }); for (const g of [0, -2]) { const [a, b] = at['צינור ב-45 מעלות']!(g); expect(!!clash(far(a), far(b))).toBe(g < 0); } });
});

describe('הגוף האמיתי', () => {
  it('הנפח תואם לשטח החתך כפול האורך, בכל משפחות הפרופילים', () => {
    for (const p of ['IPE300', 'HEB200', 'UPN200', 'L70x7', 'SHS100x5', 'RHS200x100x5', 'CHS114.3x5', 'C200x80x20x2', 'Z200x80x20x2', 'RD20', 'PL200x10']) { const a = mem('A', p, v(0, 0, 0), v(3000, 1000, 500)), o = overlaps(a, { ...a, id: 'B' }), L = Math.hypot(3000, 1000, 500), V = o.reduce((q, x) => q + x.volume, 0); expect(V / (getProfile(p).props.area * L), p).toBeGreaterThan(0.97); expect(V / (getProfile(p).props.area * L), p).toBeLessThan(1.03); }
  });
  it('דופן דקה: 20 מתוך 20 בכל עובי', () => { for (const t of [1.5, 1.6, 2, 3]) for (let k = 0; k < 20; k++) expect(clash(mem('A', `C200x80x20x${t}`, v(0, 0, 0), v(12000, 0, 0)), mem('B', 'CHS42.4x3', v(500 + k * 550, -3000, 0), v(500 + k * 550, 3000, 0))), `${t} ${k}`).not.toBeNull(); });
  it('אלמנט בתוך חלל אינו התנגשות, ובתוך חומר כן', () => { const s = mem('A', 'SHS100x5', v(0, 0, 0), v(3000, 0, 0)), r = mem('B', 'RD20', v(500, 0, 0), v(900, 0, 0)); expect(clash(s, r)).toBeNull(); expect(clash(mem('A', 'RD60', v(0, 0, 0), v(3000, 0, 0)), r)!.depth).toBeGreaterThan(18); });
  it('חיתוך קצה משופע וקיטום נלקחים בחשבון', () => {
    const col = mem('A', 'HEB200', v(0, 0, -1000), v(0, 0, 1000)), into = mem('B', 'IPE300', v(0, 0, 0), v(3000, 0, 0)); expect(clash(col, into)).not.toBeNull(); expect(clash(col, { ...into, startCut: { point: v(100, 0, 0), normal: v(1, 0, 0) } })).toBeNull();
    const main = mem('A', 'IPE300', v(0, -2000, 0), v(0, 2000, 0)), sec = { ...into, startCut: { point: v(10, 0, 0), normal: v(1, 0, 0) } }; expect(clash(main, sec)).not.toBeNull(); expect(clash(main, { ...sec, cope: { start: { top: { c: 80, d: 30 }, bottom: { c: 80, d: 30 } } } } as Member)).toBeNull();
  });
  it('לשון בחריץ: תקין. בלי חריץ או בחריץ צר: חדירה', () => {
    const tube = mem('A', 'SHS100x5', v(0, 0, 0), v(3000, 0, 0)), tongue = mem('B', 'PL200x10', v(-150, 0, 0), v(200, 0, 0)), cut = (nrm: Elem['a'], w: number, L: number) => { registerSlots([tube], [{ slots: [{ memberId: 'A', p: v(0, 0, 0), axis: v(1, 0, 0), nrm, L, w }] }]); return clash(tube, tongue); }, f = localFrame(tongue);
    expect(clash(tube, tongue)).not.toBeNull(); expect(cut(f.v, 12, 210)).toBeNull(); expect(cut(f.v, 6, 210), 'צר').not.toBeNull(); expect(cut(f.v, 12, 100), 'קצר').not.toBeNull(); expect(cut(f.u, 12, 210), 'בכיוון הלא נכון').not.toBeNull();
    registerSlots([tube], []); expect(clash(tube, tongue)).not.toBeNull();
  });
  it('צינור על צינור: חיתוך אוכף תקין, מעבר מלא דרך הדופן לא', () => {
    const chord = mem('A', 'CHS114.3x5', v(-2000, 0, 0), v(2000, 0, 0)), web = mem('B', 'CHS76.1x4', v(0, 0, 0), v(800, 0, 1500)), fit = { wall: 4 }, sad = { ...web, saddle: { start: { p: v(0, 0, 0), axis: v(1, 0, 0), r: 57.15 } } } as Member;
    expect(clash(chord, sad, fit)).toBeNull(); expect(clash(chord, web, fit)).not.toBeNull();
  });
  it('פלטה בצורה חופשית שהאלמנט חוצה את אמצעה', () => { const pl = mem('A', 'PL400x10', v(0, 0, 0), v(400, 0, 0), { contour: [{ s: 0, u: -200 }, { s: 400, u: -200 }, { s: 300, u: 200 }, { s: 0, u: 200 }] } as Partial<Member>); expect(clash(pl, mem('B', 'RD12', v(171, 63, -300), v(173, 61, 300)))).not.toBeNull(); expect(clash(pl, mem('B', 'RD12', v(390, 180, -300), v(390, 180, 300)))).toBeNull(); });
});

describe('מדרגות: שתי חדירות שהבדיקה הקודמת החמיצה', () => {
  const run = (f: object) => { const p = proj('stair'); p.objects[0]!.params = { ...p.objects[0]!.params, ...f }; return derive(p); };
  it('העמוד מחובר לקורת הראש, והמדרך העליון אינו פוגע בפלטה', () => { const m = run({}); expect(m.issues.filter((i) => i.severity === 'error')).toEqual([]); for (const i of [0, 1]) { expect(m.joints.get(`S1/C${i}:b`)?.site.main?.id).toBe('S1/H'); expect(m.joints.get(`S1/S${i}:b`)!.params.inner).toBe(true); } });
  it.each(['SHS80x5', 'SHS150x6', 'HEA160', 'HEA300', 'HEB300', 'IPE450'])('עמוד %s עומד מחוץ ללחי', (post) => { expect(run({ post }).issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]); });
});

it('הספרייה לא נטענה: הודעה אחת חוסמת, ולא "אין התנגשות"', async () => {
  vi.resetModules(); const e = await import('../src/connect/engine'), c = await import('../src/geometry/clash'), a = mem('A', 'IPE300', v(0, 0, 0), v(12000, 0, 0)), b = mem('B', 'RD20', v(500, -900, 0), v(500, 900, 0));
  expect(e.derive(proj('canopy')).issues.filter((i) => i.severity === 'error').map((i) => [i.code, i.message.includes('לא נטענה')])).toEqual([['CHECK_FAILED', true]]); expect(() => c.clash(a, b)).toThrow('לא נטענה'); expect(e.derive(newProject()).issues).toEqual([]); vi.resetModules();
});
