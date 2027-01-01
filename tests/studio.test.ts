import { resolve } from '../src/basis';
import { describe, expect, it } from 'vitest';
import { parseLibrary } from '../src/app/library';
import { placedCheck } from '../src/checks/placed';
import { runCheck, P } from '../src/connect/conntype';
import { aroundJoint, candidatesFor, evaluate, strengthen } from '../src/connect/design';
import { derive } from '../src/connect/engine';
import { TEMPLATES } from '../src/connect/templates';
import { evalExpr } from '../src/core/expr';
import { newProject } from '../src/model/defaults';
import type { ConnChoice, Elem, JointLoads, Project } from '../src/model/types';
import { defaultParams, GENERATORS } from '../src/structures';
import { paramsOf } from './results';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const free = (...e: Omit<Elem, 'id'>[]): Project => { const p = newProject(); p.elements = e.map((x, i) => ({ ...x, id: `E${i}` })); return p; };
const col = (p: string): Omit<Elem, 'id'> => ({ role: 'column', profile: p, a: v(0, 0, 0), b: v(0, 0, 4000) }), beam = (p: string): Omit<Elem, 'id'> => ({ role: 'beam', profile: p, a: v(0, 0, 3000), b: v(5000, 0, 3000) });
const ID = 'E1:a', bc = (c = 'HEB300', b = 'IPE330') => free(col(c), beam(b));
const joint = (p: Project, c: ConnChoice, loads?: JointLoads, id = ID) => derive({ ...p, joints: { [id]: c }, ...(loads ? { loads: { [id]: loads } } : {}) }).joints.get(id)!;
const row = (r: { rows: { name: string; util: number; Ed: number; Rd: number }[] }, k: string) => r.rows.find((x) => x.name.includes(k))!;

describe('נוסחאות', () => {
  it('חישוב, משתנים ופונקציות', () => { expect(evalExpr('max(2, r5(h/3)) + if(d>16, 1, 0)', { h: 100, d: 20 })).toBe(36); });
  it('נוסחה שגויה נדחית', () => { expect(() => evalExpr('h*', { h: 1 })).toThrow(); expect(() => evalExpr('zzz+1', {})).toThrow(); expect(() => evalExpr('constructor', {})).toThrow(); });
});

describe('תבניות', () => {
  const list: [string, Project][] = ['HEB200', 'HEB300', 'IPE400', 'SHS200x8', 'HEA160'].flatMap((c) => ['IPE160', 'IPE240', 'IPE330', 'HEA200', 'IPE500'].map((b): [string, Project] => [`${b} אל ${c}`, bc(c, b)]));
  list.push(['IPE240 אל קורה IPE400', free({ role: 'beam', profile: 'IPE400', a: v(0, -3000, 3000), b: v(0, 3000, 3000) }, beam('IPE240'))]);
  for (const t of TEMPLATES) it(`${t.name}: נקי בכל צומת שהוא מתאים לו`, () => {
    let n = 0;
    for (const [name, p] of list) { const j = [...derive(p).joints.values()].find((x) => x.site.sec.id === 'E1' && t.families.includes(x.family)); if (!j || t.fits(j.site)) continue; n++; const x = joint(p, t.make(j.site), { V: 10 }, j.id); expect([name, ...x.problems]).toEqual([name]); expect([name, x.report?.status, ...(x.report?.missing ?? [])]).toEqual([name, 'partial']); }
    expect(n).toBeGreaterThan(5);
  });
});

describe('רכיבים ועריכה ידנית', () => {
  const fin: ConnChoice = { type: 'fin' };
  it('רכיב שגוי מדווח ואינו מפיל את השאר', () => {
    const c = TEMPLATES[0]!.make(derive(bc()).joints.get(ID)!.site), j = joint(bc(), { ...c, comps: [...c.comps!, { id: 'X', name: 'פלטה', k: 'plate', on: 'main.near', mode: 'flat', shape: 'rect', x: 0, y: 0, w: 'foo', h: 100, t: 10, rot: 0, a: 4 }] });
    expect(j.problems.join()).toContain('foo'); expect(j.b!.bolts.length).toBeGreaterThan(1);
  });
  it('פלטה בלי מגע מדווחת', () => { const j = joint(bc(), { type: 'custom', comps: [{ id: 'P1', name: 'פלטה', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 0, y: 600, w: 100, h: 100, t: 10, rot: 0, a: 4 }] }); expect(j.problems.join()).toContain('לא נוגעת'); });
  it('מחיקת בורג משנה את מסקנת החוזק', () => {
    const a = joint(bc(), fin, { V: 100 }), b = joint(bc(), { ...fin, bolts: { B1: { off: true } } }, { V: 100 });
    expect(b.b!.bolts.length).toBe(a.b!.bolts.length - 1); expect(row(b.report!, 'גזירת ברגים').util).toBeGreaterThan(1.3 * row(a.report!, 'גזירת ברגים').util);
  });
  it('הזזת בורג זזה בכל השכבות ונבדקת מול השפה', () => { const j = joint(bc(), { ...fin, bolts: { B1: { dx: 25 } } }); expect(j.problems.join()).toContain('מהשפה'); });
  it('הזזת פינה נשמרת ונבדקת', () => { const a = joint(bc(), fin).plates[0]!, b = joint(bc(), { ...fin, edits: { fin: { corners: { 2: [30, 0] } } } }).plates[0]!; expect(b.contour[2]![0] - a.contour[2]![0]).toBe(30); });
  it('בורג יחיד עם מומנט: אין מסקנה', () => { const j = joint(bc(), { ...fin, bolts: { B1: { off: true }, B2: { off: true } } }, { V: 20, M: 5 }); expect(j.report!.status).not.toBe('partial'); });
  it('פרט בסיס שנערך: אין מסקנה', () => { const j = joint(free(col('HEA240')), { type: 'base4', edits: { bp: { holes: [{ x: 0, y: 0, d: 30 }] } } }, { C: 100 }, 'E0:a'); if (j.choice) expect(j.report!.uncovered).toContain('השינוי הידני בפרט'); });
  it('כלל משפחה שומר על הרכיבים', () => { const s = derive(bc()).joints.get(ID)!.site, c = TEMPLATES[0]!.make(s), j = derive({ ...bc(), rules: { beamColumn: c } }).joints.get(ID)!; expect(j.from).toBe('rule'); expect(j.b!.plates.length).toBe(2); });
});

describe('חישוב כללי מול חישוב לפי סוג', () => {
  const both = (p: Project, type: string, loads: JointLoads, id = ID) => { const j = joint(p, { type }, loads, id), c = { site: j.site, p: new P(j.params), loads, steel: p.settings.steel, grade: p.settings.boltGrade, fck: resolve(p.basis).fck, b: j.b! }; return [runCheck(j.type!, c), placedCheck(c)] as const; };
  const same = (a: number, b: number, tol = 0.03) => expect(Math.abs(a / b - 1)).toBeLessThan(tol);
  it('פלטת גוף: ברגים, לחץ דופן, קריעת גוש וריתוך', () => {
    const [a, b] = both(bc(), 'fin', { V: 100, T: 60 });
    same(row(a, 'גזירת ברגים').util, row(b, 'גזירת ברגים').util); same(row(a, 'לחץ דופן בפלטה').util, row(b, 'לחץ דופן בפלטת גוף').util); same(row(a, 'קריעת גוש').util, both(bc(), 'fin', { V: 100 })[1].rows.find((x) => x.name.startsWith('קריעת גוש בפלטת'))!.util); same(row(a, 'ריתוך').util, row(b, 'ריתוך').util, 0.05);
  });
  it('פלטת קשר: ברגים, גוש ונטו', () => {
    const p = free(col('HEB200'), { role: 'brace', profile: 'L80x8', a: v(0, 45, 600), b: v(3000, 45, 3000), up: v(-0.62, 0, 0.78) }), [a, b] = both(p, 'gussetBolt', { T: 80 });
    // במדויק גזירה ולחץ דופן הם שורה אחת, ובכללי שתיים
    same(row(a, 'ברגים').util, Math.max(row(b, 'גזירת ברגים').util, row(b, 'לחץ דופן באלמנט המחובר').util)); same(row(a, 'קריעת גוש בזוויתן').util, row(b, 'קריעת גוש באלמנט').util); same(row(a, 'חתך נטו').util, row(b, 'חתך נטו').util);
  });
  it('פלטת קצה במומנט: הכללי אינו מקל יותר מהמדויק', () => { const [a, b] = both(bc(), 'endplate', { V: 60, M: 60 }); expect(b.maxUtil).toBeGreaterThanOrEqual(a.maxUtil * 0.97); expect(b.maxUtil).toBeLessThan(a.maxUtil * 1.6); });
  it('כיוון הכוח: שיווי משקל בגזירה פשוטה', () => { const [, b] = both(bc(), 'shearPlate', { V: 60 }); same(row(b, 'גזירת ברגים').Ed, 10, 0.05); });
});

describe('תכן והשוואת חלופות', () => {
  it('סביבת הצומת נותנת אותו פרט כמו המודל המלא', () => {
    const g = GENERATORS.find((x) => x.key === 'building')!, p = newProject(); p.objects.push({ id: 'o', gen: g.key, name: g.name, origin: v(0, 0, 0), rot: 0, params: defaultParams(g) });
    const m = derive(p); let n = 0;
    for (const j of [...m.joints.values()].filter((_, i) => i % 9 === 0)) { const q = aroundJoint(p, j), k = derive(q).joints.get(j.id)!; expect(k.type?.key).toBe(j.type?.key); expect(k.b!.parts.length).toBe(j.b!.parts.length); if (q !== p) n++; }
    expect(n).toBeGreaterThan(3);
  });
  it('כל חלופה עומדת בכוחות או מסבירה למה לא', () => {
    const p: Project = { ...bc(), loads: { [ID]: { V: 120 } } }, j = derive(p).joints.get(ID)!, q = aroundJoint(p, j), out = candidatesFor(p, j, []).map((c) => evaluate(q, j, c));
    expect(out.filter((x) => x.state === 'ok').length).toBeGreaterThan(5); expect(out.filter((x) => x.current)).toHaveLength(1);
    for (const x of out) if (x.state === 'ok') { expect(x.util).toBeLessThanOrEqual(1); const y = joint(p, x.choice, { V: 120 }); expect([x.name, ...y.problems]).toEqual([x.name]); expect(y.report!.maxUtil).toBeCloseTo(x.util!, 6); } else expect(x.note).not.toBe('');
  });
  it('חיזוק של פרט חופשי שומר על הרכיבים', () => {
    const p = bc('HEB300', 'HEA200'), c = TEMPLATES.find((t) => t.key === 'flangePlates')!.make(derive(p).joints.get(ID)!.site), q: Project = { ...p, joints: { [ID]: c }, loads: { [ID]: { V: 40, M: 30 } } }, r = strengthen(q, ID);
    expect(derive(q).joints.get(ID)!.report!.status).toBe('fail');
    expect(r?.choice.type).toBe('custom'); expect(r!.report.maxUtil).toBeLessThanOrEqual(1);
  });
});

describe('תבניות בקורה משופעת', () => {
  const at = (a: number, side: number, c: string, b: string) => { const r = (a * Math.PI) / 180; return free(col(c), { role: 'beam', profile: b, a: v(0, 0, 3000), b: v(side * 5000 * Math.cos(r), 0, 3000 + 5000 * Math.sin(r)) }); };
  for (const key of ['doubleFin', 'ribEndplate']) it(`${key}: נקי ובעל מסלול כוח בשיפועים של 25- עד 25`, () => {
    const t = TEMPLATES.find((x) => x.key === key)!; let n = 0;
    for (const a of [-25, -10, -2, 6, 15, 25]) for (const [c, b] of [['HEB300', 'IPE330'], ['HEB200', 'IPE240'], ['SHS200x8', 'IPE160']] as const) for (const side of [1, -1]) {
      const p = at(a, side, c, b), site = derive(p).joints.get(ID)!.site; if (t.fits(site)) continue; n++;
      const c0 = t.make(site), full = { ...c0, vars: c0.vars!.map((x) => (x.name === 'kt' ? { ...x, expr: 1 } : x)) };
      for (const q of [c0, full]) { const x = joint(p, q, { V: 20, ...(key === 'ribEndplate' ? { M: 10 } : {}) }), nm = `${a} ${side} ${c} ${b}`; expect([nm, ...x.problems]).toEqual([nm]); expect([nm, x.report?.status]).toEqual([nm, 'partial']); }
    }
    expect(n).toBeGreaterThan(20);
  });
  it('ברגי הפלטות הכפולות יושבים לאורך ציר הקורה', () => { const t = TEMPLATES[0]!, p = at(10, 1, 'HEB300', 'IPE330'), x = joint(p, t.make(derive(p).joints.get(ID)!.site)), b = x.b!.bolts, d = x.site.dir, u = b.map((q) => (q.p.x - b[0]!.p.x) * d.x + (q.p.z - b[0]!.p.z) * d.z); expect(b.length).toBeGreaterThan(1); for (const k of u) expect(Math.abs(k)).toBeLessThan(0.01); });
  it('עמוד שנגמר בגובה הצומת מתארך עד ראש הקורה, והריתוך לא ארוך מהמגע', () => {
    const p = free({ ...col('HEB300'), b: v(0, 0, 3000) }, beam('IPE330'));
    for (const c of [{ type: 'fin' }, TEMPLATES[0]!.make(derive(p).joints.get(ID)!.site)] as ConnChoice[]) { const m = derive({ ...p, joints: { [ID]: c } }), top = m.members.find((x) => x.id === 'E0')!; expect(Math.max(top.start.z, top.end.z, top.endCut?.point.z ?? 0)).toBeGreaterThanOrEqual(3164); expect(m.joints.get(ID)!.problems).toEqual([]); }
    const q: ConnChoice = { type: 'custom', comps: [{ id: 'P1', name: 'x', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 'h/2', y: 0, w: 200, h: 100, t: 10, rot: 0, a: 5 }] };
    const w = joint(p, q).b!.welds; expect(Math.max(...w.map((x) => x.length))).toBeLessThan(230);
  });
  it('צומת השוליים בסככה: העמוד מתארך עד מעל הברגים', () => {
    const g = GENERATORS.find((x) => x.key === 'shed')!, p = newProject(); p.objects.push({ id: 'o', gen: g.key, name: g.name, origin: v(0, 0, 0), rot: 0, params: paramsOf('shed') });
    const j = [...derive(p).joints.values()].find((x) => x.family === 'beamColumn' && x.site.sec.profile === 'IPE330')!, t = TEMPLATES.find((x) => x.key === 'ribEndplate')!; expect(t.fits(j.site)).toBeNull();
    const x = joint(p, t.make(j.site), { V: 40, M: 40 }, j.id); expect(x.problems).toEqual([]); expect(x.report?.status).toBe('partial'); expect(Math.max(...x.b!.reaches.map((r) => r.point.z))).toBeGreaterThan(Math.max(...x.b!.bolts.map((q) => q.p.z)) + 20);
  });
});

describe('ספריית מחברים', () => {
  const file = (items: unknown[]) => JSON.stringify({ app: 'construction-2027', kind: 'library', version: 1, items });
  it('פריט תקין נטען, פריט פגום נדחה', () => { const j = joint(bc(), { type: 'fin' }), t = TEMPLATES[0]!.make(j.site), r = parseLibrary(file([{ ...t, id: 'a', name: 'x', family: 'beamColumn' }, { id: 'b', name: 'y', type: 'nope', family: 'beamColumn' }, null])); expect([r.ok.map((x) => x.id), r.bad]).toEqual([['a'], 2]); });
  it('קובץ זר נדחה', () => { expect(() => parseLibrary('{"a":1}')).toThrow(); expect(() => parseLibrary('x')).toThrow(); });
});
