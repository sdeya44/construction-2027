import { describe, expect, it } from 'vitest';
import { derive } from '../src/connect/engine';
import { broken, follows, suggest, settle } from '../src/connect/links';
import { newProject } from '../src/model/defaults';
import { cleanChoice } from '../src/app/actions';
import { strengthen } from '../src/connect/design';
import type { ConnChoice, Project } from '../src/model/types';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const pr = (beam: string, c?: ConnChoice): Project => { const p = newProject(); p.elements = [{ id: 'C', role: 'column', profile: 'HEB300', a: v(0, 0, 0), b: v(0, 0, 4000) }, { id: 'B', role: 'beam', profile: beam, a: v(0, 0, 3000), b: v(5000, 0, 3000) }]; if (c) p.joints = { 'B:a': c }; return p; };
const at = (beam: string, c?: ConnChoice) => derive(pr(beam, c)).joints.get('B:a')!;
const fin: ConnChoice = { type: 'fin', params: { d: 16, p: 60, rows: 2 } };

describe('קשרים בין מידות', () => {
  it('פרט בלי קשרים נשאר בדיוק כמו שהיה', () => { const j = at('IPE300', fin); expect(settle(j.type!, j.site, j.params, fin).params).toBe(j.params); });
  it('מידה שקשורה לפרופיל משתנה איתו, ומידה שקשורה לבורג משתנה איתו', () => {
    const c = { ...fin, links: { p: { s: '$h', f: 0.25, c: 0 }, e: { s: '$d0', f: 2, c: 0 } } };
    expect(at('IPE300', c).params).toMatchObject({ p: 75, e: 36 }); expect(at('IPE400', c).params).toMatchObject({ p: 100, e: 36 });
    const j = at('IPE400', { ...c, params: { ...c.params, d: 20 } }); expect(j.params).toMatchObject({ e: 44 }); expect(j.problems).toEqual([]);
    const b = j.b!.plates[0]!.holes.map((h) => h.y).sort((x, y) => x - y); expect(b[1]! - b[0]!).toBeCloseTo(100);
  });
  it('שרשרת מחושבת בסדר הנכון, ועיגול ל-5 כלפי מעלה', () => { const j = at('IPE300', { ...fin, links: { e: { s: 'p', f: 0.5, c: 1 }, p: { s: '$d0', f: 3, c: 0, r5: true } } }); expect(j.params).toMatchObject({ p: 55, e: 29 }); });
  it('מעגל וקשר למידה שאינה קיימת נעצרים עם הסבר, ולא נבנים', () => {
    expect(at('IPE300', { ...fin, links: { e: { s: 'p', f: 1, c: 0 }, p: { s: 'e', f: 1, c: 0 } } }).problems[0]).toMatch(/מעגל/); expect(at('IPE300', { ...fin, links: { e: { s: 'zz', f: 1, c: 0 } } }).problems[0]).toMatch(/אינה קיימת/);
    expect(follows({ e: { s: 'p', f: 1, c: 0 }, p: { s: '$h', f: 1, c: 0 } }, 'e', '$h')).toBe(true); expect(follows({ e: { s: 'p', f: 1, c: 0 } }, 'p', 'e')).toBe(false);
  });
  it('קשר שמוביל אל מחוץ לתחום נדחה ואינו נחתך בשקט', () => { expect(at('IPE300', { ...fin, links: { p: { s: '$h', f: 5, c: 0 } } }).problems[0]).toMatch(/גדול מהמקסימום/); });
  it('כלל שנשבר חוסם את הצומת, ומפרט כמה נדרש', () => {
    const c: ConnChoice = { ...fin, limits: { p: { min: ['$d0', 3.5] } } }, j = at('IPE300', c); expect(broken(j.type!, j.site, j.params, c.limits)).toMatchObject([{ key: 'p', side: 'min', bound: 63 }]); expect(j.problems.join()).toMatch(/לפחות 63/);
    expect(at('IPE300', { ...c, params: { ...c.params, p: 65 } }).problems).toEqual([]);
  });
  it('קשר נשמר בקובץ, ושדות ריקים לא', () => { expect(cleanChoice({ ...fin, links: {}, limits: { p: {} }, locked: [] })).toEqual(fin); const c = { ...fin, links: { p: { s: '$h', f: 0.2, c: 0 } } }; expect(cleanChoice(JSON.parse(JSON.stringify(c)))).toEqual(c); });
  it('ההצעות קרובות לערך הקיים', () => { expect(suggest(60, 110, '$b')[0]).toEqual({ s: '$b', f: 1, c: -50 }); expect(suggest(27, 18, '$d0')[0]).toMatchObject({ f: 1.5, c: 0 }); });
});
describe('חיזוק אוטומטי', () => {
  const run = (c: ConnChoice) => { const p = pr('IPE300', c); p.loads = { 'B:a': { V: 160, T: 0, C: 0, M: 0 } }; return strengthen(p, 'B:a'); };
  it('שומר על קשר, על נעילה ועל כלל', () => {
    const free = run(fin)!; expect(free.state.params.t).toBeGreaterThan(0);
    const r = run({ ...fin, params: { ...fin.params, t: 12 }, locked: ['t'], links: { e: { s: '$d0', f: 2, c: 0 } }, limits: { p: { max: ['num', 70] } } });
    expect(r).not.toBeNull(); const q = r!.state.params; expect(q.t).toBe(12); expect(q.e).toBe(2 * (Number(q.d) + 2)); expect(q.p).toBeLessThanOrEqual(70); expect(r!.choice.links).toBeDefined(); expect(r!.report.status).not.toBe('fail');
  });
});
