import { beforeEach, describe, expect, it } from 'vitest';
import { commands } from '../../src/app/commands';
import { actionFor, badCombo, comboOf, DEFAULT_KEYS, keyFor, resetKey, resetKeys, setKey } from '../../src/app/shell/keys';
import { ctxOpen, layout, setLayout, toggleCtx, toggleFocus, toggleTree, treeOpen } from '../../src/app/shell/layout';
import { enter, ENVS, envOf } from '../../src/app/shell/environments';
import { find } from '../../src/app/shell/find';
import { RIBBON_IDS } from '../../src/app/shell/Shell';
import { get, load, openJoint, setUi } from '../../src/app/store';
import { flatten, type TreeNode } from '../../src/app/ui';
import { readFileSync } from 'node:fs';
import { parseProject } from '../../src/app/files';

const key = (code: string, k: string, m: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> = {}) => comboOf({ code, key: k, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...m });
const all = () => commands({ save: () => {}, open: () => {}, fresh: () => {} });

describe('קיצורי מקלדת', () => {
  beforeEach(resetKeys);
  it('לפי המקש הפיזי, גם במקלדת עברית', () => { expect(key('KeyC', 'ב')).toBe('C'); expect(key('KeyS', 'ד', { ctrlKey: true })).toBe('Ctrl+S'); expect(key('Slash', '?', { shiftKey: true })).toBe('?'); expect(key('ShiftLeft', 'Shift', { shiftKey: true })).toBeNull(); });
  it('לכל קיצור ברירת מחדל יש פעולה, ואין כפילות', () => { const ids = new Set(all().map((c) => c.id)); expect(Object.keys(DEFAULT_KEYS).filter((id) => !ids.has(id))).toEqual([]); expect(new Set(Object.values(DEFAULT_KEYS)).size).toBe(Object.keys(DEFAULT_KEYS).length); });
  it('שינוי מחליף, צירוף תפוס או שמור נדחה', () => { expect(setKey('measure', 'B')).toEqual({ taken: 'draw-beam' }); expect(setKey('measure', 'Escape')).toHaveProperty('bad'); expect(badCombo('5')).not.toBeNull(); expect(setKey('measure', 'Q')).toBeNull(); expect(actionFor('Q')).toBe('measure'); expect(actionFor('M')).toBeNull(); expect(all().find((c) => c.id === 'measure')!.keys).toBe('Q'); });
  it('הסרה, וחזרה לברירת מחדל שנתפסה', () => { setKey('measure', ''); expect(keyFor('measure')).toBeUndefined(); expect(setKey('fit', 'M')).toBeNull(); expect(resetKey('measure')).toEqual({ taken: 'fit' }); });
  it('Ctrl+Shift+Z מחזיר, כמו קודם', () => { expect(actionFor('Ctrl+Shift+Z')).toBe('redo'); });
});
describe('פריסה', () => {
  beforeEach(() => setLayout({ tree: null, ctx: true, width: 300, focus: false }));
  it('העץ מצומצם כדי שהמודל יהיה גדול, פתוח בשרטוטים ובמסך רחב, אלא אם נבחר אחרת', () => { expect(treeOpen(layout(), 1920)).toBe(false); expect(treeOpen(layout(), 2200)).toBe(true); expect(treeOpen(layout(), 1280, true)).toBe(true); toggleTree(false); expect(treeOpen(layout(), 1200)).toBe(true); toggleTree(true); expect(treeOpen(layout(), 2560, true)).toBe(false); });
  it('מצב ממוקד סוגר הכול וחוזר למה שהיה', () => { toggleFocus(); expect([treeOpen(layout(), 2560), ctxOpen(layout())]).toEqual([false, false]); toggleFocus(); expect([treeOpen(layout(), 2560), ctxOpen(layout())]).toEqual([true, true]); });
  it('פתיחת חלונית יוצאת מהמצב הממוקד', () => { toggleFocus(); toggleCtx(); expect(layout().focus).toBe(false); expect(ctxOpen(layout())).toBe(true); });
  it('רוחב מוגבל', () => { setLayout({ width: 9999 }); expect(layout().width).toBe(480); setLayout({ width: NaN }); expect(layout().width).toBe(300); });
});
describe('סביבות', () => {
  beforeEach(() => load(parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8'))));
  it('כל מסך שייך לסביבה אחת', () => { const ws = ENVS.flatMap((e) => e.tabs.map((t) => t.ws)); expect(ws).toHaveLength(7); expect(new Set(ws).size).toBe(7); });
  it('סיור בכל הסביבות אינו משנה את הפרויקט, הבחירה, המבט והמסננים', () => {
    const { p, m } = get(), id = m.elems[0]!.id; setUi({ sel: [id], solo: [id], view: { k: 'x', at: 0 }, show: { ...get().ui.show, bolts: false } }); const u = get().ui;
    for (const e of ENVS) for (const t of e.tabs) if (t.ws !== get().ui.ws) { enter(e.id, t.ws); expect(get().ui.ws).toBe(t.ws); } enter('model', 'model');
    expect(get().p).toBe(p); expect(get().m).toBe(m); expect(get().dirty).toBe(false); expect(get().ui).toMatchObject({ sel: [id], solo: [id], view: u.view, show: u.show });
  });
  it('צומת פתוח נזכר בסביבה שלו, ולחיצה חוזרת מנקה', () => { const id = [...get().m.joints.keys()][0]!; openJoint(id); enter('make'); expect(get().ui.jointId).toBeNull(); enter('joints'); expect(get().ui.jointId).toBe(id); enter('joints'); expect(get().ui.jointId).toBeNull(); });
  it('פרויקט אחר לא יורש צומת', () => { openJoint([...get().m.joints.keys()][0]!); enter('make'); load({ ...get().p, id: 'other' }); enter('joints'); expect(get().ui.jointId).toBeNull(); });
  it('חיפוי שנדלק למעטפת כבה ביציאה ממנה', () => { enter('model', 'envelope'); expect(get().ui.show.clad).toBe(true); enter('model', 'model'); expect(get().ui.show.clad).toBe(false); });
  it('כל פקודה בסרגל קיימת', () => { const ids = new Set(all().map((c) => c.id)); expect(RIBBON_IDS.filter((x) => !ids.has(x))).toEqual([]); });
});
describe('חיפוש', () => {
  beforeEach(() => load(parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8'))));
  const names = (q: string) => find(get(), q).map((h) => h.name);
  it('ציר, פרופיל, מספר חלק, קוד מחבר ושרטוט', () => { const prof = get().m.elems[0]!.profile, before = get().p; expect(names('A')[0]).toBe('ציר A'); expect(names('ציר A')[0]).toBe('ציר A'); expect(names(prof.toLowerCase())[0]).toBe(prof); expect(names('J-01')[0]).toBe('J-01'); expect(find(get(), 'E-01')[0]!.group).toBe('שרטוטים'); const part = find(get(), prof).find((h) => h.group === 'חלקים')!; expect(names(part.name)[0]).toBe(part.name); for (const q of ['A', 'J-01', 'E-01', part.name]) find(get(), q)[0]!.run(); expect(get().p).toBe(before); });
  it('ריק ולא קיים', () => { expect(find(get(), '  ')).toEqual([]); expect(find(get(), 'אאאבבב')).toEqual([]); });
});
it('עץ: רק ענפים פתוחים, עם רמה ומיקום', () => { const n: TreeNode[] = [{ id: 'a', label: 'a', children: [{ id: 'b', label: 'b' }] }, { id: 'c', label: 'c' }]; expect(flatten(n, () => false).map((r) => r.n.id)).toEqual(['a', 'c']); expect(flatten(n, () => true).map((r) => [r.n.id, r.level, r.pos, r.size, r.parent])).toEqual([['a', 1, 1, 2, null], ['b', 2, 1, 1, 'a'], ['c', 1, 2, 2, null]]); expect(envOf('check').id).toBe('eng'); });
