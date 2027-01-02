import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { commands, like, search, TOPICS } from '../src/app/commands';
import { load, get, select, setUi } from '../src/app/store';
import { newProject } from '../src/model/defaults';
import { parseProject } from '../src/app/files';
import { neighbours } from '../src/app/panels/ElemCard';
import { GROUPS } from '../src/basis';

const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8'));
const file = { save: () => {}, open: () => {}, fresh: () => {} }, by = (id: string) => commands(file).find((c) => c.id === id)!;
describe('כל הפעולות', () => {
  beforeEach(() => { load({ ...p, forces: null }); setUi({ dialog: null, focus: null, ws: 'model' }); });
  it('כל פעולה מופיעה פעם אחת, ובכל נושא יש פעולות נפוצות', () => {
    const l = commands(file); expect(new Set(l.map((c) => c.id)).size).toBe(l.length); expect(new Set(l.map((c) => c.name)).size).toBe(l.length);
    for (const t of TOPICS) { const n = l.filter((c) => c.topic === t && c.top).length; expect(n, t).toBeGreaterThan(1); expect(n, t).toBeLessThan(8); }
  });
  it('חיפוש מוצא לפי מילה נרדפת, ושם שמתחיל במילה קודם', () => {
    const l = commands(file), f = (q: string) => search(l, q).map((c) => c.id);
    expect(f('רוח')[0]).toBe('basis-wind'); expect(f('ניסטינג')).toContain('nest'); expect(f('קיר פטת')).toContain('draw-girt'); expect(f('מילה שאינה קיימת')).toEqual([]); expect(f('  ')).toEqual([]);
  });
  it('כל קבוצת הגדרות נפתחת ישר', () => { for (const g of GROUPS) { by(`basis-${g.id}`).run(); expect(get().ui).toMatchObject({ dialog: 'basis', focus: `basis:${g.id}` }); } });
  it('פעולה שאינה זמינה אומרת למה', () => {
    select([]); expect(by('delete').off?.()).toMatch(/בוחרים/); expect(by('size').off?.()).toMatch(/אנליזה/); select([get().m.elems[0]!.id]); expect(by('delete').off?.()).toBeNull();
    load(newProject()); expect(by('lists').off?.()).toMatch(/מודל/);
  });
  it('בחירת הזהים בוחרת אותו תפקיד, פרופיל ואורך', () => {
    const e = get().m.elems.find((x) => x.role === 'column')!; select([e.id]); like('same'); const s = get().m.elems.filter((x) => get().ui.sel.includes(x.id)); expect(s.length).toBeGreaterThan(1); expect(s.every((x) => x.role === 'column' && x.profile === e.profile)).toBe(true);
  });
  it('פרופילים סמוכים נשארים באותה סדרה', () => { expect(neighbours('IPE220')).toEqual(['IPE180', 'IPE200', 'IPE220', 'IPE240', 'IPE270']); expect(neighbours('IPE80')[0]).toBe('IPE80'); expect(neighbours('לא קיים')).toEqual([]); });
  it('פרופיל Z במידה שאינה ברשימה מקבל שכנים לפי המשקל', () => { const n = neighbours('Z200x80x20x2'); expect(n).toContain('Z200x80x20x2'); expect(n.length).toBeGreaterThanOrEqual(3); expect(n.every((x) => x.startsWith('Z'))).toBe(true); });
});
