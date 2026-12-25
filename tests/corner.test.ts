import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/app/files';
import { derive } from '../src/connect/engine';
import { split } from '../src/connect/types/corner';
import { dimsOf } from '../src/connect/dims';
import { newProject } from '../src/model/defaults';
import type { ConnChoice, Elem, JointLoads, Project } from '../src/model/types';

const v = (x: number, y: number, z: number) => ({ x, y, z });
interface O { ang?: number; brace?: string; col?: string; beam?: string; roll?: number; off?: number; dz?: number; loads?: JointLoads; c?: ConnChoice }
/** עמוד, קורה בראשו ואלכסון שמגיע לנקודת המפגש של הצירים */
const node = ({ ang = 45, brace = 'CHS88.9x4', col = 'HEA160', beam = 'IPE200', off = 0, dz = 0, loads, c = { type: 'cornerTongue' } }: O = {}): Project => {
  const p = newProject(), a = (ang * Math.PI) / 180, L = 2500, el = (id: string, role: Elem['role'], profile: string, A: Elem['a'], B: Elem['a'], more: Partial<Elem> = {}): Elem => ({ id, role, profile, a: A, b: B, ...more });
  p.elements = [el('C', 'column', col, v(0, 0, 0), v(0, 0, 3000)), el('B', 'beam', beam, v(0, 0, 3000), v(5000, 0, 3000)), el('D', 'brace', brace, v(0, off, 3000 - dz), v(L * Math.cos(a), off, 3000 - dz - L * Math.sin(a)), /^L/.test(brace) ? { up: v(Math.sin(a), 0, Math.cos(a)) } : {})];
  p.joints = { 'D:a': c }; if (loads) p.loads = { 'D:a': loads }; return p;
};
const at = (o?: O) => derive(node(o)).joints.get('D:a')!;

describe('זיהוי פינה', () => {
  it('אלכסון שמגיע לפינה מכיר גם את הקורה, והבחירה האוטומטית היא פלטה פינתית במקום ריתוך ישיר באתר', () => { const p = node(); p.joints = {}; const j = derive(p).joints.get('D:a')!; expect([j.site.main?.id, j.site.mate?.id].sort()).toEqual(['B', 'C']); expect(j.type?.key).toBe('cornerTongue'); expect(j.problems).toEqual([]); });
  it('אלכסון שנגמר הרחק מהקורה אינו פינה, ונאמר למה', () => { const j = at({ dz: 700 }); expect(j.site.mate).toBeUndefined(); expect(j.error).toMatch(/לא מגיע לפינה/); });
});
describe('גאומטריה', () => {
  it('נבנית בלי בעיה בטווח של זוויות ופרופילים, ומרותכת לשני האלמנטים', () => {
    for (const ang of [30, 38, 45, 52, 60]) for (const beam of ['HEA100', 'IPE200', 'IPE300']) for (const brace of ['CHS60.3x4', 'CHS88.9x4', 'SHS80x4', 'L70x7']) {
      const j = at({ ang, beam, brace, c: { type: brace[0] === 'L' ? 'cornerBolt' : 'cornerTongue' } }), k = `${ang} ${beam} ${brace}`; expect(j.problems, k).toEqual([]);
      const g = j.b!.plates.find((x) => x.key === 'g')!.id; expect(new Set(j.b!.welds.filter((w) => w.between.includes(g)).flatMap((w) => w.between)), k).toEqual(new Set(['B', 'C', g]));
    }
  }, 120000);
  it('הפינה הקרובה של הלשון נשארת במרחק שנקבע משתי הפאות, והפאה הקרובה קובעת', () => {
    for (const ang of [32, 45, 60]) for (const gap of [15, 40]) { const j = at({ ang, c: { type: 'cornerTongue', params: { gap } } }), t = j.b!.plates.find((x) => x.key === 't')!, pts = t.contour.map((q) => j.b!.at(t, q[0], q[1])), C = Math.min(...pts.map((q) => q.x)) - 152 / 2, B = 3000 - 100 - Math.max(...pts.map((q) => q.z)), web = j.site.main!.id === 'C'; expect(web || j.site.main!.id === 'B').toBe(true); expect(Math.min(C, B), `${ang}`).toBeCloseTo(gap, 0); expect(Math.max(C, B)).toBeGreaterThanOrEqual(gap - 0.5); }
  });
  it('קו המידה של המרווח והאורכים מאומת', () => { const j = at(); expect(dimsOf(j.type!, j.site, j.params).map((d) => d.key)).toEqual(expect.arrayContaining(['gap', 'lb', 'lc', 'q', 'p', 'e'])); });
});
describe('חלוקת הכוח', () => {
  it('הפלטה בשיווי משקל, וכל אלמנט מקבל כוח בציר שלו בלבד', () => {
    for (const ang of [30, 45, 60]) { const a = (ang * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), ec = 76, eb = 100, yb = eb - (ec * sn) / c, F = 100e3, w = split({ c, sn, yb, ec, eb }, F);
      // ראשית במפגש הצירים. x לאורך הקורה, y למטה. האלכסון עובר בראשית, ולכן אין לו מומנט
      expect(Math.hypot(w.H, w.V)).toBeCloseTo(F, 3); expect(-w.V * ec + w.H * eb + w.Mc - w.Mb).toBeCloseTo(0, 2); expect(w.rest).toBeLessThan(1); expect(w.Mb).toBeCloseTo(w.H * eb, 2);
      // הקורה: גזירה בפאה כפול הזרוע, פחות המומנט בריתוך
      expect(w.H * eb - w.Mb).toBeCloseTo(0, 2); expect(w.V * ec - w.Mc).toBeCloseTo(0, 2); }
  });
  it('צירים מוסטים: המומנט מחושב ומונע מסקנה', () => { const j = at({ dz: 60, loads: { T: 60, C: 60 } }); expect(j.site.mate).toBeDefined(); const w = j.report!; expect(w.status).not.toBe('partial'); expect(w.uncovered?.join()).toMatch(/מוסטים/); });
  it('הריתוך לפי חישוב נפרד', () => {
    const j = at({ loads: { T: 80, C: 80 } }), r = j.report!, main = j.site.main!.id === 'C', a = Number(j.params.a), L = Number(j.params.lc) - Number(j.params.q) - 2 * a, F = 80e3 * Math.SQRT1_2, M = F * (main ? 76 : 100), fvw = 430 / Math.sqrt(3) / 0.85 / 1.25, u = Math.hypot((6 * M) / L ** 2, F / L) / (2 * a * fvw);
    const row = r.rows.find((x) => x.name === 'ריתוך הפלטה לנושא')!; expect(row.util).toBeCloseTo(u, 2);
  });
});
describe('סככה עם אלכסונים עד הפינה', () => {
  // לפני הפלטה הפינתית כל ארבעת ראשי האלכסונים נכשלו: הפלטה נכנסה לקורת הקשר
  it('נבנית בלי בעיה חוסמת, גם בצינור וגם בזוויתן, והתחתית נשארת על העמוד בלבד', () => {
    const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8'));
    for (const brace of ['CHS60.3x4', 'L70x7']) { const m = derive({ ...p, forces: null, joints: {}, objects: p.objects.map((o) => ({ ...o, params: { ...o.params, braceTop: 'corner', brace } })) }), top = [...m.joints.values()].filter((j) => j.family === 'brace' && j.site.mate && /BW/.test(j.id)); expect(top.length, brace).toBe(4); for (const j of top) { expect(j.type?.corner, j.id).toBe(true); expect(j.problems, j.id).toEqual([]); } expect([...m.joints.values()].filter((j) => /BW/.test(j.id) && j.type?.corner).length).toBe(4); }
  });
  it('ברירת המחדל לא השתנתה', () => { const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8')); expect([...derive(p).joints.values()].some((j) => j.type?.corner)).toBe(false); });
});
describe('הכוח שעובר במחבר הקורה', () => {
  it('נבדק גם עם הרכיב של האלכסון', () => {
    const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8')); expect(p.objects.length).toBe(1);
    const q = node(); q.forces = { at: '', engine: 't', version: '', modelKey: '', joints: { 'D:a': [{ member: 'D', combo: 'U1', N: 50, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 }], 'B:a': [{ member: 'B', combo: 'U1', N: 10, Vy: 0, Vz: 5, Mx: 0, My: 0, Mz: 0 }] } } as unknown as Project['forces'];
    const T = (c: string) => { const j = derive({ ...q, joints: { 'D:a': { type: c }, 'B:a': { type: 'endplate' } } }, true).joints.get('B:a')!; return j.report!.rows.map((r) => r.combo).filter((x) => /אלכסון/.test(x ?? '')).length; };
    expect(T('gussetTongue')).toBe(0); expect(T('cornerTongue')).toBeGreaterThan(0);
  });
});
