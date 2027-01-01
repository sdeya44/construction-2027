import { describe, expect, it } from 'vitest';
import { wasConverted, parseProject } from '../src/app/files';
import { shiftFirst, withParam } from '../src/app/actions';
import { newBasis, problems } from '../src/basis';
import { withValues , WEAK } from './results';
import { gamma, withBasis } from '../src/checks/code';
import * as C from '../src/checks/ec3';
import { derive } from '../src/connect/engine';
import { strengthen } from '../src/connect/design';
import { parseForces } from '../src/connect/forces';
import { newProject } from '../src/model/defaults';
import type { EndForces, JointLoads, Project, StructObj } from '../src/model/types';
import { designProps } from '../src/profiles/design';
import { buildStructure, defaultParams, generatorOf, GENERATORS } from '../src/structures';
import { firstAxes, reconcile } from '../src/structures/axes';
import ref from './fixtures/sections-ref.json';
import v1 from './fixtures/v1-ids.json';

const obj = (gen: string, params = {}): StructObj => ({ id: 'S1', gen, name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf(gen)), ...params } });
const r = Math.round, place = (e: { a: { x: number; y: number; z: number }; b: { x: number; y: number; z: number } }) => [e.a, e.b].flatMap((q) => [r(q.x), r(q.y), r(q.z)]).map((x) => x + 0).join(',');
const el = (id: string, role: 'column' | 'beam' | 'rafter', profile: string, a: number[], b: number[]) => ({ id, role, profile, a: { x: a[0]!, y: a[1]!, z: a[2]! }, b: { x: b[0]!, y: b[1]!, z: b[2]! } });
/** עמוד וקורה. top: גובה הקורה; העמוד 6 מ' */
const knee = (loads: JointLoads | null, type: string, params = {}, top = 4000) => {
  const p = newProject(); p.elements = [{ ...el('c', 'column', 'HEB260', [0, 0, 0], [0, 0, 6000]), up: { x: 1, y: 0, z: 0 } }, el('b', 'rafter', 'IPE330', [0, 0, top], [6000, 0, top])];
  const id = [...derive(p).joints.values()].find((j) => j.family === 'beamColumn')!.id; if (loads) p.loads[id] = loads; p.joints[id] = { type, params }; return { p, id };
};
const rep = (k: { p: Project; id: string }) => derive(k.p).joints.get(k.id)!.report!;
const row = (x: ReturnType<typeof rep>, n: string) => x.rows.find((q) => q.name === n)!;

describe('נתוני תקן', () => {
  it('המקדם נלקח מהפרויקט, ומתאפס גם אחרי חריגה', () => {
    const a = C.Fv(20, '8.8'), code = withValues(newBasis(), { M2: 1.35 });
    expect(withBasis(code, () => C.Fv(20, '8.8'))).toBeCloseTo((a * 1.25) / 1.35, 6);
    expect(() => withBasis(code, () => { throw new Error('x'); })).toThrow(); expect(gamma().M2).toBe(1.25); expect(C.Fv(20, '8.8')).toBe(a);
  });
  it('שני פרויקטים עם מקדמים שונים אינם מתערבבים', () => {
    const a = knee({ V: 50, M: 60, Mr: 0 }, 'haunch', { aF: 8 }), b = knee({ V: 50, M: 60, Mr: 0 }, 'haunch', { aF: 8 }); b.p.basis = withValues(newBasis(), { M2: 1.5 });
    const u = rep(a).maxUtil, w = row(rep(b), 'ריתוך אגף הקורה').util / row(rep(a), 'ריתוך אגף הקורה').util; expect(w).toBeCloseTo(1.5 / 1.25, 6); expect(rep(a).maxUtil).toBe(u);
  });
  it('שינוי מקדם בלי מקור חוסם, ומקדם קטן מ-1 נדחה', () => {
    const c = newBasis(); expect(problems(c)).toEqual([]); expect(problems(withValues(c, { M2: 1.1 }, ''))[0]).toMatch(/בלי לציין מקור/); expect(() => withValues(c, { M0: 0.9 })).toThrow(/γM0/); expect(problems({ ...c, set: { M0: { value: 0.9, source: 'א' } } })[0]).toMatch(/γM0/);
    const k = knee(null, 'haunch'); k.p.basis = withValues(c, { M2: 1.1 }, ''); expect(derive(k.p).issues.find((i) => i.code === 'BASIS')?.severity).toBe('error');
  });
});

describe('מאפייני חתך', () => {
  it('מול טבלה חיצונית של 90 פרופילי I', () => {
    for (const [n, Wy, Wz, It, Iw] of ref as [string, number, number, number, number][]) {
      const d = designProps(n), off = (a: number, b: number) => Math.abs(a / b - 1);
      expect(off(d.Wply / 1e3, Wy), `${n} Wply`).toBeLessThan(0.002); expect(off(d.Wplz / 1e3, Wz), `${n} Wplz`).toBeLessThan(0.003);
      // הטבלה מחושבת נומרית; הקטלוג והנוסחה המקובלת לדופן דקה שונים ממנה בכמה אחוזים
      expect(off(d.It! / 1e4, It), `${n} It`).toBeLessThan(0.045); expect(off(d.Iw! / 1e6, Iw), `${n} Iw`).toBeLessThan(0.06);
      expect(d.Iyz).toBe(0);
    }
  });
  it('ל-Z יש מכפלת אינרציה, וערך שאין לו שיטה הוא null', () => {
    const z = designProps('Z200x80x20x2'), h = 198, b = 79, t = 2, c = 19;
    // חישוב יד בקו מרכז: 2·[b·t·(b/2)·(h/2) + c·t·b·(h/2 − c/2)]
    expect(z.Iyz / (2 * (b * t * (b / 2) * (h / 2) + c * t * b * (h / 2 - c / 2)))).toBeCloseTo(1, 1); expect(z.Iw).toBeNull(); expect(z.source.Iw).toBeNull(); expect(designProps('UPN200').Iw).toBeNull();
  });
});

describe('מומנט מתהפך', () => {
  const sym = { extT: true, extB: true, stiff: true };
  it('פלטה סימטרית נותנת אותה תוצאה לשני הכיוונים', () => { const a = rep(knee({ V: 0, M: 80, Mr: 80 }, 'endplate', sym)); expect(row(a, 'מומנט: קבוצות שורות ברגים, מומנט הפוך').util).toBeCloseTo(row(a, 'מומנט: קבוצות שורות ברגים').util, 6); });
  it('ברך עם שורות מתחת לקורה בלבד חלשה יותר, והבדיקה תופסת זאת', () => {
    const t = { extT: true, extB: false }, n = rep(knee({ V: 40, M: 110, Mr: 0 }, 'haunch', t)), v = rep(knee({ V: 40, M: 0, Mr: 110 }, 'haunch', t));
    expect(row(v, 'מומנט: קבוצות שורות ברגים, מומנט הפוך').Rd).toBeLessThan(row(n, 'מומנט: קבוצות שורות ברגים').Rd);
  });
  it('כיוון שלא הוזן מוצהר כלא נבדק; 0 סוגר אותו', () => { const has = (l: JointLoads) => rep(knee(l, 'haunch')).open.some((x) => x.startsWith('מומנט הפוך (עילוי')); expect(has({ V: 40, M: 80 })).toBe(true); expect(has({ V: 40, M: 80, Mr: 0 })).toBe(false); });
  it('מחבר פרקי נכשל גם ממומנט הפוך, ומחבר בלי חישוב מומנט נשאר בלי מסקנה', () => { expect(rep(knee({ V: 20, Mr: 30 }, 'fin')).status).toBe('fail'); expect(rep(knee({ V: 20, Mr: 30 }, 'weld')).uncovered).toEqual(['מומנט הפוך']); });
  it('ליד ראש העמוד פיזור הלחיצה קטן יותר', () => {
    const c = C.iSec({ h: 260, b: 260, tw: 10, tf: 17.5, r: 24 }); expect(C.colWebCompression(c, 11.5, 6, 20, 275, 6)).toBeLessThan(C.colWebCompression(c, 11.5, 6, 20, 275)); expect(C.colWebCompression(c, 11.5, 6, 20, 275, 1e4)).toBe(C.colWebCompression(c, 11.5, 6, 20, 275));
  });
  it('התאמה אוטומטית עומדת בשני הכיוונים', () => { const k = knee({ V: 60, M: 180, Mr: 150 }, 'haunch'), s = strengthen(k.p, k.id)!; expect(s.report.status).toBe('partial'); expect(row(s.report, 'מומנט: קבוצות שורות ברגים, מומנט הפוך').util).toBeLessThanOrEqual(1); });
});

const F = (combo: string, x: Partial<EndForces>, member = 'b'): EndForces => ({ member, combo, N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0, ...x });
const load = (k: { p: Project; id: string }, l: EndForces[]) => { k.p.forces = { engine: 'בדיקה', version: '1', at: '', modelKey: derive(k.p).analysisKey, joints: { [k.id]: l } }; return k; };
describe('כוחות מאנליזה', () => {
  it('כל צירוף נבדק לבדו, ולא המעטפת', () => {
    const a = rep(load(knee(null, 'fin'), [F('A', { Vz: 60 }), F('B', { Vz: 5, N: 60 })])), env = rep(knee({ V: 60, T: 60 }, 'fin')), nm = 'גזירת ברגים עם אקסצנטריות';
    expect(a.status).not.toBe('none'); expect(row(a, nm).util).toBeLessThan(row(env, nm).util); expect(row(a, nm).combo).toBe('A'); expect(row(a, 'מתיחה בפלטה, חתך נטו').combo).toBe('B');
  });
  it('סימן המומנט קובע את הכיוון', () => { const a = rep(load(knee(null, 'haunch'), [F('U', { Vz: 20, My: 60 }), F('W', { Vz: 20, My: -60 })])); expect(row(a, 'מומנט: קבוצות שורות ברגים').combo).toBe('U'); expect(row(a, 'מומנט: קבוצות שורות ברגים, מומנט הפוך').combo).toBe('W'); });
  it('במחבר שאינו בודק פיתול: לא זניח מונע מסקנה, זניח מוצהר עם ערכו', () => {
    expect(rep(load(knee(null, 'fin'), [F('U', { Vz: 20, Mx: 5 })])).uncovered).toEqual(['פיתול Mx 5.0 kNm (U)']);
    const s = rep(load(knee(null, 'fin'), [F('U', { Vz: 20, Mx: 0.1 })])); expect(s.uncovered).toBeUndefined(); expect(s.open.some((x) => x.startsWith('פיתול Mx 0.1 kNm הוזנח'))).toBe(true);
  });
  it('התאמה עובדת גם כשנשאר רכיב לא מכוסה, והוא נשאר בדוח', () => {
    const k = load(knee(null, 'fin'), [F('U', { Vz: 190, Mx: 5 })]); expect(rep(k).status).toBe('fail');
    const s = strengthen(k.p, k.id)!; expect(s.report.status).toBe('none'); expect(s.report.onlyMinor).toBe(true); expect(s.report.uncovered).toEqual(['פיתול Mx 5.0 kNm (U)']); expect(s.report.maxUtil).toBeLessThanOrEqual(1);
  });
  it('שינוי בחתך מבטל את הכוחות וחוסם. שינוי בפלטת הברך משנה את הקשיחות, ולכן גם הוא', () => {
    const k = load(knee(null, 'haunch'), [F('U', { Vz: 20, My: 60 })]), codes = (p: Project) => derive(p).issues.map((i) => i.code);
    expect(codes(k.p)).not.toContain('STALE_FORCES'); expect(codes({ ...k.p, joints: { [k.id]: { type: 'haunch', params: { t: 30 } } } })).toContain('STALE_FORCES');
    const heavy = { ...k.p, elements: k.p.elements.map((e) => (e.id === 'b' ? { ...e, profile: 'IPE400' } : e)) }, m = derive(heavy); expect(m.issues.find((i) => i.code === 'STALE_FORCES')?.severity).toBe('error'); expect(m.joints.get(k.id)!.report).toBeNull();
    expect(codes({ ...k.p, fixity: { [k.id]: 'pinned' } })).toContain('STALE_FORCES');
  });
  it('הזנה ידנית נבדקת יחד עם האנליזה', () => { const k = load(knee({ V: 300, M: 0, Mr: 0 }, 'haunch'), [F('U', { Vz: 20, My: 60 })]); expect(row(rep(k), 'גזירת גוף הקורה').combo).toBe('הזנה ידנית'); });
  it('פטה: לחיצה אל הנושא ועילוי מובחנים לפי הסימן', () => {
    const p = newProject(); p.objects = [obj('shed')]; const m = derive(p), j = [...m.joints.values()].find((x) => x.family === 'seat' && x.site.sec2)!, two = [j.site.sec.id, j.site.sec2!.id];
    const run = (v: number) => { p.forces = { engine: '', version: '', at: '', modelKey: m.analysisKey, joints: { [j.id]: two.map((x) => F('U', { Vz: v }, x)) } }; return derive({ ...p }).joints.get(j.id)!.report!; };
    expect(run(-4).status).toBe('partial'); expect(run(4).rows[0]!.Ed).toBeCloseTo(run(-4).rows[0]!.Ed, 9); expect(run(4).rows[0]!.Ed * Number(j.params.rows)).toBeCloseTo(8, 6);
  });
  const file = (x: object) => JSON.stringify({ format: 'k27-forces/1', units: { force: 'kN', moment: 'kNm' }, engine: { name: 'x', version: '1' }, modelKey: 'k', ends: [{ joint: 'j', member: 'b', combo: 'U', N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 }], ...x });
  it('קובץ כוחות: רכיב חסר, יחידות, כפילות וצירוף חסר נדחים', () => {
    const e = { joint: 'j', member: 'b', combo: 'U', N: 0, Vy: 0, Vz: 0, Mx: 0, My: 0, Mz: 0 }, { Mz: _, ...no } = e; expect(parseForces(file({})).joints.j).toHaveLength(1);
    expect(() => parseForces(file({ ends: [no] }))).toThrow(/Mz/); expect(() => parseForces(file({ units: { force: 'N', moment: 'Nmm' } }))).toThrow(/יחידות/); expect(() => parseForces(file({ ends: [e, e] }))).toThrow(/פעמיים/); expect(() => parseForces(file({ ends: [e, { ...e, joint: 'k', combo: 'W' }] }))).toThrow(/חסרים צירופים/);
  });
});

describe('זהות קבועה', () => {
  it('התאמה אחרי עריכת מרווחים', () => {
    const f = (o: number[], n: number[]) => reconcile(firstAxes(o.length), o, n).ids.join(' ');
    expect(f([6, 6], [6, 6, 6])).toBe('0 1 2 3'); expect(f([5, 6, 7], [5, 7])).toBe('0 1 3'); expect(f([5, 6, 7], [4, 5, 6, 7])).toBe('0 4 1 2 3'); expect(f([5, 6], [5, 9, 6])).toBe('0 1 3 2'); expect(f([5, 6, 7], [5, 8, 7])).toBe('0 1 2 3'); expect(f([5, 6], [1, 2, 3])).toBe('0 1 2 3');
  });
  it('מספר של ציר שנמחק אינו חוזר', () => { const a = reconcile(firstAxes(3), [6, 6, 6], [6, 6]); expect(reconcile(a, [6, 6], [6, 6, 6]).ids).toEqual(['0', '1', '2', '4']); });
  for (const [gen, k] of [['shed', 'bays'], ['truss', 'bays'], ['canopy', 'bays'], ['arch', 'bays'], ['building', 'bx'], ['building', 'by'], ['rack', 'by']] as const) it(`מסגרת בהתחלה, ${gen} ${k}: כל אלמנט קיים נשאר במקומו עם אותו מזהה`, () => {
    const o = obj(gen), a = new Map(buildStructure(o).elems.map((e) => [e.id, place(e)])), n = buildStructure(shiftFirst(o, k, true)).elems, same = n.filter((e) => a.has(e.id) && !/\/(P|W\d|H|BX|BY|BW|BR|G)/.test(e.id));
    for (const e of same) expect(place(e), e.id).toBe(a.get(e.id)); expect(same.length).toBeGreaterThan(5); expect(new Set(n.map((e) => e.id)).size).toBe(n.length);
    const back = shiftFirst(shiftFirst(o, k, true), k, false); expect(buildStructure(back).elems.map((e) => [e.id, place(e)])).toEqual([...a]);
  });
  it('בחירת מחבר, כוחות ושינוי פרופיל נשארים על המסגרת שלהם; מה שנמחק מדווח', () => {
    const p = newProject(); p.objects = [obj('shed')]; const m = derive(p), j = [...m.joints.values()].find((x) => x.family === 'beamColumn' && x.type?.key === 'haunch' && x.site.sec.id.includes('/F1.'))!, col = 'S1/F1.C0', y = j.site.p.y;
    p.loads = { [j.id]: { V: 10, M: 20, Mr: 5 } }; p.overrides = { [col]: { profile: 'HEB300' } };
    const q = { ...p, objects: [shiftFirst(p.objects[0]!, 'bays', true)] }, w = derive(q); expect(w.joints.get(j.id)!.site.p.y).toBeCloseTo(y, 6); expect(w.joints.get(j.id)!.report).not.toBeNull(); expect(w.byId.get(col)!.profile).toBe('HEB300'); expect(w.issues.some((i) => i.code === 'ORPHAN')).toBe(false);
    const d = derive({ ...p, objects: [shiftFirst(shiftFirst(p.objects[0]!, 'bays', false), 'bays', false)] }); expect(d.issues.find((i) => i.code === 'ORPHAN')?.message).toMatch(/^2 /); expect([...d.joints.values()].filter((x) => x.report)).toHaveLength(0); expect(d.members.some((e) => e.profile === 'HEB300')).toBe(false);
  });
  it('עריכת טקסט באמצע שומרת על המסגרות שאחרי', () => { const o = obj('shed', { bays: [5000, 6000, 7000] }), n = withParam(o, 'bays', [5000, 7000]); expect(n.axes!.bays!.ids).toEqual(['0', '1', '3']); });
});

describe('קובץ מגרסה 1', () => {
  // שינוי גאומטרי מכוון אחרי גרסה 1: קורת הראש במדרגות הוארכה כדי לשבת על העמודים, ונוצרו שני חיבורים שהיו חסרים. המזהים לא השתנו.
  const longer = new Set(['S1/H']), added = new Set(['S1/C0:b', 'S1/C1:b']), stairs = (g: string, l: Set<string>, id: string) => g === 'stair' && l.has(id);
  // סככה: קשירת הגג סודרה מחדש סביב עמודי החזית, ונוספו מוטות לחיצה. אין לה המשך לאלמנטים הקודמים. בעל המערכת אישר שאין פרויקטים קיימים.
  const anew = (g: string, id: string) => g === 'shed' && /\/(BR|ST)[LRS]/.test(id);
  // גג אגדים: בקובץ קודם הקשירות שנוספו ב-A61 כבויות, וקורת הקשר באמצע גובה המסבך. הפרופילים הם ברירות המחדל שהיו אז
  const BEFORE = { tieAt: 'mid', wallEnds: false, roofBr: false, lowBr: false, column: 'HEA240', chord: 'SHS120x6', purlin: 'Z200x80x20x2', tie: 'SHS100x4', brace: 'L70x7' };
  it('כל הגדרה עוברת לאותו אלמנט ולאותו צומת, בכל המחוללים', () => {
    for (const g of GENERATORS) {
      const all = (v1 as unknown as Record<string, { elems: [string, string][]; joints: [string, string][] }>)[g.key]!, was = { elems: all.elems.filter(([id]) => !anew(g.key, id)) }, js = all.joints.filter(([id]) => !anew(g.key, id));
      const old = { app: 'construction-2027', schemaVersion: 1, id: 'x', meta: { name: 'x' }, objects: [obj(g.key, g.key === 'shed' ? { ...WEAK, post: 'IPE200' } : g.key === 'truss' ? BEFORE : {})], overrides: Object.fromEntries(was.elems.map(([id, at]) => [id, { at }])), loads: Object.fromEntries(js.map(([id, at]) => [id, { at }])), joints: {}, splices: {} };
      const p = parseProject(JSON.stringify(old)), now = buildStructure(p.objects[0]!).elems.filter((e) => !anew(g.key, e.id)), ov = p.overrides as unknown as Record<string, { at: string }>, ld = p.loads as unknown as Record<string, { at: string }>;
      expect(Object.keys(ov)).toHaveLength(now.length); for (const e of now) { expect(ov[e.id], `${g.key} ${e.id}`).toBeTruthy(); if (!stairs(g.key, longer, e.id)) expect(ov[e.id]!.at, `${g.key} ${e.id}`).toBe(place(e)); }
      const m = derive({ ...p, overrides: {}, loads: {} }); const js2 = [...m.joints.values()].filter((j) => !stairs(g.key, added, j.id) && !anew(g.key, j.id)); expect(Object.keys(ld)).toHaveLength(js2.length);
      for (const j of js2) expect(ld[j.id]?.at, `${g.key} ${j.id}`).toBe(`${j.family}|${[j.site.p.x, j.site.p.y, j.site.p.z].map((x) => r(x) + 0).join(',')}|${j.site.end}`);
      expect(wasConverted(p)).toBe(true);
    }
  });
  it('אלמנט ששוחרר ממבנה וחלק של אלמנט מפוצל', () => {
    const p = parseProject(JSON.stringify({ app: 'construction-2027', schemaVersion: 1, id: 'x', objects: [obj('shed')], elements: [{ ...el("S1/PL0.0.1'", 'beam', 'IPE200', [0, 0, 9e3], [1e3, 0, 9e3]) }], overrides: { 'S1/PL0.0.1': { hidden: true } }, joints: { "S1/PL0.0.2@S1/F2.RL0": { type: 'cleatAngle' }, 'S1/F0.C0~2:a': { type: 'base4' } } }));
    expect(p.elements[0]!.id).toBe("S1/PL0.0.0'"); expect(p.overrides).toEqual({ 'S1/PL0.0.0': { hidden: true } }); expect(Object.keys(p.joints)).toEqual(['S1/PL0.0.1@S1/F2.RL0', 'S1/F0.C0~2:a']);
  });
  it('שמירה ופתיחה חוזרת אינן משנות דבר, וגרסה עתידית נדחית', () => {
    const p = newProject(); p.objects = [shiftFirst(obj('shed'), 'bays', true)]; p.fixity = { a: { sj: 5000 } }; const q = parseProject(JSON.stringify(p)); expect(q).toEqual(p); expect(wasConverted(q)).toBe(false);
    expect(() => parseProject(JSON.stringify({ ...p, schemaVersion: 3 }))).toThrow(/חדשה יותר/); expect(() => parseProject(JSON.stringify({ ...p, schemaVersion: undefined }))).toThrow(/חסרה גרסת/);
  });
});
