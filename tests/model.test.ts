import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { analysisInput } from '../src/app/analysis';
import { derive } from '../src/connect/engine';
import { designProps } from '../src/profiles/design';
import { catalogNames } from '../src/profiles/library';
import { sec } from '../src/profiles/sec';
import type { Project, SurfaceSetting } from '../src/model/types';
import { proj, withValues } from './results';

const build = (p: Project) => buildAnalysisModel(p, derive(p)), shed = (params: object = {}, rot = 0): Project => { const p = proj('shed', {}, rot); p.objects[0] = { ...p.objects[0]!, params: { ...p.objects[0]!.params, ...params } }; return p; };
const off = (p: Project, ...ids: string[]): Project => ({ ...p, surfaces: Object.fromEntries(ids.map((i) => [`S1/wall.${i}`, { on: false } as SurfaceSetting])) });

describe('עומס הקיר מגיע כולו לשלד', () => {
  it.each([[{}], [{ slope: 20 }], [{ height: 4500, girtStep: 1200 }], [{ postStep: 4000 }], [{ span: 12000 }]])('%o', (par) => {
    const p = shed(par), m = derive(p), { model: M, problems } = buildAnalysisModel(p, m), h = Number((p.objects[0]!.params as { height?: number }).height ?? 6000); expect(problems).toEqual([]);
    for (const side of ['L', 'R', 'F', 'B']) {
      const l = M.areas.filter((a) => a.side === side), z0 = Math.min(...l.filter((a) => M.elements.find((e) => e.id === a.element)!.role === 'girt').map((a) => a.from[2])), q = m.surfaces.find((s) => s.id === `S1/wall.${side}`)!.q, W = Math.hypot(q[1]!.x - q[0]!.x, q[1]!.y - q[0]!.y), H = Math.min(...q.slice(2).map((v) => v.z)), T = Math.max(...q.map((v) => v.z));
      // שטח הקיר מתוך מידות החוץ, פחות חצי הרצועה התחתונה שיורדת ליסוד
      const want = W * H + (W * (T - H)) / 2 - (W * z0) / 2, got = l.reduce((a, x) => a + x.width * Math.hypot(...x.from.map((c, i) => c - x.to[i]!)), 0); expect(got / want, side).toBeCloseTo(1, 2);
      // הקצה העליון נשען על קורה ולא נעלם
      expect(l.some((a) => ['beam', 'rafter'].includes(M.elements.find((e) => e.id === a.element)!.role)), side).toBe(true); expect(Math.max(...l.map((a) => a.width)) / h).toBeLessThan(0.5);
    }
  });
  it('פטת הקיר העליונה מקבלת חצי מהמרחק לקורה שמעליה, ולא יותר', () => { const M = build(shed()).model, g = M.areas.filter((a) => a.side === 'L' && a.from[2] > 4000 && M.elements.find((e) => e.id === a.element)!.role === 'girt'); expect(g.length).toBeGreaterThan(0); for (const a of g) expect(a.width).toBeLessThan(1750); });
});

describe('מבנה פתוח ומבנה בלי עומס', () => {
  const nw = (p: Project) => ({ ...p, basis: withValues(p.basis, { wind: false }) });
  it('קיר שהחיפוי שלו כבוי: הלחץ הפנימי לפי הפתח, ואין משקל חיפוי. כל הקירות כבויים: גג פתוח, ובלי φ אין רוח. בלי רוח יש אנליזה', () => {
    const p = off(shed(), 'F'), a = analysisInput(p, derive(p)); expect(a.problems).toEqual([]); expect(a.model!.shapes[0]!.open!.list.map((o) => o.side)).toEqual(['F']); const w = off(shed(), 'L', 'R', 'F', 'B'); expect(analysisInput(w, derive(w)).problems.join()).toMatch(/אין עדיין חישוב רוח ל: סככה.*φ/); const q = nw(p), b = analysisInput(q, derive(q)); expect(b.problems).toEqual([]); expect(b.model!.areas.some((x) => x.side === 'F')).toBe(false);
  });
  it('סככה פתוחה, בלי פטות קיר ובלי חזיתות', () => { const p = nw(shed({ girts: false, gable: false })); expect(analysisInput(p, derive(p)).problems.join()).toMatch(/יש חיפוי ואין פטות.*מעטפת/); const q = off(p, 'L', 'R', 'F', 'B'); expect(analysisInput(q, derive(q)).problems).toEqual([]); });
  it('מבנה שאין בו משטח נושא עומס אינו מוצג כמחושב', () => { for (const g of ['stair', 'rack']) { const p = nw(proj(g)); expect(build(p).problems.join(), g).toContain('משקל עצמי בלבד'); } });
  it('אלמנטים חופשיים ליד סככה נרשמים כהנחה', () => { const p = shed(); p.elements = [{ id: 'q', role: 'column', profile: 'HEB200', a: { x: 60000, y: 0, z: 0 }, b: { x: 60000, y: 0, z: 3000 } }]; expect(build(p).notes.join()).toContain('אלמנטים חופשיים'); });
});

it('סטיית העמודים בכיווני המבנה גם כשהוא מסובב', () => { for (const r of [0, 37, 90]) for (const c of build(shed({}, r)).model.columns) { const a = (r * Math.PI) / 180; expect(c.ax[0]).toBeCloseTo(Math.cos(a), 9); expect(c.ax[1]).toBeCloseTo(Math.sin(a), 9); expect(c.ay[0]).toBeCloseTo(-Math.sin(a), 9); } });
it('חתכים לבדיקה מול הטבלאות (engine/tests/sections.json)', () => {
  const o = Object.fromEntries(catalogNames().flatMap((g) => g.names).map((n) => { const s = sec(n).p.props, r = (x: number) => Number(x.toPrecision(7)); return [n, { A: r(s.area), Iy: r(s.Iy), Iz: r(s.Iz), It: r(designProps(n).It ?? 0) }]; })), f = 'engine/tests/sections.json';
  if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, JSON.stringify(o)); expect(o).toEqual(JSON.parse(readFileSync(f, 'utf8')));
});
it('גגון עם חיבורים קשיחים, לבדיקה מול חישוב ידני (engine/tests/canopy.json)', () => {
  const p0 = proj('canopy'), q = { ...p0, basis: withValues(p0.basis, { wind: false }) }, p = { ...q, fixity: Object.fromEntries([...derive(q).joints.values()].filter((j) => ['base', 'cap'].includes(j.family)).map((j) => [j.id, 'rigid' as const])) }, b = build(p), f = 'engine/tests/canopy.json', t = JSON.stringify(b.model); expect(b.problems).toEqual([]);
  if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, t); expect(JSON.parse(t)).toEqual(JSON.parse(readFileSync(f, 'utf8')));
});
