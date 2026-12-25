import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { currentRelease } from '../src/app/deliver';
import { approvalOf } from '../src/approval';
import { coverage } from '../src/checks/coverage';
import { closed, resultsFor } from './results';
import { parseProject, rotate, type Backup } from '../src/app/files';
import { addElement, approve, clearForces, importForces, setBasis, setLoads } from '../src/app/actions';
import { allIssues, commit, fabrication, get, load, releaseRefusals, shownInput, undo } from '../src/app/store';
import { derive, type Model } from '../src/connect/engine';
import { stamp } from '../src/core/source';
import { sheetToDxf } from '../src/drawing/dxf';
import { sheetsToPdf } from '../src/drawing/pdf';
import { allTables, nesting, productionZip, setPdf, sheetSet } from '../src/drawing/set';
import { buildEnvelope } from '../src/envelope';
import { endCapDxf, gutterDxf, gutterFiles, plateDxf, profileDxf, profileFiles } from '../src/fab/cutfiles';
import { toXlsx } from '../src/fab/export';
import { projectToIfc } from '../src/fab/ifc';
import { nestParts, nestSheetDxf, nestZip } from '../src/fab/nesting';
import * as clashMod from '../src/geometry/clash';
import { newProject } from '../src/model/defaults';
import type { Elem, Project } from '../src/model/types';
import { assertRelease, openRelease, ReleaseError, type Release } from '../src/release';
import { defaultParams, generatorOf, GENERATORS } from '../src/structures';

vi.mock('../src/geometry/clash', async (orig) => { const m = await orig<typeof clashMod>(); return { ...m, clash: vi.fn(m.clash) }; });

const v = (x: number, y: number, z = 0) => ({ x, y, z });
const idle = async () => { for (let i = 0; i < 500 && get().busy; i++) await new Promise((f) => setTimeout(f, 10)); expect(get().busy).toBe(false); };
const el = (id: string, role: Elem['role'], profile: string, a: Elem['a'], b: Elem['b']): Elem => ({ id, role, profile, a, b });
/** סככה קטנה: פלטות, פרופילים, מזחלות וברגים, כך שלכל מסלול יש מה לכתוב */
const shed = (): Project => { const g = generatorOf('shed')!, p = newProject('שער'); p.objects = [{ id: 'S1', gen: 'shed', name: 's', origin: v(0, 0), rot: 0, params: { ...defaultParams(g), bays: [5000] } }]; return p; };
const shut = async () => { commit((p) => closed(p)); await idle(); };
const ok = async () => { await shut(); approve({ by: 'מתכנן', license: '1', ref: 'בדיקה' }); await idle(); };
const breakCalc = () => commit((p) => ({ ...p, settings: { ...p.settings, stockLengths: null as unknown as number[] } }));
const code = async (f: () => unknown): Promise<string> => { try { await f(); return 'נכתב קובץ'; } catch (e) { return e instanceof ReleaseError ? e.code : `שגיאה אחרת: ${(e as Error).message}`; } };

/** כל כותב קבצים בתוכנה, בקריאה ישירה */
type Content = { p: Project; m: Model; env: Release['env']; fab: Release['fab'] };
const ROUTES: Record<string, (r: Release, c: Content) => unknown> = {
  'חבילת ZIP': (r) => productionZip(r, { drawings: false, plates: true, profiles: true, nest: false, gutters: true, lists: true, ifc: false }),
  'רשימות באקסל': (r, c) => toXlsx(r, allTables(c.p, c.m, c.fab, c.env), 'x'),
  'DXF של לוח גלם': (r, c) => { const n = nesting(c.p, c.m, c.fab); return nestSheetDxf(r, n.sheets[0]!, 10); },
  'כל הלוחות': (r, c) => nestZip(r, nesting(c.p, c.m, c.fab)),
  'DXF של גיליון': (r, c) => sheetToDxf(r, sheetSet(c.p, c.m, c.fab)[0]!.make()),
  'PDF של גיליון': (r, c) => setPdf(r, sheetSet(c.p, c.m, c.fab).slice(0, 1)),
  'PDF של סוג': (r, c) => setPdf(r, sheetSet(c.p, c.m, c.fab).filter((x) => x.kind === 'erection')),
  'PDF ישיר': (r, c) => sheetsToPdf(r, [sheetSet(c.p, c.m, c.fab)[0]!.make()], { title: 'x' }),
  'פלטה': (r, c) => plateDxf(r, nestParts(c.m, c.fab)[0]!),
  'פרופיל': (r, c) => profileDxf(r, c.fab.parts.find((x) => x.profile.startsWith('IPE') || x.profile.startsWith('HE'))!),
  'כל הפרופילים': (r) => profileFiles(r),
  'מזחלת': (r, c) => gutterDxf(r, 3000, [500], c.p.settings.gutter),
  'פקק מזחלת': (r, c) => endCapDxf(r, c.p.settings.gutter),
  'כל המזחלות': (r) => gutterFiles(r),
  'IFC': (r) => projectToIfc(r),
};
const names = Object.keys(ROUTES);
const content = (): Content => { const s = get(); return { p: shownInput(s), m: s.m, env: s.env, fab: fabrication() }; };

describe('כל מסלול הורדה, בקריאה ישירה', () => {
  beforeEach(async () => { load(shed()); await ok(); expect(releaseRefusals(get(), 'production')).toEqual([]); });
  it.each(names)('%s: קלט תקין נכתב', async (n) => { expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('נכתב קובץ'); });
  it.each(names)('%s: חישוב שנכשל, ואז תוקן', async (n) => {
    breakCalc(); await idle(); expect(get().failed).toBeTruthy();
    expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('INVALID_MODEL');
    undo(); await idle(); expect(get().failed).toBeNull(); const r = currentRelease('production'); expect(r.p).toBe(get().p);
    expect(await code(() => ROUTES[n]!(r, content()))).toBe('נכתב קובץ');
  });
  it.each(names)('%s: בין עריכה לסיום החישוב', async (n) => {
    commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } })); expect(get().busy).toBe(true);
    expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('STALE_MODEL'); await idle();
  });
  it.each(names)('%s: אישור שניתן לפני עריכה אינו תקף אחריה', async (n) => {
    const r = currentRelease('production'), c = content(); commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } }));
    expect(await code(() => ROUTES[n]!(r, c))).toBe('STALE_MODEL'); await idle(); expect(await code(() => ROUTES[n]!(r, c))).toBe('STALE_MODEL');
  });
  it.each(names)('%s: בעיה חוסמת', async (n) => {
    addElement('beam', 'IPE300', v(0, 90000, 3000), v(12000, 90000, 3000)); addElement('beam', 'IPE300', v(3000, 90000, 3000), v(9000, 90000, 3000)); await idle();
    expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('RELEASE_BLOCKED');
  });
  it.each(names)('%s: תוצאה מאוחרת של קלט קודם', async (n) => {
    const old = get(); commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } })); await idle();
    expect(await code(() => ROUTES[n]!(openRelease({ kind: 'production', p: get().p, m: old.m, env: old.env, current: () => get().p }), content()))).toBe('STALE_MODEL');
  });
  it.each(names)('%s: בלי אישור, או עם אישור מזויף', async (n) => {
    const s = get(), c = content(), fake = { p: s.p, m: s.m, env: s.env, fab: c.fab } as Release;
    for (const r of [fake, { ...currentRelease('production') }, s.p, undefined, null]) expect(await code(() => ROUTES[n]!(r as Release, c))).toBe('RELEASE_BLOCKED');
  });
});

const CUT = ['DXF של לוח גלם', 'כל הלוחות', 'פלטה', 'פרופיל', 'כל הפרופילים', 'מזחלת', 'פקק מזחלת', 'כל המזחלות'];
describe('טיוטה, אישור מהדורה וייצור', () => {
  beforeEach(() => load(shed()));
  it.each(names)('%s: בלי אישור הנדסי אין הוצאה לייצור', async (n) => { expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('OPEN_CHECKS'); await shut(); expect(await code(() => ROUTES[n]!(currentRelease('production'), content()))).toBe('NOT_APPROVED'); });
  it.each(names)('%s: בטיוטה נכתבים שרטוטים, רשימות ו-IFC בלבד', async (n) => { expect(await code(() => ROUTES[n]!(currentRelease('draft'), content()))).toBe(CUT.includes(n) ? 'NOT_APPROVED' : 'נכתב קובץ'); });
  it('חבילת טיוטה: בלי קובצי חיתוך, ומסומנת', async () => {
    const z = unzipSync(await productionZip(currentRelease('draft'), { drawings: false, plates: true, profiles: true, nest: true, gutters: true, lists: true, ifc: true })), txt = strFromU8(z['README.txt']!);
    expect(Object.keys(z).sort()).toEqual(['05-lists/lists.xlsx', '07-model/model.ifc', 'README.txt']); expect(txt).toContain('טיוטה - לא לייצור'); expect(txt).toContain('פטות דקות דופן, EN 1993-1-3: טרם נבדק'); expect(sheetSet(get().p, get().m, fabrication())[0]!.make().title.status).toBe('טיוטה');
  });
  it('אישור אחד לכל המהדורה, ומה שלא הושלם נרשם בו', async () => {
    await ok(); const a = get().p.approval!; expect(a.open.map((o) => `${o.id}:${o.state}`)).toEqual(['basis:partial', 'analysis:not-run', 'stability:not-run', 'members:not-run', 'thin:not-run', 'connections:not-run', 'deflection:not-run', 'fabrication:not-run']);
    const r = currentRelease('production'); expect(sheetSet(get().p, get().m, fabrication())[0]!.make().title).toMatchObject({ status: 'לייצור', approvedBy: 'מתכנן' });
    expect(strFromU8(unzipSync(await productionZip(r, { drawings: false, plates: false, profiles: false, nest: false, gutters: false, lists: false, ifc: false }))['README.txt']!)).toContain('אושר לייצור: מתכנן');
    const back = parseProject(JSON.stringify(get().p)); expect(approvalOf(back)).toEqual(a); load(back); expect(releaseRefusals(get(), 'production')).toEqual([]);
  });
  it.each<[string, () => void]>([['פלדה', () => commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } }))], ['עומס', () => setBasis('vb', 35)], ['מהדורה', () => commit((p) => ({ ...p, revision: { ...p.revision, current: 'B' } }))], ['כוח במחבר', () => setLoads([...get().m.joints.keys()][0]!, 'V', 1)]])('שינוי אחרי האישור מבטל אותו: %s', async (_n, f) => { await ok(); f(); await idle(); expect(await code(() => currentRelease('production'))).toBe('OPEN_CHECKS'); await shut(); expect(await code(() => currentRelease('production'))).toBe('NOT_APPROVED'); expect(releaseRefusals(get(), 'production')[0]!.message).toContain('השתנה אחרי האישור'); });
  it('מחיקת הכוחות מבטלת את האישור, ואינה פותחת ייצור', async () => {
    const r = resultsFor(get().p); importForces(JSON.stringify(r)); await idle(); expect(get().m.forces.state).toBe('complete'); const fails = get().m.issues.filter((i) => i.code === 'STRENGTH').length; expect(fails).toBe(0);
    await ok(); currentRelease('production'); clearForces(); await idle(); expect(get().m.issues.filter((i) => i.severity === 'error')).toEqual([]); expect(await code(() => currentRelease('production'))).toBe('OPEN_CHECKS'); undo(); await idle(); currentRelease('production');
  });
  it('כשל חוזק או כוחות חלקיים: טיוטה אפשרית, אישור וייצור לא', async () => {
    const part = resultsFor(get().p); part.ends = part.ends.filter((e) => e.combo === 'U1X+'); importForces(JSON.stringify(part)); await idle(); currentRelease('draft'); expect(() => approve({ by: 'א', license: '', ref: 'ב' })).toThrow('חוסמת'); expect(await code(() => currentRelease('production'))).toBe('RELEASE_BLOCKED');
    clearForces(); await idle(); const j = [...get().m.joints.values()].find((x) => x.family === 'base')!; setLoads(j.id, 'V', 99999); await idle(); expect(get().m.issues.some((i) => i.code === 'STRENGTH')).toBe(true); currentRelease('draft'); expect(() => approve({ by: 'א', license: '', ref: 'ב' })).toThrow('חוסמ'); expect(coverage(get().m, get().env).find((c) => c.id === 'connections')!.state).toBe('fail');
  });
  it('אישור בלי שם או אסמכתא נדחה', async () => { await shut(); expect(() => approve({ by: ' ', license: '', ref: 'x' })).toThrow('חסר'); expect(() => approve({ by: 'x', license: '', ref: '' })).toThrow('חסר'); });
});

describe('התוכן של הקובץ', () => {
  it('תוכן שחושב מקלט אחר נדחה גם עם אישור תקף', async () => {
    load(shed()); const c = content(); commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } })); await idle(); await ok(); const r = currentRelease('production');
    for (const n of ['רשימות באקסל', 'DXF של לוח גלם', 'כל הלוחות', 'DXF של גיליון', 'PDF של גיליון', 'PDF ישיר', 'פלטה', 'פרופיל']) expect(await code(() => ROUTES[n]!(r, c)), n).toBe('STALE_MODEL');
  });
  it('ערבוב של קלט חדש עם מודל ישן אינו מסומן ואינו משתחרר', async () => {
    load(shed()); const old = content(); commit((p) => ({ ...p, meta: { ...p.meta, name: 'חדש' } })); await idle(); await ok(); const r = currentRelease('production');
    expect(await code(() => toXlsx(r, allTables(get().p, old.m, old.fab, old.env), 'x'))).toBe('STALE_MODEL');
    expect(await code(() => setPdf(r, sheetSet(get().p, old.m, old.fab).slice(0, 1)))).toBe('STALE_MODEL');
    expect(stamp({}, get().p, old.m)).toBeTruthy(); expect(() => assertRelease(r, stamp({}, get().p, old.m))).toThrow(ReleaseError);
  });
  it('עריכה בזמן האריזה עוצרת את החבילה', async () => {
    load(shed()); await ok(); const job = code(() => productionZip(currentRelease('production'), { drawings: true, plates: true, profiles: true, nest: true, gutters: true, lists: true, ifc: true }));
    commit((p) => ({ ...p, settings: { ...p.settings, steel: 'S355' } })); expect(await job).toBe('STALE_MODEL'); await idle();
  }, 60000);
  it('הקובץ תואם לקלט שנבדק', async () => {
    const p = newProject('x'); p.elements = [el('B', 'beam', 'IPE300', v(0, 0, 3000), v(6000, 0, 3000))]; load(p);
    commit((q) => ({ ...q, elements: q.elements.map((e) => ({ ...e, profile: 'HEB300' })) })); await idle(); await ok();
    const z = unzipSync(await productionZip(currentRelease('production'), { drawings: false, plates: false, profiles: true, nest: false, gutters: false, lists: false, ifc: false }));
    expect(Object.keys(z).filter((k) => k.includes('IPE300'))).toEqual([]); const f = Object.keys(z).find((k) => k.includes('HEB300'))!; expect(strFromU8(z[f]!)).toContain('HEB300');
  });
  it('הורדה בממשק עוברת רק במסלול המאושר', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const x = join(d, f); return statSync(x).isDirectory() ? walk(x) : [x]; });
    // שמירת הפרויקט, הספרייה, עותק שלא נקרא והמודל החישובי אינם קובצי ייצור
    const direct = walk('src').filter((f) => /\bdownload\(/.test(readFileSync(f, 'utf8'))).map((f) => f.replace(/\\/g, '/')).sort();
    expect(direct).toEqual(['src/app/App.tsx', 'src/app/deliver.ts', 'src/app/files.ts', 'src/app/library.ts', 'src/app/panels/AnalysisPanel.tsx']);
  });
});

describe('כשל חישוב', () => {
  it('קורות על אותו ציר: שתיהן במודל, הצומת חסום עם הסבר, ואין חריגה', async () => {
    for (const [a, b] of [[v(0, 0), v(12000, 0)], [v(12000, 0), v(0, 0)], [v(3000, 0), v(9000, 0)], [v(6000, 0), v(18000, 0)], [v(0, 1), v(12000, 1)]] as const) for (const pf of ['IPE300', 'HEA300']) {
      const p = newProject('x'); p.elements = [el('A', 'beam', 'IPE300', v(0, 0), v(12000, 0)), el('B', 'beam', pf, a, b)]; load(p); const s = get();
      expect(s.failed).toBeNull(); expect(s.m.elems.length).toBe(2); expect(s.m.issues.some((i) => i.code === 'OVERLAP' && i.severity === 'error'), `${pf} ${a.x}-${b.x}`).toBe(true); expect(await code(() => currentRelease('production'))).toBe('RELEASE_BLOCKED');
    }
  });
  it('המשך ישר וצינור בתוך צינור אינם חפיפה', () => {
    const p = newProject('x'); p.elements = [el('A', 'beam', 'IPE300', v(0, 0), v(6000, 0)), el('B', 'beam', 'IPE300', v(6000, 0), v(12000, 0)), el('C', 'beam', 'CHS168.3x6', v(0, 5000), v(6000, 5000)), el('D', 'beam', 'CHS114.3x5', v(3000, 5000), v(9000, 5000))];
    expect(derive(p).issues.filter((i) => i.code === 'OVERLAP')).toEqual([]);
  });
  it('אין חפיפות ואין חסימות בכל המחוללים', () => { for (const g of GENERATORS) { const p = newProject('x'); p.objects = [{ id: 'o', gen: g.key, name: g.name, origin: v(0, 0), rot: 0, params: defaultParams(g) }]; expect(derive(p).issues.filter((i) => i.severity === 'error').map((i) => i.message), g.key).toEqual([]); } }, 60000);
  it('חריגה בבדיקת התנגשות חוסמת, ואינה "אין התנגשות"', () => {
    const p = newProject('x'); p.elements = [el('A', 'beam', 'IPE300', v(0, 0), v(12000, 0)), el('B', 'brace', 'CHS42.4x3', v(6300, -3000), v(6300, 3000))];
    vi.mocked(clashMod.clash).mockImplementation(() => { throw new Error('כשל מכוון'); });
    try { const d = derive(p); expect(d.issues.filter((i) => i.code === 'CHECK_FAILED' && i.severity === 'error').length).toBeGreaterThan(0); expect(() => openRelease({ kind: 'production', p, m: d, env: buildEnvelope(p, d.surfaces), current: () => p })).toThrow(ReleaseError); }
    finally { vi.mocked(clashMod.clash).mockRestore(); }
  });
  it('הכשל נשאר מוצג עד שהחישוב מצליח, והקלט נשמר', async () => {
    load(shed()); const m = get().m; breakCalc(); await idle(); expect(get().m).toBe(m); expect(get().p.settings.stockLengths).toBeNull(); expect(get().ui.toast).toBeNull();
    expect(allIssues(get()).map((i) => i.code)).toEqual(['CALC']); undo(); await idle(); expect(allIssues(get()).some((i) => i.code === 'CALC')).toBe(false);
  });
});

describe('פתיחה ושחזור', () => {
  it('קובץ שהחישוב שלו נכשל נפתח, הנתונים נשארים, והשחרור חסום', async () => {
    const p = shed(); p.elements = [el('B', 'beam', 'IPE300', v(0, 9e4), v(6000, 9e4))]; p.settings = { ...p.settings, stockLengths: null as unknown as number[] };
    expect(() => load(p)).not.toThrow(); expect(get().p).toBe(p); expect(get().failed).toBeTruthy(); expect(await code(() => currentRelease('production'))).toBe('INVALID_MODEL');
    commit((q) => ({ ...q, settings: { ...q.settings, stockLengths: [6000, 12000] } })); await idle(); expect(get().failed).toBeNull(); expect(get().m.elems.length).toBeGreaterThan(20);
  });
  const js = (id: string, n: number, name = id) => JSON.stringify({ schemaVersion: 1, app: 'construction-2027', id, meta: { name }, objects: [], elements: Array.from({ length: n }, (_, i) => ({ id: `e${i}` })) });
  it('פרויקט אחר אינו מוחק את העותק הקודם', () => {
    const l = rotate([], js('a', 5, 'סככה'), 'b', 1); expect(l.map((x) => [x.id, x.name])).toEqual([['a', 'סככה']]); expect(JSON.parse(l[0]!.json).elements.length).toBe(5);
    expect(rotate(l, js('b', 1), 'b', 2)).toBe(l); expect(rotate(l, js('b', 0), 'c', 2)).toBe(l); expect(rotate(l, undefined, 'c', 2)).toBe(l);
  });
  it('עותק אחד לפרויקט, חמישה לכל היותר, וטקסט פגום נשמר', () => {
    let l: Backup[] = []; for (let i = 0; i < 8; i++) l = rotate(l, js(`p${i}`, 1), 'z', i); expect(l.map((x) => x.id)).toEqual(['p7', 'p6', 'p5', 'p4', 'p3']);
    l = rotate(l, js('p5', 9), 'z', 9); expect(l.map((x) => x.id)).toEqual(['p5', 'p7', 'p6', 'p4', 'p3']); expect(rotate([], '{"id":"q", שבור', 'z', 3)[0]!.json).toBe('{"id":"q", שבור');
  });
});
beforeAll(() => { expect(names.length).toBe(15); });
