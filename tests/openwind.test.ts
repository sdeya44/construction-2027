import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel, rubs } from '../src/analysis/model';
import { matchForces } from '../src/analysis/contract';
import { analysisInput } from '../src/app/analysis';
import type { Value } from '../src/basis';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Opening, Project, SurfaceSetting } from '../src/model/types';
import { proj, resultsOf, WEAK, withValues } from './results';

const PHI = { phi: 0 };
const shed = (params: object = {}, basis: Record<string, Value> = PHI, gen = 'shed'): Project => { const p = proj(gen); p.objects[0] = { ...p.objects[0]!, params: { ...p.objects[0]!.params, ...params } }; return { ...p, basis: withValues(p.basis, basis) }; };
const walls = (p: Project, s: Record<string, SurfaceSetting>): Project => ({ ...p, surfaces: Object.fromEntries(Object.entries(s).map(([k, v]) => [`S1/wall.${k}`, v])) });
const off = { on: false }, ALL = { L: off, R: off, F: off, B: off }, open = (params: object = {}, basis?: Record<string, Value>) => walls(shed({ girts: false, gable: false, ...params }, basis), ALL);
const gate = (kind: Opening['kind'], w = 4000, h = 4000, x = 1000): SurfaceSetting => ({ openings: [{ id: 'o1', kind, x, z: 0, w, h }] });
const run = (p: Project) => { const m = derive(p); return { ...analysisInput(p, m), m }; };
const save = (name: string, o: object) => { const f = `engine/tests/${name}.json`, t = JSON.stringify(o); if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, t); expect(JSON.parse(t)).toEqual(JSON.parse(readFileSync(f, 'utf8'))); };

describe('סככה פתוחה מכל צדדיה, EN 1991-1-4 7.3', () => {
  it('מחושבת כגג פתוח: מצבי cf לשלד, ומצבי cp,net לפטות בלבד (engine/tests/open.json)', () => {
    const { model: M, problems } = run(open()); expect(problems).toEqual([]); const s = M!.shapes[0]!; expect(s.canopy).toMatchObject({ kind: 'duo', phi: 0, cfr: 0.04, cfm: 2, walls: [] }); expect(s.slope).toBeCloseTo(5.71, 2);
    const c = M!.combos!, w = (k: string) => new Set(c.flatMap((x) => Object.keys(x.factors)).filter((x) => x[0] === 'W' && x.endsWith(k))); expect(w('n').size).toBe(24); expect(w('c').size).toBe(8); expect(w('p').size + w('s').size).toBe(0);
    for (const x of c) expect(x.only).toBe(Object.keys(x.factors).some((k) => k.endsWith('c')) ? 'purlin' : undefined);
    // קירות פתוחים: אין עומס חיפוי, ויש רוח על השלד החשוף. הפטות מוגנות בחיפוי
    expect(M!.areas.every((a) => a.kind === 'roof')).toBe(true); const role = new Map(M!.elements.map((e) => [e.id, e.role])); expect(new Set(s.canopy!.bare.map((b) => role.get(b.element)))).toEqual(new Set(['column', 'rafter', 'beam', 'brace']));
    save('open', M!);
  });
  it('עם מוטות תמיכה: המוט שנשען על פטת גג נבדק גם בלחץ המקומי, יחד איתה (engine/tests/open-fly.json)', () => {
    const p = open({ fly: 2 }), { model: M, problems, m } = run(p); expect(problems).toEqual([]); const r = resultsOf(M!), local = new Set(M!.combos!.filter((c) => c.only).map((c) => c.id)), fly = m.elems.find((e) => e.role === 'fly')!.id; for (const c of r.report!.combos) if (local.has(c.id)) (c as { only?: string }).only = 'purlin';
    const at = (x: typeof r) => derive({ ...p, forces: { ...parseForces(JSON.stringify(x)), at: '' } }).forces; expect(at(r)).toMatchObject({ state: 'complete', reasons: [] });
    expect(at({ ...r, ends: r.ends.filter((e) => e.member !== fly || !local.has(e.combo)) }).state).toBe('partial'); save('open-fly', M!);
  });
  it('בלי φ אין חישוב, ואין ברירת מחדל. ההודעה אומרת מה לקבוע. בלי רוח הוא אינו נדרש', () => { expect(run(open({}, {})).problems.join()).toMatch(/חסימה מתחת לגג/); expect(run(open({}, { wind: false })).problems).toEqual([]); });
  it('φ, חיכוך וכוח על השלד פוסלים אנליזה של סככה פתוחה בלבד', () => { const key = (p: Project) => run(p).model!.inputKey; for (const v of [{ phi: 1 }, { cfr: 0.02 }, { cfm: 1.8 }] as Record<string, Value>[]) { expect(key(open({}, { ...PHI, ...v })), JSON.stringify(v)).not.toBe(key(open())); expect(key(shed({}, { ...PHI, ...v }))).toBe(key(shed({}, {}))); } });
  it('גג חד-שיפועי פתוח, וגגון זיזי, לפי טבלה 7.6', () => {
    const a = run(open({ roof: 'mono' })); expect(a.problems).toEqual([]); expect(a.model!.shapes[0]!.canopy!.kind).toBe('mono'); expect(a.model!.shapes[0]!.ridge).toBeCloseTo(7800, 0); save('open-mono', a.model!);
    const M = buildAnalysisModel(shed({}, PHI, 'canopy'), derive(shed({}, PHI, 'canopy'))).model; expect(M.noWind).toEqual([]); expect(M.shapes[0]!.canopy!.kind).toBe('mono'); expect(M.combos!.some((c) => 'WX+2n' in c.factors)).toBe(true); expect(M.combos!.some((c) => 'WX+3n' in c.factors)).toBe(false);
  });
  it('מעל 30° ובכמה מפתחים אין ערכים: סירוב עם הסבר', () => { expect(run(open({ slope: 60 })).problems.join()).toMatch(/30°/); expect(run(open({ nspan: 2 })).problems.join()).toMatch(/מפתחים/); });
  it('שני צדדים פתוחים: הקירות שנשארו לפי 7.4', () => { const { model: M, problems } = run(walls(shed(), { F: off, B: off })); expect(problems).toEqual([]); expect(M!.shapes[0]!.canopy!.walls.map((w) => w.side).sort()).toEqual(['L', 'R']); expect(new Set(M!.areas.filter((a) => a.kind === 'wall').map((a) => a.side))).toEqual(new Set(['L', 'R'])); save('open-gables', M!); });
  it('תוצאות מלאות: בצירוף מקומי נדרשים רק קצות הפטות, ואסור שיגיעו כוחות שלד', () => {
    const p = open(), m = derive(p), b = buildAnalysisModel(p, m), allowed = new Map([...m.joints.values()].map((j) => [j.id, [j.site.sec.id, ...(j.site.sec2 ? [j.site.sec2.id] : []), ...(j.site.main ? [j.site.main.id] : [])]])), R = resultsOf(b.model);
    const set = (r: typeof R) => { const joints: Record<string, unknown[]> = {}; for (const { joint, ...e } of r.ends) (joints[joint] ??= []).push(e); return { ...r, joints, engine: 'x', version: '1' } as unknown as Parameters<typeof matchForces>[0]; };
    expect(matchForces(set(R), b, allowed)).toMatchObject({ state: 'complete', reasons: [] }); const col = b.model.elements.find((e) => e.role === 'column')!.member, id = b.model.combos!.find((c) => c.only && c.kind === 'uls')!.id, row = R.ends.find((e) => e.member === col)!;
    expect(matchForces(set({ ...R, ends: [...R.ends, { ...row, combo: id }] }), b, allowed).state).toBe('invalid'); const pur = R.ends.find((e) => e.combo === id)!; expect(matchForces(set({ ...R, ends: R.ends.filter((e) => e !== pur) }), b, allowed).state).toBe('partial');
  });
});

describe('קליטת הקובץ של סככה פתוחה', () => {
  const p = open(), R = resultsOf(run(p).model!), M = run(p).model!, only = new Set(M.combos!.filter((c) => c.only).map((c) => c.id)); for (const c of R.report!.combos) if (only.has(c.id)) (c as { only?: string }).only = 'purlin';
  const at = (r: typeof R) => derive({ ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } }).forces;
  it('נקלט ומלא, גם כשלשלד אין שורות בצירופי הלחץ המקומי', () => { expect(at(R)).toMatchObject({ state: 'complete', reasons: [] }); expect(parseForces(JSON.stringify(R)).report!.combos.filter((c) => c.only).length).toBe(only.size); });
  it('צירוף חסר באלמנט עדיין נדחה: רגיל, או חלק מהמקומיים', () => { const k = R.ends.find((e) => only.has(e.combo))!, less = (combo: string) => ({ ...R, ends: R.ends.filter((e) => e.joint !== k.joint || e.member !== k.member || e.combo !== combo) }); expect(() => at(less(k.combo))).toThrow(/חסרים צירופים/); expect(() => at(less('U1X+'))).toThrow(/חסרים צירופים/); });
});

describe('פתחים בקירות, EN 1991-1-4 7.2.9', () => {
  it('בלי פתחים המודל זהה, ואין בו שדות חדשים', () => { const s = run(shed({}, {})).model!.shapes[0]!; expect(s.open).toBeUndefined(); expect(s.canopy).toBeUndefined(); });
  it('שער: נדרשת החלטה אם הוא נחשב סגור בסערה', () => {
    const p = (v: Record<string, Value>) => walls(shed({}, v), { F: gate('door') }); expect(run(p({})).problems.join()).toMatch(/שערים/);
    expect(run(p({ doors: 'closed' })).model!.shapes[0]!.open).toBeUndefined(); expect(run(p({ doors: 'closed' })).notes.join()).toMatch(/מצב תאונתי/);
    const o = run(p({ doors: 'open' })); expect(o.problems).toEqual([]); expect(o.model!.shapes[0]!.open!.list).toMatchObject([{ side: 'F', area: 16e6, door: true }]); expect(o.model!.combos!.length).toBe(169); save('gate', o.model!);
  });
  it('פתח חופשי וקיר בלי חיפוי הם תמיד פתוחים', () => { const a = run(walls(shed({}, {}), { L: gate('opening') })); expect(a.problems).toEqual([]); expect(a.model!.shapes[0]!.open!.list[0]).toMatchObject({ side: 'L', door: false }); const b = run(walls(shed({}, {}), { F: off })); expect(b.problems).toEqual([]); expect(b.model!.shapes[0]!.open!.list[0]).toMatchObject({ side: 'F', door: false }); expect(b.model!.areas.some((x) => x.side === 'F')).toBe(false); });
  it('סככה סגורה וסככה פתוחה יחד (engine/tests/mixed.json)', () => {
    const p = open(), o = p.objects[0]!, q: Project = { ...p, objects: [{ ...o, id: 'S1', params: WEAK }, { ...o, id: 'S2', name: 'פתוחה', origin: { x: 40000, y: 0, z: 0 } }], surfaces: Object.fromEntries(Object.keys(ALL).map((k) => [`S2/wall.${k}`, off])) }, r = run(q); expect(r.problems).toEqual([]);
    const w = Object.keys(Object.assign({}, ...r.model!.combos!.map((c) => c.factors))).filter((k) => k[0] === 'W'); expect(['p', 's', 'n', 'c'].map((t) => w.filter((k) => k.endsWith(t)).length)).toEqual([10, 10, 24, 8]); save('mixed', r.model!);
  });
  it('פתח מעל 30% בשני צדדים עובר לחישוב של גג פתוח, ולא לפני', () => { const two = (w: number) => run(walls(shed(), { L: gate('opening', w, 5000), R: gate('opening', w, 5000) })).model!.shapes[0]!; expect(two(6000).canopy).toBeUndefined(); expect(two(6000).open).toBeDefined(); expect(two(16000).canopy).toBeDefined(); });
  it('שערים גדולים בשני צדדים, פתוחים בסערה: שני מצבים שונים, סירוב', () => { const g = gate('door', 16000, 5000); expect(run(walls(shed({}, { ...PHI, doors: 'open' }), { L: g, R: g })).problems.join()).toMatch(/שני צדדים/); });
  it('גג בלי חיפוי: אין חישוב רוח', () => { const p = shed(), q = { ...p, surfaces: { 'S1/roof.L0': off } }; expect(run(q).problems.join()).toMatch(/הגג אינו מחופה/); });
  it('חד-שיפועי סגור עדיין אינו נתמך', () => expect(run(shed({ roof: 'mono' })).problems.join()).toMatch(/אין עדיין חישוב רוח/));
});

describe('חיכוך הרוח במבנה סגור, EN 1991-1-4 5.3(4) ו-7.5', () => {
  // אותם מבנים נבדקים גם ב-engine/tests/test_published.py
  const b = (span: number, length: number, eave: number, ridge: number) => ({ span, length, eave, ridge, slope: (Math.atan((ridge - eave) / (span / 2)) * 180) / Math.PI });
  it('התנאי זהה לזה שבמנוע', () => { expect([b(32e3, 60e3, 3713, 8e3), b(30e3, 72e3, 6226, 7538), b(18e3, 24e3, 6e3, 6.9e3), b(10e3, 20e3, 8e3, 8.5e3), b(60e3, 60e3, 4e3, 5e3)].map(rubs)).toEqual([true, true, false, false, true]); });
  it('נדרש בסככה ארוכה בלבד. המקדם נמסר למנוע ופוסל אנליזה ישנה', () => {
    const long = (v = {}) => run(shed({ bays: Array(12).fill(6000) }, v)).model!, short = (v = {}) => run(shed({}, v)).model!;
    expect(long().shapes[0]!.cfr).toBe(0.04); expect(long({ cfr: 0.01 }).inputKey).not.toBe(long().inputKey);
    expect(short().shapes[0]!.cfr).toBeUndefined(); expect(short({ cfr: 0.01 }).inputKey).toBe(short().inputKey);
  });
});
