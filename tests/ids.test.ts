import { describe, expect, it } from 'vitest';
import { setParam, setStock, withParam } from '../src/app/actions';
import { derive } from '../src/connect/engine';
import type { Elem, StructObj } from '../src/model/types';
import { get, load } from '../src/app/store';
import { parseProject } from '../src/app/files';
import { reconcileLines, firstLines } from '../src/structures/axes';
import { buildStructure, GENERATORS } from '../src/structures';
import { Reader, type ParamDef } from '../src/structures/kit';
import { proj } from './results';

const at = (e: Elem) => [e.a, e.b].map((q) => [q.x, q.y, q.z].map((x) => Math.round(x)).join(',')).join(' ');
const elems = (o: StructObj) => new Map(buildStructure(o).elems.map((e) => [e.id, e]));
const shift = (a: Elem, b: Elem) => Math.max(...(['x', 'z'] as const).map((k) => Math.abs(a.a[k] - b.a[k])));
/** כל שינוי מידה שמשנה את מספר האלמנטים: מזהה שנשאר נמצא באותו מקום, ומה שנעלם אינו עובר לאחר */
describe('שינוי מרווח אינו מעביר הגדרה לאלמנט אחר', () => {
  const o = proj('shed').objects[0]!;
  it('פטת גג באמצע השיפוע, מ-1500 ל-1200', () => {
    const mid = 'S1/PL0.2.0', p = proj('shed'), was = elems(o).get(mid)!; p.overrides = { [mid]: { profile: 'Z250x80x20x2.5' } };
    const n = withParam(o, 'purlinStep', 1200), now = elems(n).get(mid), m = derive({ ...p, objects: [n] }), changed = m.elems.filter((e) => e.profile === 'Z250x80x20x2.5');
    expect(elems(n).size).toBeGreaterThan(elems(o).size); if (now) expect(shift(was, now)).toBeLessThan(300); else { expect(changed).toEqual([]); expect(m.issues.some((i) => i.code === 'ORPHAN')).toBe(true); }
  });
  it('פטת הרכס נשארת פטת הרכס', () => { const ids = [...elems(o).keys()].filter((x) => /PL0\.\d+\.0$/.test(x)), top = elems(o).get(ids[ids.length - 1]!)!, now = elems(withParam(o, 'purlinStep', 1000)).get(top.id); expect(now && at(now)).toBe(at(top)); });
});

describe('התאמת קווים', () => {
  const go = (a: number[], b: number[], k: Parameters<typeof reconcileLines>[2] = 'both') => reconcileLines(firstLines(a), b, k).ids.join(' ');
  it('קצוות, אותו מקום, וכל השאר חדש', () => {
    expect(go([0, 15, 30, 45, 60], [0, 12, 24, 36, 48, 60])).toBe('0 1 5 6 3 4'); expect(go([0, 10, 20], [0, 5, 10, 15, 20])).toBe('0 3 1 4 2'); expect(go([0, 5, 10, 15, 20], [0, 10, 20])).toBe('0 2 4'); expect(go([0, 10, 20], [0, 11, 22])).toBe('0 1 2');
    expect(go([12, 27, 42], [12, 27, 42, 57], 'start')).toBe('0 1 2 3'); expect(go([5], [2.5, 7.5], 'none')).toBe('1 2'); expect(go([10, 20, 30], [10, 20, 30, 40, 50])).toBe('0 1 3 4 2'); expect(go([0, 10, 20], [])).toBe('');
  });
  it('חזרה למרווח הקודם מחזירה את כל המזהים, ומספר שנמחק אינו עובר לקו אחר', () => { const a = [0, 15, 30, 45, 60], l = firstLines(a), b = reconcileLines(l, [0, 12, 24, 36, 48, 60], 'both'), c = reconcileLines(b, a, 'both'); expect(c.ids).toEqual(l.ids); const d = reconcileLines(b, [0, 20, 40, 60], 'both'); expect(d.ids).toEqual(['0', '7', '8', '4']); });
});

/** כל הפרמטרים שמשנים מידה, בכל המחוללים */
const cases = GENERATORS.flatMap((g) => { const o = proj(g.key).objects[0]!, rd = new Reader(o, g.params); return g.params.flatMap((d: ParamDef): [string, string, number | string | boolean | number[]][] => d.kind === 'spans' ? [[g.key, d.key, [...rd.spans(d.key), rd.spans(d.key)[0]!]], [g.key, d.key, rd.spans(d.key).map((x) => Math.round(x * 0.8))]] : d.kind === 'profile' ? [] : d.kind === 'bool' ? [[g.key, d.key, !rd.bool(d.key)]] : d.kind === 'select' ? d.options!.filter((x) => x.v !== d.def).map((x) => [g.key, d.key, x.v]) : [0.6, 0.8, 1.3, 1.8].map((k) => [g.key, d.key, Math.min(d.max ?? 1e9, Math.max(d.min ?? 0, d.kind === 'int' ? Math.round(rd.num(d.key) * k) : rd.num(d.key) * k))])); });
describe('כל המחוללים', () => {
  const val = (o: StructObj, k: string) => { const g = GENERATORS.find((x) => x.key === o.gen)!, d = g.params.find((x) => x.key === k)!; return (o.params[k] ?? d.def) as number; };
  it(`${cases.length} שינויים: אין מזהה כפול, והחזרת הערך הקודם מחזירה כל אלמנט למזהה שלו`, () => {
    let grew = 0, moved: string[] = [];
    for (const [gen, k, v] of cases) {
      const o = proj(gen).objects[0]!, was = elems(o), n = withParam(o, k, v), now = buildStructure(n).elems; expect(new Set(now.map((e) => e.id)).size, `${gen} ${k} ${v}`).toBe(now.length);
      const back = withParam(n, k, val(o, k)), B = elems(back), wrong = [...was].filter(([id, e]) => !B.has(id) || at(B.get(id)!) !== at(e)); if (wrong.length) moved.push(`${gen} ${k}=${v}: ${wrong.length} ${wrong[0]![0]}`); if (now.length !== was.size) grew++;
    }
    expect(moved).toEqual([]); expect(grew).toBeGreaterThan(40);
  });
  it('קו משני שמספרו השתנה ונשאר עם אותו מזהה נמצא בקרבת מקומו', () => {
    const bad: string[] = [];
    for (const [gen, k, w] of [['shed', 'purlinStep', 1500], ['shed', 'girtStep', 1500], ['canopy', 'purlinStep', 1200], ['building', 'joistStep', 2000], ['platform', 'joistStep', 1000]] as const) for (const f of [0.6, 0.7, 0.8, 0.9, 1.2, 1.4, 1.9]) {
      const o = proj(gen).objects[0]!, a = elems(o), n = elems(withParam(o, k, w * f)); if (n.size === a.size) continue;
      for (const [id, e] of a) { const q = n.get(id), d = q ? (k === 'girtStep' ? Math.abs(e.a.z - q.a.z) : shift(e, q)) : 0; if (q && d > (w * Math.min(1, f)) / 3) bad.push(`${gen} ${k} ${w * f} ${id} ${d.toFixed(0)}`); }
    }
    expect(bad).toEqual([]);
  });
});

describe('בתוך הפרויקט', () => {
  it('ביטול פטות קיר והחזרתן במרווח אחר אינו מעביר עריכה', () => { const o = proj('shed').objects[0]!, id = 'S1/W0.2.0', off = withParam(o, 'girts', false), on = withParam(withParam(off, 'girtStep', 1100), 'girts', true); expect(elems(o).has(id)).toBe(true); expect(elems(on).has(id)).toBe(false); expect(at(elems(withParam(off, 'girts', true)).get(id)!)).toBe(at(elems(o).get(id)!)); });
  it('הגדרה על פטה שנעלמה: הודעה מיידית, ביטול מחזיר, ובקובץ היא נשמרת ואינה עוברת', async () => {
    const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); }, p = proj('shed'), id = 'S1/PL0.2.0'; p.overrides = { [id]: { profile: 'Z250x80x20x2.5' } }; p.loads = { 'S1/PL0.2.0@S1/F1.RL0': { V: 3 } }; load(p);
    const big = () => get().m.elems.filter((e) => e.profile === 'Z250x80x20x2.5').map((e) => `${e.id} ${at(e)}`), was = big(); expect(was).toHaveLength(1);
    setParam('S1', 'purlinStep', 1200); expect(get().ui.toast?.text).toMatch(/2 הגדרות/); expect(get().ui.toast?.undo).toBe(true); await idle(); expect(big()).toEqual([]); expect(get().m.issues.find((i) => i.code === 'ORPHAN')?.message).toMatch(/^2 /); expect(get().p.overrides[id]).toBeTruthy();
    load(parseProject(JSON.stringify(get().p))); setParam('S1', 'purlinStep', 1500); await idle(); expect(big()).toEqual(was); expect(get().m.issues.some((i) => i.code === 'ORPHAN')).toBe(false);
    setParam('S1', 'girtStep', 1200); expect(get().ui.toast?.text ?? '').not.toMatch(/הגדרות היו/); await idle();
  });
  it('אורך מוט גלם קצר יותר ובחזרה', async () => {
    const p = proj('truss'); load(p); const was = elems(get().p.objects[0]!); setStock([6000]); const n = buildStructure(get().p.objects[0]!, 6000).elems; expect(n.length).toBeGreaterThan(was.size); expect(new Set(n.map((e) => e.id)).size).toBe(n.length);
    const q = parseProject(JSON.stringify(get().p)); expect(q.objects).toEqual(get().p.objects); setStock([6000, 12000]); expect([...elems(get().p.objects[0]!)].map(([id, e]) => [id, at(e)])).toEqual([...was].map(([id, e]) => [id, at(e)])); while (get().busy) await new Promise((r) => setTimeout(r, 5));
  });

});
