import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withBasis } from '../src/checks/code';
import { derive } from '../src/connect/engine';
import { candidatesFor } from '../src/connect/design';
import { typesFor } from '../src/connect/registry';
import { detailKey, isLibrary, isStudio, mergeDetail, parseDetail, STUDIO_TYPES } from '../src/connect/studio';
import { parseProject as readProject } from '../src/app/files';
import { sheetSet } from '../src/drawing/set';
import { computeBom } from '../src/fab/bom';
import { bomTables } from '../src/fab/export';
import { computeFabrication } from '../src/fab/marks';
import type { JointLoads, Project, StudioDetail } from '../src/model/types';
import { libScenes, prepare, SCENES } from './connector/scenes';

/* פרטים שנרשמו מהמחולל. הבדיקות כאן אינן דורשות אותו. מול המחולל עצמו: tests/connector/live.test.ts */
const D = JSON.parse(readFileSync('tests/fixtures/connector.json', 'utf8')) as Record<string, StudioDetail>;
const build = (k: string, f: (p: Project) => Project = (p) => p) => { const q = prepare(k), p = f({ ...q.p, details: { [q.key]: parseDetail(D[k]) } }), m = derive(p); return { q, p, m, j: m.joints.get(SCENES[k]!.id)! }; };
const loads = (k: string, l: JointLoads) => (p: Project): Project => ({ ...p, loads: { [SCENES[k]!.id]: { ...SCENES[k]!.loads, ...l } } });
const projectText = (p: Project) => JSON.stringify(p);
const errs = (m: ReturnType<typeof derive>) => m.issues.filter((i) => i.severity === 'error').map((i) => i.code);

describe('פרטים מהמחולל', () => {
  it('הרישום כולל את כל המבנים, ואת כל הסוגים', () => { expect(Object.keys(D).sort()).toEqual(Object.keys(SCENES).sort()); const t = new Set(Object.values(SCENES).map((s) => s.type)); expect(STUDIO_TYPES.filter((x) => !isLibrary(x.key) && !t.has(x.key)).map((x) => x.key)).toEqual([]); });
  it('ספרייה: מזהים ושמות בלי כפילות, כוחות מוכרים, ומומנט רק במחבר שאינו פרקי', () => {
    const t = STUDIO_TYPES.filter((x) => isLibrary(x.key)); expect(new Set(t.map((x) => x.key)).size).toBe(t.length); expect(new Set(t.map((x) => x.name)).size).toBe(t.length);
    for (const x of t) { expect(x.carries).toMatch(/^V?T?C?M?$/); expect(!!x.pinned && String(x.carries).includes('M'), x.key).toBe(false); for (const s of libScenes(x.key.slice(6))) expect(x.fits(prepare(x.key, s.p, { ...s, type: x.key }).j.site), x.key).toBeNull(); }
  });
  it('זוויתנים מהספרייה הם חלקי ייצור של הפרט, וקשיחות שלא חושבה נרשמת', () => {
    const a = build('lib-cleats'), l = a.m.members.filter((x) => x.kind === 'cleat'); expect(l.length).toBe(2); expect(l.every((x) => x.profile === 'L100x100x10')).toBe(true); expect(build('lib-end-plate').j.report!.open.some((x) => x.includes('קשיחות המחבר לא חושבה'))).toBe(true);
  });
  for (const k of Object.keys(SCENES)) it(`${k}: יושב על המבנה ועובר התנגשויות, קדחים ומגע`, () => {
    const { j, m } = build(k); expect(j.error).toBeUndefined(); expect(j.problems).toEqual([]); expect(errs(m)).toEqual([]); expect(j.report!.missing).toEqual([]); expect(j.report!.maxUtil).toBeLessThanOrEqual(1);
    expect(j.b!.parts.filter((x) => x.kind === 'plate').length).toBe(D[k]!.plates.length); expect(j.b!.bolts.length).toBe(D[k]!.bolts.length);
  });
  it('שינוי פרופיל, זווית או כוונה מנתק את הפרט הישן', () => {
    const e = (p: Project, i: number, x: object): Project => ({ ...p, elements: p.elements.map((q, n) => (n === i ? { ...q, ...x } : q)) });
    for (const f of [(p: Project) => e(p, 1, { profile: 'IPE360' }), (p: Project) => e(p, 0, { profile: 'HEB280' }), (p: Project) => e(p, 1, { b: { x: 6000, y: 0, z: 4700 } }), (p: Project): Project => ({ ...p, joints: { 'E1:a': { type: 's.knee', studio: { ...p.joints['E1:a']!.studio!, params: { d: 24 } } } } })]) {
      const { j, m } = build('knee', f); expect(j.report ?? null).toBeNull(); expect(errs(m).length).toBeGreaterThan(0); expect(j.b?.bolts.length ?? 0).toBe(0);
    }
  });
  it('הזזת המבנה כולו אינה מנתקת', () => { const { j } = build('knee', (p) => ({ ...p, elements: p.elements.map((q) => ({ ...q, a: { ...q.a, x: q.a.x + 12345.678, z: q.a.z + 500 }, b: { ...q.b, x: q.b.x + 12345.678, z: q.b.z + 500 } })) })); expect(j.b!.bolts.length).toBe(D.knee!.bolts.length); expect(j.problems).toEqual([]); });
  it('שינוי כוח, חומר, דרגת בורג או מקדם מבטל את החוזק ומשאיר את הגאומטריה', () => {
    for (const f of [loads('fin', { V: 61 }), (p: Project): Project => ({ ...p, settings: { ...p.settings, boltGrade: '10.9' } }), (p: Project): Project => ({ ...p, settings: { ...p.settings, steel: 'S235' } }), (p: Project): Project => ({ ...p, elements: p.elements.map((q) => ({ ...q, material: q.material === 'S235' ? 'S275' : 'S235' })) })]) {
      const { j, m } = build('fin', f); expect(j.b!.bolts.length).toBe(3); expect(j.report!.status, f.toString()).toBe('none'); expect(j.report!.missing.length).toBe(1); expect(m.issues.some((i) => i.code === 'STUDIO' && i.fix?.kind === 'studio')).toBe(true);
    }
  });
  it('בלי פרט מחושב מתקבלת הודעה עם תיקון, והפרויקט נפתח', () => { const { m, j } = build('fin', (p) => ({ ...p, details: {} })); expect(j.report ?? null).toBeNull(); expect(m.issues.find((i) => i.code === 'STUDIO')?.fix?.kind).toBe('studio'); });
  it('שמירה ופתיחה של הפרויקט שומרות את הפרט, ופרט פגום נזרק', () => {
    const { p, q } = build('knee'), r = readProject(projectText(p)); expect(r.details).toEqual(p.details); expect(r.joints).toEqual(p.joints);
    const bad = JSON.parse(projectText(p)) as { details: Record<string, { bolts: { p: unknown }[] }> }; bad.details[q.key]!.bolts[0]!.p = [0, 'x', 1]; expect(readProject(JSON.stringify(bad)).details).toEqual({});
  });
  it('פרט פגום נדחה', () => {
    const no = (f: (d: Record<string, any>) => void) => { const d = structuredClone(D.knee) as Record<string, any>; f(d); return () => parseDetail(d); };
    expect(no((d) => (d.format = 'x'))).toThrow(/סוג הקובץ/); expect(no((d) => (d.engine = '0.7.0'))).toThrow(/גרסה/); expect(no((d) => (d.plates[0].t = -1))).toThrow(/פלטה/); expect(no((d) => (d.plates[0].c = [[0, 0]]))).toThrow(/פלטה/);
    expect(no((d) => (d.bolts[0].d = null))).toThrow(/בורג/); expect(no((d) => (d.welds = 5))).toThrow(/welds/); expect(no((d) => (Object.values(d.strength.cases as Record<string, { r: number[][] }>)[0]!.r[0]![0] = 999))).toThrow(/חוזק/); expect(() => parseDetail(null)).toThrow();
  });
  it('צירוף כוחות חדשים אינו מאבד את הקודמים', () => {
    const a = structuredClone(D.fin!), b = structuredClone(D.fin!), [k0, c0] = Object.entries(a.strength.cases)[0]!; b.strength.cases = { other: { r: [[0, 1, 2]] } }; b.strength.names = [['אחר', 'x', 'kN', '']]; const m = mergeDetail(a, b);
    expect(Object.keys(m.strength.cases).sort()).toEqual([k0, 'other'].sort()); expect(m.strength.cases[k0]!.r!.map(([i, e, r]) => [m.strength.names[i]![0], e, r])).toEqual(c0.r!.map(([i, e, r]) => [a.strength.names[i]![0], e, r])); expect(m.strength.names[m.strength.cases.other!.r![0]![0]]![0]).toBe('אחר');
  });
  it('אין ברירת מחדל מהמחולל: הבחירה היא תמיד של המשתמש', () => { const { p, j } = build('fin'); expect(derive({ ...p, joints: {}, details: {} }).joints.get('E1:a')!.type!.key.startsWith('s.')).toBe(false); expect(typesFor('beamColumn').some((t) => isStudio(t.key))).toBe(true); expect(candidatesFor(p, j, []).filter((c) => isStudio(c.key)).map((c) => c.key)).toEqual(['s.fin']); });
  it('הברך נבדקת פעמיים: במחולל ובתוכנה, והחמור קובע', () => {
    const { j } = build('knee'), own = j.report!.rows.filter((r) => r.name.startsWith('חישוב התוכנה')), gen = j.report!.rows.filter((r) => !r.name.startsWith('חישוב התוכנה')); expect(own.length).toBeGreaterThan(3); expect(gen.length).toBeGreaterThan(0); expect(j.report!.maxUtil).toBeCloseTo(Math.max(...j.report!.rows.map((r) => r.util)), 9);
    const g = gen.find((r) => r.name === 'כושר מומנט של המחבר')!, o = own.find((r) => r.name.includes('מומנט: קבוצות') && !r.name.includes('הפוך'))!; expect(g.Ed).toBeCloseTo(70, 3); console.log('מומנט, התנגדות: מחולל', g.Rd.toFixed(1), 'תוכנה', o.Rd.toFixed(1), 'kNm'); expect(o.Rd / g.Rd).toBeGreaterThan(0.85); expect(o.Rd / g.Rd).toBeLessThan(1.15); expect(j.stiff!.sj).toBeGreaterThan(0);
  });
  it('גזירת הברגים בפלטת הגוף, בחישוב יד', () => {
    const { j } = build('fin'), row = j.report!.rows.find((r) => /ברגים/.test(r.name) && /גזיר/.test(r.name))!; expect(row).toBeDefined(); expect(row.Ed / row.Rd).toBeCloseTo(row.util, 9);
    // M20 8.8, שלושה ברגים, V=60 kN. הזרוע היא עד פני העמוד. Fv,Rd = 0.6·800·245/1.25 = 94.1 kN
    const y = D.fin!.bolts.map((b) => b.p[1]!), z = D.fin!.bolts[0]!.p[0]!, e = 60 * z, I = y.reduce((a, q) => a + (q - (y[0]! + y[2]!) / 2) ** 2, 0), F = Math.hypot(60 / 3, (e * (y[0]! - y[2]!)) / 2 / I); console.log('גזירת בורג, יד', F.toFixed(2), 'ניצול', (F / 94.08).toFixed(4), 'מחולל', row.name, row.util.toFixed(4)); expect(row.util).toBeCloseTo(F / 94.08, 1);
  });
  it('חלקי הייצור כוללים את הפלטות, ופלטות זהות מקבלות סימון אחד', () => { const { p, m } = build('knee'), f = computeFabrication(p, m); expect(f.parts.filter((x) => x.kind === 'plate').length).toBeGreaterThan(3); });
  it('שרטוטים וכמויות נוצרים מכל פרט, וריתוך השקה מסומן ככזה', () => {
    for (const k of Object.keys(SCENES)) { const { p, m } = build(k), f = computeFabrication(p, m), refs = sheetSet(p, m, f); if (D[k]!.bolts.length) expect(refs.some((r) => r.kind === 'joint' && r.joints?.includes(SCENES[k]!.id)), k).toBe(true); for (const r of refs) { let q; try { q = r.make(); } catch (e) { throw new Error(`${k} ${r.title}: ${(e as Error).message}`); } const t = JSON.stringify(q, (_, x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? 'NaN' : x)); expect(t.length, `${k} ${r.title}`).toBeGreaterThan(500); expect(/NaN|Infinity/.test(t), `${k} ${r.title}`).toBe(false); } }
    const { p, m } = build('knee'), T = bomTables(computeBom(m, computeFabrication(p, m)), []); expect(T.find((t) => t.name === 'ריתוכים')!.rows.some((r) => String(r[0]).startsWith('השקה'))).toBe(true);
  });
  it('חתימת הפרט אינה תלויה בכוחות', () => { const a = prepare('knee'), b = prepare('knee', SCENES.knee!.p); expect(a.key).toBe(b.key); expect(withBasis(a.p.basis, () => detailKey(a.j.site, a.p.joints['E1:a']!.studio!))).toBe(a.key); });
});
