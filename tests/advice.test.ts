import { describe, expect, it } from 'vitest';
import { valueOf } from '../src/basis';
import { accept, gapOf, spacing, type Plan } from '../src/checks/advice';
import type { Suggestion } from '../src/checks/sizing';
import { derive } from '../src/connect/engine';
import type { Project } from '../src/model/types';
import { caseProject } from './sweep/cases';

const p = caseProject({ name: '', params: {} }), o = p.objects[0]!, m = derive(p);
const short = (key: string, near: number) => ({ id: `S1.${key}`, label: key, at: { obj: 'S1', key }, near, util: 3, state: 'fail', to: null }) as unknown as Suggestion;
describe('מרווח פטות', () => {
  it('נמדד מהמבנה, ולא מהערך שנקבע', () => { const g = gapOf(p, o, 'purlin'); expect(g).toBeLessThan(1500); expect(g).toBeGreaterThan(1300); expect(gapOf(p, { ...o, rot: 30, origin: { x: 5000, y: 0, z: 0 } }, 'purlin')).toBeCloseTo(g, 3); });
  it('קטן לפי הפרופיל הטוב ביותר שנוסה, והמרווח בפועל באמת יורד', () => {
    const x = spacing(p, m, [short('girt', 1.22), short('purlin', 1.01)])!, q = x.apply(p, '', ''); expect(x.rows.map((r) => r.from)).toEqual(['1500', '1500']);
    expect(gapOf(q, q.objects[0]!, 'girt')).toBeLessThanOrEqual((gapOf(p, o, 'girt') * 0.95) / 1.22); expect(gapOf(q, q.objects[0]!, 'purlin')).toBeLessThanOrEqual((gapOf(p, o, 'purlin') * 0.95) / 1.02); expect(derive(q).issues.filter((i) => i.code === 'CLASH')).toEqual([]);
  });
  it('קבוצה שאינה פטה אינה מקבלת הצעת מרווח', () => expect(spacing(p, m, [short('post', 1.3)])).toBeNull());
});
describe('אישור', () => {
  const plan = (id: string): Plan => ({ id, title: '', why: '', rows: [], apply: (x) => ({ ...x, name: id }) as Project }), before = { ...p, joints: {} }, now = { ...p, joints: { a: { type: 'fin' } } } as Project;
  it('יסוד שומר את המחברים שחוזקו, ומרווח מחזיר אותם', () => { expect(accept([plan('foot')], before, now, '', '').joints).toEqual(now.joints); expect(accept([plan('spacing'), plan('foot')], before, now, '', '').joints).toEqual({}); expect(valueOf(before.basis, 'footL')).toBe(1000); });
});
