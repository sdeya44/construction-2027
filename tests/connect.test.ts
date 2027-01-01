import { describe, expect, it } from 'vitest';
import { strengthen } from '../src/connect/design';
import { derive } from '../src/connect/engine';
import { isStudio } from '../src/connect/studio';
import { CONN_TYPES } from '../src/connect/registry';
import { newProject } from '../src/model/defaults';
import type { Elem, Project } from '../src/model/types';
import { defaultParams, GENERATORS } from '../src/structures';

const structure = (gen: string, params = {}, rot = 0): Project => {
  const g = GENERATORS.find((x) => x.key === gen)!, p = newProject();
  p.objects.push({ id: 'o', gen, name: g.name, origin: { x: 0, y: 0, z: 0 }, rot, params: { ...defaultParams(g), ...params } });
  return p;
};
const errors = (p: Project) => derive(p).issues.filter((i) => i.severity === 'error').map((i) => i.message);
const free = (...e: Omit<Elem, 'id'>[]): Project => { const p = newProject(); p.elements = e.map((x, i) => ({ ...x, id: `E${i}` })); return p; };
const v = (x: number, y: number, z: number) => ({ x, y, z });

describe('כל מחולל מתחבר בלי התנגשויות', () => {
  for (const g of GENERATORS) it(g.name, () => {
    const m = derive(structure(g.key));
    expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    expect([...m.joints.values()].filter((j) => !j.type)).toEqual([]);
    expect(m.connections.length).toBeGreaterThan(5);
  });
  it('סיבוב מבנה אינו משנה את החיבורים', () => { expect(errors(structure('building', {}, 37))).toEqual([]); expect(errors(structure('shed', {}, 90))).toEqual([]); });
});

describe('כל סוג מחבר נבנה נקי', () => {
  const col = (p: string): Omit<Elem, 'id'> => ({ role: 'column', profile: p, a: v(0, 0, 0), b: v(0, 0, 4000) });
  const beam = (p: string, z = 3000): Omit<Elem, 'id'> => ({ role: 'beam', profile: p, a: v(0, 0, z), b: v(5000, 0, z) });
  const cases: Record<string, [Project, string]> = {
    haunch: [free(col('HEB300'), beam('IPE330')), 'E1:a'], endplate: [free(col('HEB300'), beam('IPE330')), 'E1:a'], fin: [free(col('HEB300'), beam('IPE330')), 'E1:a'],
    shearPlate: [free(col('HEB300'), beam('IPE330')), 'E1:a'], cleats: [free(col('HEB300'), beam('IPE330')), 'E1:a'], platePair: [free(col('SHS160x6'), beam('IPE240')), 'E1:a'],
    base4: [free(col('HEA240')), 'E0:a'], baseRibs: [free(col('HEA240')), 'E0:a'], baseIn: [free(col('HEA240')), 'E0:a'], basePin: [free(col('HEA240')), 'E0:a'],
    cap: [free(col('HEA160'), { role: 'beam', profile: 'IPE300', a: v(-3000, 0, 4000), b: v(3000, 0, 4000) }), 'E0:b'],
    apexPlate: [free({ role: 'rafter', profile: 'IPE300', a: v(-4000, 0, 3000), b: v(0, 0, 3600) }, { role: 'rafter', profile: 'IPE300', a: v(4000, 0, 3000), b: v(0, 0, 3600) }), 'E0:b~E1:b'],
    miter: [free({ role: 'chord', profile: 'SHS100x5', a: v(-4000, 0, 3000), b: v(0, 0, 3600) }, { role: 'chord', profile: 'SHS100x5', a: v(4000, 0, 3000), b: v(0, 0, 3600) }), 'E0:b~E1:b'],
    cover: [free({ role: 'beam', profile: 'IPE400', a: v(0, 0, 3000), b: v(4000, 0, 3000) }, { role: 'beam', profile: 'IPE400', a: v(4000, 0, 3000), b: v(9000, 0, 3000) }), 'E0:b~E1:a'],
    splicePlate: [free({ role: 'beam', profile: 'SHS150x6', a: v(0, 0, 3000), b: v(4000, 0, 3000) }, { role: 'beam', profile: 'SHS150x6', a: v(4000, 0, 3000), b: v(9000, 0, 3000) }), 'E0:b~E1:a'],
    gussetTongue: [free(col('HEB200'), { role: 'brace', profile: 'CHS88.9x4', a: v(0, 0, 600), b: v(3000, 0, 3000) }), 'E1:a'],
    gussetBolt: [free(col('HEB200'), { role: 'brace', profile: 'L80x8', a: v(0, 45, 600), b: v(3000, 45, 3000), up: v(-0.62, 0, 0.78) }), 'E1:a'],
    cornerTongue: [free(col('HEB200'), beam('IPE240', 4000), { role: 'brace', profile: 'CHS88.9x4', a: v(0, 0, 4000), b: v(2500, 0, 1500) }), 'E2:a'],
    cornerBolt: [free(col('HEB200'), beam('IPE240', 4000), { role: 'brace', profile: 'L80x8', a: v(0, 45, 4000), b: v(2500, 45, 1500), up: v(0.707, 0, 0.707) }), 'E2:a'],
    twinWeld: [free({ role: 'chord', profile: 'UPE160', a: v(0, 0, 3000), b: v(6000, 0, 3000), twin: { gap: 80, a: 1000, l: 200, t: 8 } }, { role: 'web', profile: 'SHS80x5', a: v(1500, 0, 3000), b: v(3500, 0, 5000) }), 'E1:a'],
    custom: [free(col('HEB300'), beam('IPE330')), 'E1:a'],
    weld: [free({ role: 'chord', profile: 'CHS139.7x6', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'web', profile: 'CHS76.1x4', a: v(0, 0, 3000), b: v(1200, 0, 4500) }), 'E1:a'],
    ...Object.fromEntries((['cleatPlate', 'cleatAngle'] as const).map((k) => [k, [free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'purlin', profile: 'C200x70x20x2.5', a: v(0, -3000, 3250), b: v(0, 3000, 3250) }), 'E1@E0']])),
    seatBolts: [free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'purlin', profile: 'IPE200', a: v(0, -3000, 3250), b: v(0, 3000, 3250) }), 'E1@E0'],
    ...Object.fromEntries(([['flyWeb', 'a'], ['flyLug', 'b']] as const).map(([k, e]): [string, [Project, string]] => { const p = structure('shed', { fly: 2 }); return [k, [p, `${derive(p).elems.find((x) => x.role === 'fly')!.id}:${e}`]]; })),
    hangBolt: [structure('shed'), 'o/HW0.0.1.DA:a'], hangLug: [structure('shed'), 'o/HH0.L.1.T:b'],
    seatWeld: [free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'purlin', profile: 'RHS100x50x4', a: v(0, -3000, 3200), b: v(0, 3000, 3200) }), 'E1@E0'],
  };
  for (const t of CONN_TYPES) if (t.key !== 'crossBolt' && !isStudio(t.key)) it(`${t.name} (${t.key})`, () => {
    const [p, id] = cases[t.key]!, q = { ...p, joints: { [id]: { type: t.key } } }, j = derive(q).joints.get(id);
    expect(j, `הצומת ${id} לא זוהה`).toBeTruthy();
    expect(j!.type?.key).toBe(t.key);
    expect(j!.problems).toEqual([]);
  });
});

describe('כללי בחירה ובדיקה', () => {
  const p = free({ role: 'column', profile: 'HEB300', a: v(0, 0, 0), b: v(0, 0, 4000) }, { role: 'beam', profile: 'IPE330', a: v(0, 0, 3000), b: v(5000, 0, 3000) });
  it('בחירה שאינה אפשרית נאמרת ולא מוחלפת', () => { const j = derive({ ...p, joints: { 'E1:a': { type: 'platePair' } } }).joints.get('E1:a')!; expect(j.type).toBeNull(); expect(j.error).toContain('חלול'); });
  it('פרמטר לא חוקי נדחה', () => { const j = derive({ ...p, joints: { 'E1:a': { type: 'fin', params: { rows: 1.7 } } } }).joints.get('E1:a')!; expect(j.error).toContain('שלם'); });
  it('בלי כוחות אין מסקנת חוזק', () => { expect(derive(p).joints.get('E1:a')!.report).toBeNull(); });
  it('חסר כוח נרשם ולא נחשב לאפס', () => { const r = derive({ ...p, joints: { 'E1:a': { type: 'endplate' } }, loads: { 'E1:a': { V: 50 } } }).joints.get('E1:a')!.report!; expect(r.status).toBe('none'); expect(r.missing.join()).toContain('M'); });
  it('כשל חוזק הופך לבעיה וחיזוק פותר אותו', () => {
    const q: Project = { ...p, loads: { 'E1:a': { V: 260 } } }, m = derive(q);
    expect(m.joints.get('E1:a')!.report!.status).toBe('fail');
    const r = strengthen(q, 'E1:a')!;
    expect(r).toBeTruthy(); expect(r.report.maxUtil).toBeLessThanOrEqual(1);
    expect(derive({ ...q, joints: { 'E1:a': r.choice } }).joints.get('E1:a')!.problems).toEqual([]);
  });
  it('קדח שהוזז לשפה מתגלה', () => { const j = derive({ ...p, joints: { 'E1:a': { type: 'fin', params: { e: 12 } } } }).joints.get('E1:a')!; expect(j.problems.join()).toContain('מהשפה'); });
  it('אלמנט ארוך מחומר הגלם מקבל תיקון שמוסיף המשך', () => {
    const q = free({ role: 'beam', profile: 'IPE300', a: v(0, 0, 3000), b: v(15000, 0, 3000) }), i = derive(q).issues.find((x) => x.code === 'LENGTH')!;
    expect(i.fix?.kind).toBe('splice');
    const s = derive({ ...q, splices: { E0: (i.fix as { at: number[] }).at } });
    expect([...s.joints.values()][0]!.type!.key).toBe('cover'); expect(s.issues.filter((x) => x.severity === 'error')).toEqual([]);
  });
});
