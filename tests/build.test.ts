import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { localFrame } from '../src/geometry/frame';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { withParam } from '../src/app/actions';
import { derive } from '../src/connect/engine';
import { buildEnvelope } from '../src/envelope';
import { newProject } from '../src/model/defaults';
import type { Project, StructObj } from '../src/model/types';
import { defaultBracing } from '../src/structures/bracing';
import { levelOf as heightOf, refit, rehold, setLevel } from '../src/structures/level';
import { emptyPlan } from '../src/structures/plan';
import { freeSet, mark, newBrush, planOf, putRows, setGap, setLoad, sidesOf, spots, spotsOf, type Brush, type Mark, type Spot } from '../src/structures/spots';

/* הקמה לפי שלבים: מבנה 5/6/5.5 בשני הכיוונים מרשת ריקה. כל שילוב נבדק עד המחברים והמודל החישובי */
const B = (d: Partial<Brush> = {}) => ({ ...freeSet(), brush: { ...newBrush(), ...d } });
const start = (d: StructObj['params'] = {}): Project => ({ ...newProject(), objects: [{ id: 'O', gen: 'building', name: 'מבנה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { bx: [5000, 6000, 5500], by: [5000, 6000, 5500], levels: [4200, 4000], column: 'HEB200', beamX: 'IPE300', beamY: 'IPE300', joist: 'IPE180', joistStep: 2000, joistDrop: 0, braced: false, bracing: JSON.stringify({ ...defaultBracing(), plan: emptyPlan() }), ...d } }] });
const put = (p: Project, t: Mark, f: (s: Spot) => boolean = () => true, c = B(), on = true) => { const r = mark(p, t, spots(p, t, c).filter((s) => s.on !== on && (!on || !s.why) && f(s)), on, c); expect(r.why, t).toBeUndefined(); return r.p; };
const node = (...n: string[]) => (s: Spot) => n.some((x) => s.name.startsWith(`עמוד ${x}`)), out = (s: Spot) => !s.inner;
const frame = (p: Project, no: string[] = [], c = B()) => put(put(put(put(p, 'col', (s) => !node(...no)(s), c), 'main', undefined, c), 'infill', undefined, c), 'deck');
const calm = (p: Project): Project => ({ ...p, basis: { ...p.basis, set: { wind: { value: false, source: '' }, snowOn: { value: 'no', source: '' } } } });
function clean(p: Project) {
  const D = derive(p), E = buildEnvelope(p, D.surfaces), M = buildAnalysisModel(calm(p), D), bad = [...D.joints.values()].filter((j) => j.error || j.problems.length || !j.type).map((j) => `${j.id}: ${j.error ?? j.problems}`);
  expect(bad.slice(0, 3)).toEqual([]); expect([...D.issues, ...E.issues].filter((i) => i.severity === 'error').map((i) => i.message).slice(0, 3)).toEqual([]); expect(M.problems).toEqual([]);
  const area = M.model.areas.reduce((a, x) => a + (x.kind === 'floor' ? x.width * Math.hypot(x.to[0] - x.from[0], x.to[1] - x.from[1]) : 0), 0) / 1e6; return { D, M, area };
}
const full = 2 * 16.5 * 16.5;

describe('הקמה לפי שלבים', () => {
  it('רשת ריקה היא בלי אלמנטים, וקורה בלי תמיכה אינה אפשרית', () => { const p = start(); expect(derive(p).elems).toHaveLength(0); expect(spots(p, 'main', B()).every((s) => s.why)).toBe(true); expect(spots(p, 'col', B())).toHaveLength(16); });
  it('מבנה מלא זהה למבנה הפרמטרי הרגיל', () => { const a = clean(frame(start())), b = derive(start({ bracing: '' })), ids = (d: typeof b) => d.elems.map((e) => `${e.id} ${e.profile}`).sort(); expect(ids(a.D)).toEqual(ids(b)); expect(a.area).toBeCloseTo(full, 3); });
  it('עמוד פנימי חסר: קורה אחת רציפה, והשנייה נשענת עליה', () => { const { D, area } = clean(frame(start(), ['B2'])); expect(area).toBeCloseTo(full, 3); expect(D.elems.filter((e) => e.role === 'column')).toHaveLength(15); });
  it('עמוד פינה חסר: השדה שלו בלי רצפה', () => { expect(clean(frame(start(), ['D4'])).area).toBeCloseTo(full - 2 * 5.5 * 5.5, 3); });
  it('קורות משנה לרוחב, נמוכות ב-80 מ"מ', () => { const { D } = clean(frame(start({ joistDrop: 80 }), [], B({ infill: { dir: 'X', step: 1500 } }))), j = D.elems.filter((e) => e.id.includes('K') || e.id.includes('/J')); expect(j.length).toBeGreaterThan(30); });
  it('עמוד שנגמר במפלס הראשון ועמוד שעומד על קורה', () => { const c = put(frame(start()), 'col', node('B2'), B({ col: { top: levelOf(0) } })); clean(c); });
  it('הסרת עמוד מסירה את מה שנשען עליו', () => { const p = put(frame(start()), 'col', node('A1'), B(), false), a = planOf(p.objects[0]!)!; expect(Object.keys(a.deck).length).toBeLessThan(18); clean(p); });
  it('קורה שממשיכה מעל עמוד', () => { const p = put(frame(start()), 'over', (s) => s.name.includes('B2') && s.key.endsWith('X')); expect([...clean(p).D.joints.values()].some((j) => j.family === 'cap')).toBe(true); });
  it.each([['door', 0], ['door', 1], ['window', 0], ['window', 1]] as const)('%s בקומה %i', (k, lev) => { const p = put(put(frame(start(), ['D4']), 'clad', out), k, (s) => out(s) && s.name.includes(`קומה ${lev + 1}`) && s.name.includes('B–C')), { D } = clean(p); expect(D.elems.filter((e) => e.id.includes('/JB'))).toHaveLength(4); });
  it('חיזוקי קיר, קשירת גג ואלכסוני פינה יחד', () => { clean(put(put(put(frame(start({ beamX: 'IPE400', beamY: 'IPE400' })), 'X', (s) => out(s) && /A–B|1–2/.test(s.name)), 'roof', (s) => s.name.includes('A–B')), 'knee', (s) => out(s) && s.name.includes('C–D'))); });
  it('מפתח ומפלס חדשים מקבלים את מה שלידם', () => { let p = frame(start()), o = p.objects[0]!; o = withParam(o, 'bx', [5000, 6000, 5500, 7000], 12000); o = withParam(o, 'levels', [4200, 4000, 3500], 12000); p = { ...p, objects: [o] }; expect(clean(p).area).toBeCloseTo(3 * 23.5 * 16.5, 3); });
  it('פתח: מידה חדשה נשמרת, ומידה שאין לה מקום מסומנת', () => { const p = put(put(frame(start()), 'clad', out), 'window', (s) => s.name.startsWith('ציר 1, B–C, קומה 1')), o = p.objects[0]!, room = (x: StructObj) => spotsOf(x, 'window').find((s) => s.on)!; expect(room(setGap(o, 'g1', { w: 2400 })).why).toBeUndefined(); expect(room(setGap(o, 'g1', { w: 9000 })).why).toMatch(/רחב/); expect(room(setGap(o, 'g1', { h: 4000 })).why).toMatch(/גבוה/); });
  it('פטה אחת שזזה, וחזרה לחלוקה האוטומטית', () => { const p = put(frame(start()), 'clad', out), o = p.objects[0]!, s = sidesOf(o)[0]!, rows = s.rows.map((z, i) => (i === 1 ? z + 200 : z)), n = putRows(o, s.key, rows); expect(sidesOf(n)[0]!.rows).toEqual(rows); expect(sidesOf(putRows(n, s.key, null))[0]!.rows).toEqual(s.rows); clean({ ...p, objects: [n] }); });
  it('עומס רצפה לכל מפלס, והצירופים שלו', () => { const p = frame(start()), o = setLoad(p.objects[0]!, levelOf(1), { g: 1, q: 5 }), { M } = clean({ ...p, objects: [o] }), f = M.model.areas.filter((a) => a.kind === 'floor') as { g: number; q: number }[]; expect(new Set(f.map((a) => `${a.g}/${a.q}`))).toEqual(new Set(['2.5/3', '1/5'])); const c = M.model.combos!.map((x) => x.factors as Record<string, number>); expect(c.some((x) => x.P === 1.5)).toBe(true); expect(c.some((x) => x.Q === 1.5 && Math.abs(x.P! - 1.05) < 1e-9)).toBe(true); });
  it('ראשית 200 ומשנה 100 באותו מפלס: הציר של המשנה גבוה ב-50 מ"מ, גם אחרי החלפת פרופיל', () => {
    const p = frame(start({ levels: [4000], beamX: 'SHS200x6', beamY: 'SHS200x6', joist: 'SHS100x5' })), z = (q: Project, r: RegExp) => [...new Set(derive(q).elems.filter((e) => r.test(e.id)).map((e) => e.a.z))], main = /\/[XY]\w*\./, inf = /\/J/;
    expect(z(p, main)).toEqual([3900]); expect(z(p, inf)).toEqual([3950]); expect([...derive(p).joints.values()].filter((j) => j.error || j.problems.length)).toEqual([]);
    const o = p.objects[0]!; expect(z({ ...p, objects: [{ ...o, params: { ...o.params, joist: 'IPE180' } }] }, inf)).toEqual([3910]);
    const id = derive(p).elems.find((e) => inf.test(e.id))!.id, D = derive({ ...p, overrides: { [id]: { profile: 'SHS120x6' } } }); expect(D.elems.find((e) => e.id === id)!.a.z).toBe(3940);
  });
  it('קורה חופשית: הפנים נשארים במפלס, והחלפת הייחוס שומרת על המספר', () => {
    const e = { id: 'e', role: 'beam' as const, profile: 'SHS200x6', a: { x: 0, y: 0, z: 4000 }, b: { x: 5000, y: 0, z: 4000 } }, t = rehold(e, 'top'); expect(t.a.z).toBe(3900); expect(heightOf(t, 'top')).toBe(4000);
    expect({ ...t, ...refit(t, 'SHS100x5') }.a.z).toBe(3950); expect(refit(e, 'SHS100x5')).toEqual({}); expect(rehold(t, undefined)).toEqual(e); expect(rehold(t, 'bottom').a.z).toBe(4100); expect(heightOf(setLevel(t, 4500), 'top')).toBe(4500);
  });
  it('פטות בין העמודים: כל קטע נחתך בין הדפנות, ופניו במישור פני העמוד', () => {
    const c = { ...defaultBracing(), plan: emptyPlan(), girtIn: true, girt: 'UPN120' }, p = put(put(frame(start({ bracing: JSON.stringify(c) })), 'clad', out), 'window', (s) => out(s) && s.name.includes('B–C')), { D, M } = clean(p), l = D.elems.filter((e) => e.id.includes('/IG'));
    expect(l.length).toBeGreaterThan(90); const face = l.map((e) => localFrame(D.byId.get(e.id)!).u.z); expect(Math.max(...face)).toBeLessThan(-0.99); expect(D.elems.some((e) => e.role === 'girt')).toBe(false); expect(Math.min(...l.map((e) => e.a.y))).toBeCloseTo(-100 + 60, 6); expect([...D.joints.values()].filter((j) => j.site.sec.id.includes('/IG')).every((j) => j.type?.key === 'fin')).toBe(true); expect(M.model.areas.some((a) => a.kind === 'wall')).toBe(true);
  });
  it('פטות בין העמודים ואלכסון X באותו קיר נדחים עם הסיבה', () => { const c = { ...defaultBracing(), plan: emptyPlan(), girtIn: true, girt: 'UPN120' }, p = put(frame(start({ bracing: JSON.stringify(c) })), 'X', (s) => out(s) && s.name.includes('A–B')), r = mark(p, 'clad', spots(p, 'clad', B()).filter((s) => out(s) && !s.why), true, B()); expect(r.why).toMatch(/אלכסון X/); });
  it('מבנה קטן עם רצפה הולך למנוע כמו שהוא (engine/tests/floor.json)', () => {
    let p = frame(start({ bx: [5000, 6000], by: [5500], levels: [4000], column: 'HEB260', beamX: 'IPE400', beamY: 'IPE400', joist: 'IPE200' })); p = put(put(p, 'X', (s) => out(s) && /A–B|1–2/.test(s.name)), 'roof');
    const M = { ...clean(p).M.model, modelKey: 'floor', loadsKey: 'floor', inputKey: 'floor' }, f = 'engine/tests/floor.json', s = JSON.stringify(M); if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, s); expect(JSON.parse(s)).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
});
/** מפלסים במבנה בלי מזהים שמורים: לפי הסדר */
function levelOf(i: number) { return Object.keys(planOf(frame(start()).objects[0]!)!.deck).map((k) => k.split(':')[0]!).filter((x, n, a) => a.indexOf(x) === n)[i]!; }
