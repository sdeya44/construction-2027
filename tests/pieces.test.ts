import { describe, expect, it } from 'vitest';
import * as A from '../src/app/actions';
import { get, load, undo } from '../src/app/store';
import { newProject } from '../src/model/defaults';
import { piecesOf, renameKey } from '../src/model/pieces';
import type { Elem, Project } from '../src/model/types';
import { proj as generated } from './results';

/** חיתוך, פיצול והזזה של אלמנט: הפלדה נשמרת, וכל הגדרה נשארת במחבר שלה */
const v = (x: number, y: number, z: number) => ({ x, y, z });
const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); };
const E = (id: string, role: Elem['role'], profile: string, a: Elem['a'], b: Elem['b']): Elem => ({ id, role, profile, a, b, ...(role === 'column' ? { up: v(1, 0, 0) } : {}) });
const beam = (x: Partial<Project> = {}, more: Elem[] = []): Project => ({ ...newProject('t'), elements: [E('B', 'beam', 'IPE300', v(0, 0, 3000), v(6000, 0, 3000)), E('C1', 'column', 'HEA240', v(0, 0, 0), v(0, 0, 4000)), E('C2', 'column', 'HEA240', v(6000, 0, 0), v(6000, 0, 4000)), ...more], ...x });
const open = async (p: Project) => { load(p); await idle(); };
const spans = () => get().m.elems.filter((e) => e.role === 'beam' && e.a.z === 3000 && e.a.y === 0 && e.b.y === 0).map((e) => [Math.round(e.a.x), Math.round(e.b.x)]).sort((a, b) => a[0]! - b[0]!);
/** ערך הגזירה שהוזן, לפי המקום הפיזי של הצומת. צומת חסר מכשיל */
const forces = () => Object.fromEntries(Object.entries(get().p.loads).map(([k, l]) => { const s = get().m.sites.get(k); expect(s, `צומת חסר: ${k}`).toBeTruthy(); return [Math.round(s!.p.x), l.V]; }));

describe('חיתוך נוסף באלמנט', () => {
  it('פרט, כוח והתנהגות של הקצה הימני נשארים בקצה הימני', async () => {
    await open(beam({ splices: { B: [3000] }, loads: { 'B~2:b': { V: 50 } }, joints: { 'B~2:b': { type: 'endplate' } }, fixity: { 'B~2:b': 'rigid' } }));
    A.addSplices('B~1', [1500]); await idle();
    expect(spans()).toEqual([[0, 1500], [1500, 3000], [3000, 6000]]); expect(forces()).toEqual({ 6000: 50 });
    expect(get().p.joints).toEqual({ 'B~3:b': { type: 'endplate' } }); expect(get().p.fixity).toEqual({ 'B~3:b': 'rigid' }); expect(get().m.joints.get('B~3:b')!.type!.key).toBe('endplate');
  });
  it('הגדרה של חיבור המשך אינה עוברת לחיבור המשך אחר', async () => {
    await open(beam({ splices: { B: [2000, 4000] }, loads: { 'B~1:b~B~2:a': { V: 7 }, 'B~2:b~B~3:a': { V: 9 } } }));
    A.addSplices('B~1', [1000]); await idle(); expect(forces()).toEqual({ 2000: 7, 4000: 9 });
  });
  it('החיתוך הראשון באלמנט שלם', async () => {
    await open(beam({ loads: { 'B:a': { V: 1 }, 'B:b': { V: 2 } } })); A.addSplices('B', [2500]); await idle();
    expect(spans()).toEqual([[0, 2500], [2500, 6000]]); expect(forces()).toEqual({ 0: 1, 6000: 2 });
  });
  it('המרחק נמדד מתחילת הקטע שנבחר', async () => {
    await open(beam({ splices: { B: [3000] } })); A.addSplices('B~2', [1000]); await idle(); expect(spans()).toEqual([[0, 3000], [3000, 4000], [4000, 6000]]);
  });
  it('חיתוך צמוד לחיתוך קיים נדחה', async () => { await open(beam({ splices: { B: [3000] } })); const p = get().p; A.addSplices('B~2', [50]); expect(get().p).toBe(p); });
  it('יותר מתשעה קטעים', async () => {
    const cuts = Array.from({ length: 9 }, (_, i) => 500 * (i + 1)), loads = Object.fromEntries(cuts.map((c, i) => [i === 8 ? 'B~10:a~B~9:b' : `B~${i + 1}:b~B~${i + 2}:a`, { V: c }]));
    await open(beam({ splices: { B: cuts }, loads })); A.addSplices('B~10', [700]); await idle(); expect(forces()).toEqual(Object.fromEntries(cuts.map((c) => [c, c])));
    A.addSplices('B~1', [250]); await idle(); expect(forces()).toEqual(Object.fromEntries(cuts.map((c) => [c, c])));
  });
  it('פטה שנשענת על האלמנט: ההגדרה הולכת לפי המקום שלה', async () => {
    const G = [E('P1', 'purlin', 'C200x80x25x3', v(1000, -1500, 3250), v(1000, 1500, 3250)), E('P2', 'purlin', 'C200x80x25x3', v(5000, -1500, 3250), v(5000, 1500, 3250))];
    await open(beam({}, G)); const seat = [...get().m.sites.keys()].filter((k) => k.includes('@')); expect(seat).toHaveLength(2);
    await open(beam({ loads: Object.fromEntries(seat.map((k) => [k, { V: get().m.sites.get(k)!.p.x }])) }, G));
    A.addSplices('B', [3000]); await idle(); expect(forces()).toEqual({ 1000: 1000, 5000: 5000 });
    A.addSplices('B~1', [2000]); await idle(); expect(forces()).toEqual({ 1000: 1000, 5000: 5000 });
  });
  it('איפוס האלמנט מחזיר את הגדרות הקצוות ומסיר את של חיבור ההמשך', async () => {
    await open(beam({ splices: { B: [3000] }, loads: { 'B~1:a': { V: 1 }, 'B~1:b~B~2:a': { V: 5 }, 'B~2:b': { V: 2 } } }));
    A.resetElements(['B~2']); await idle(); expect(spans()).toEqual([[0, 6000]]); expect(forces()).toEqual({ 0: 1, 6000: 2 }); expect(get().ui.toast).toBeTruthy();
  });
});

describe('פיצול לשני אלמנטים', () => {
  it('פיצול קטע אינו מוחק פלדה, וחיבור ההמשך נשאר', async () => {
    await open(beam({ splices: { B: [3000] }, loads: { 'B~1:a': { V: 1 }, 'B~1:b~B~2:a': { V: 5 }, 'B~2:b': { V: 2 } } }));
    A.splitElement('B~2', 1000); await idle(); expect(spans()).toEqual([[0, 3000], [3000, 4000], [4000, 6000]]); expect(forces()).toEqual({ 0: 1, 3000: 5, 6000: 2 });
    expect(get().p.elements).toHaveLength(4); expect(get().p.splices).toEqual({ B: [3000] });
  });
  it('פיצול בקטע השמאלי מעביר את חיבור ההמשך לאלמנט החדש', async () => {
    await open(beam({ splices: { B: [3000] }, loads: { 'B~1:b~B~2:a': { V: 5 }, 'B~2:b': { V: 2 } } }));
    A.splitElement('B~1', 1200); await idle(); expect(spans()).toEqual([[0, 1200], [1200, 3000], [3000, 6000]]); expect(forces()).toEqual({ 3000: 5, 6000: 2 }); expect(Object.values(get().p.splices)).toEqual([[1800]]);
  });
  it('פיצול חוזר של אלמנט ממחולל: האורך, הכוחות וההתנהגות נשמרים', async () => {
    const p0 = generated('shed'); await open(p0); const col = get().m.elems.find((e) => e.role === 'column')!, L = Math.hypot(col.b.x - col.a.x, col.b.y - col.a.y, col.b.z - col.a.z);
    const keys = [...get().m.sites.values()].filter((s) => s.sec.id === col.id && !s.id.includes('@')).map((s) => s.id); expect(keys.length).toBeGreaterThan(0);
    const place = Object.fromEntries(keys.map((k) => [k, get().m.sites.get(k)!.p])), weight = () => get().m.elems.filter((e) => e.profile === col.profile).reduce((n, e) => n + Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y, e.b.z - e.a.z), 0), before = weight();
    await open({ ...p0, loads: Object.fromEntries(keys.map((k, i) => [k, { V: i + 1 }])), fixity: Object.fromEntries(keys.map((k) => [k, 'pinned' as const])) });
    A.splitElement(col.id, L / 2); await idle(); A.splitElement(get().ui.sel[1]!, L / 4); await idle();
    expect(weight()).toBeCloseTo(before, 3); expect(Object.keys(get().p.fixity)).toHaveLength(keys.length);
    const now = Object.entries(get().p.loads); expect(now).toHaveLength(keys.length);
    for (const [k, l] of now) { const q = get().m.sites.get(k)!, was = place[keys[l.V! - 1]!]!; expect(q, k).toBeTruthy(); expect(Math.hypot(q.p.x - was.x, q.p.y - was.y, q.p.z - was.z)).toBeLessThan(1); }
  });
  it('ביטול מחזיר את הפרויקט בדיוק', async () => { const p = beam({ splices: { B: [3000] }, loads: { 'B~2:b': { V: 2 } } }); await open(p); const was = JSON.stringify(get().p); A.splitElement('B~2', 1000); await idle(); undo(); await idle(); expect(JSON.stringify(get().p)).toBe(was); });
});

describe('הזזת קצה של אלמנט עם חיבור המשך', () => {
  it('קצה פנימי של קטע אינו ניתן להזזה', async () => { await open(beam({ splices: { B: [3000] } })); const p = get().p; A.moveEnd('B~2', 'a', v(3500, 0, 3000)); expect(get().p).toBe(p); });
  it('הזזת ההתחלה משאירה את חיבור ההמשך במקומו', async () => {
    await open(beam({ splices: { B: [3000] }, loads: { 'B~1:b~B~2:a': { V: 5 }, 'B~2:b': { V: 2 } } }));
    A.moveEnd('B~1', 'a', v(-1000, 0, 3000)); await idle(); expect(spans()).toEqual([[-1000, 3000], [3000, 6000]]); expect(forces()).toEqual({ 3000: 5, 6000: 2 });
  });
  it('קיצור מעבר לחיבור ההמשך מסיר אותו ומודיע', async () => {
    await open(beam({ splices: { B: [3000, 5000] }, loads: { 'B~1:b~B~2:a': { V: 5 }, 'B~2:b~B~3:a': { V: 6 } } }));
    A.moveEnd('B~3', 'b', v(4500, 0, 3000)); await idle(); expect(spans()).toEqual([[0, 3000], [3000, 4500]]); expect(forces()).toEqual({ 3000: 5 }); expect(get().ui.toast).toBeTruthy();
  });
});

describe('מזהי קטעים וצמתים', () => {
  it('קטעים לפי הסדר, בלי חיתוך צמוד לקצה', () => { expect(piecesOf('B', 6000, [4000, 50, 1000])).toEqual([{ id: 'B~1', s0: 0, s1: 1000 }, { id: 'B~2', s0: 1000, s1: 4000 }, { id: 'B~3', s0: 4000, s1: 6000 }]); expect(piecesOf('B', 6000, [])[0]!.id).toBe('B'); });
  it('כל צורות המזהה נקראות ונכתבות בלי שינוי', () => { for (const k of ['B:a', 'B~2:b', 'B~1:b~B~2:a', "S1/F1.R0':b~S1/F2.R0:a", 'P~2@S1/F1.R0', 'X1*X2~3', 'e-ab12.s2:a']) expect(renameKey(k, (r) => r)).toEqual({ key: k, flip: false }); });
});
