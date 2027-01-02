import { expect, it } from 'vitest';
import { fit, type Suggestion } from '../src/checks/sizing';
import type { Model } from '../src/connect/engine';
import type { Project } from '../src/model/types';

it('הצעה אחת שאינה מתאימה למחבר אינה מבטלת את השאר', () => {
  const p = { objects: [], elements: [{ id: 'col', profile: 'HEA240' }, { id: 'rod', profile: 'L60x6' }] } as unknown as Project, none = { issues: [], joints: new Map() } as unknown as Model;
  const s = (id: string, profile: string, to: string) => ({ id, label: id, profile, to, state: 'fail', util: 2, toUtil: 0.8, toState: 'ok', why: '', kg: 1, note: '', at: { elems: [id] }, members: [id] }) as unknown as Suggestion;
  // הצומת של המוט אינו נבנה בשום זוויתן מעל L60x6
  const build = (q: Project) => { const bad = q.elements.find((e) => e.id === 'rod')!.profile !== 'L60x6'; return { issues: [], joints: new Map(bad ? [['j', { id: 'j', error: 'אין מחבר', problems: [], site: { sec: { id: 'rod' } } }]] : []) } as unknown as Model; };
  const l = fit(p, none, [s('col', 'HEA240', 'HEA300'), s('rod', 'L60x6', 'L80x8')], build); expect(l.map((x) => x.to)).toEqual(['HEA300', null]);
});
