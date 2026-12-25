import { describe, expect, it } from 'vitest';
import * as A from '../src/app/actions';
import { deferCheck, fixAndCheck, runChecks, undeferCheck } from '../src/app/checks';
import { parseProject } from '../src/app/files';
import { activeChecks, commit, get, load, redo, releaseRefusals, settled, shownIssues, undo } from '../src/app/store';
import { approvalOf } from '../src/approval';
import { jointDot, needs, ownerOf, parseChecks, statuses } from '../src/checks/centre';
import type { CheckId } from '../src/checks/coverage';
import type { Project } from '../src/model/types';
import { GENERATORS } from '../src/structures';
import { closed, proj, resultsFor, withValues } from './results';

const st = (id: CheckId) => { const s = get(); return statuses(s.p, s.m, s.env).find((c) => c.id === id)!; }, state = (id: CheckId) => st(id).state;
const clashing = (): Project => ({ ...proj('shed'), elements: [{ id: 'x1', role: 'beam', profile: 'HEB200', a: { x: 40000, y: 0, z: 3000 }, b: { x: 43000, y: 0, z: 3000 } }, { id: 'x2', role: 'beam', profile: 'CHS42.4x3', a: { x: 41300, y: -2000, z: 3000 }, b: { x: 41300, y: 2000, z: 3000 } }] });
const forced = (p = proj('shed')): Project => { load(p); A.importForces(JSON.stringify(resultsFor(p))); return get().p; };

describe('מידול שקט', () => {
  it('בנייה של כל מבנה, שינוי מידות, מחיקת אלמנט והתנגשות: אין התרעת תכן עד שמפעילים בדיקה', async () => {
    for (const g of GENERATORS) { load(proj(g.key)); expect(shownIssues(get()), g.key).toEqual([]); }
    load(clashing()); const brace = get().m.elems.find((e) => e.role === 'brace')!.id; A.deleteElements([brace]); await settled(); A.setParam('S1', 'height', 7000); await settled();
    expect(get().m.issues.some((i) => i.code === 'CLASH')).toBe(true); expect(shownIssues(get())).toEqual([]); expect([...get().m.joints.values()].some((j) => jointDot(j, activeChecks(get())) !== 'none')).toBe(false);
    await runChecks(['geometry']); expect(shownIssues(get()).some((i) => i.code === 'CLASH')).toBe(true); expect(state('geometry')).toBe('fail');
  }, 60000);
  it('מה שמונע בנייה מוצג תמיד, וקוד לא מוכר אינו מוסתר', () => {
    load({ ...proj('shed'), elements: [{ id: 'q', role: 'beam', profile: 'XYZ', a: { x: 0, y: 0, z: 9000 }, b: { x: 900, y: 0, z: 9000 } }] }); expect(shownIssues(get()).map((i) => i.code)).toEqual(['PROFILE']); expect(ownerOf({ code: 'constructor', severity: 'error', message: '' })).toBe('build');
  });
  it('אי-הפעלה אינה עוקפת את שער השחרור', () => { load(clashing()); expect(state('geometry')).toBe('not-run'); expect(releaseRefusals(get(), 'production').map((r) => r.code)).toContain('RELEASE_BLOCKED'); expect(releaseRefusals(get(), 'draft').map((r) => r.code)).toContain('RELEASE_BLOCKED'); });
});

describe('מה הופעל, מה התיישן ומה נדחה', () => {
  it('רק בדיקה שהופעלה נחשבת, ושינוי במודל מיישן אותה', async () => {
    load(proj('shed')); expect(state('geometry')).toBe('not-run'); await runChecks(['geometry']); expect(state('geometry')).toBe('pass'); expect(st('geometry').at).toBeTruthy(); expect(state('connections')).toBe('not-run'); expect(state('fabrication')).toBe('not-run');
    A.setParam('S1', 'height', 7000); await settled(); expect(st('geometry')).toMatchObject({ state: 'stale', was: 'pass' }); undo(); await settled(); expect(state('geometry')).toBe('pass'); redo(); await settled(); expect(state('geometry')).toBe('stale');
  });
  it('שינוי פוסל רק את מה שתלוי בו', async () => {
    const p = forced(); await settled(); void p; await runChecks(['geometry', 'connections', 'deflection', 'fabrication']); const all = () => ['geometry', 'analysis', 'connections', 'deflection', 'fabrication'].filter((x) => state(x as CheckId) === 'stale');
    expect(all()).toEqual([]);
    const after = async (f: () => void) => { f(); await settled(); const l = all(); undo(); await settled(); expect(all()).toEqual([]); return l; };
    expect(await after(() => A.setBasis('vb', 35))).toEqual(['analysis', 'connections', 'deflection']); expect(await after(() => A.setBasis('M2', 1.3, 'נספח'))).toEqual(['connections']); expect(await after(() => A.setBasis('driftLimit', 200))).toEqual(['deflection']); expect(await after(() => A.setBasis('clash', 1))).toEqual(['geometry']);
    expect(await after(() => A.setSource(['vb'], 'ת"י 414'))).toEqual([]); expect(await after(() => commit((q) => ({ ...q, meta: { ...q.meta, client: 'x' } })))).toEqual([]); expect(await after(() => commit((q) => ({ ...q, settings: { ...q.settings, kerf: 5 } })))).toEqual(['fabrication']); expect(await after(() => A.setParam('S1', 'height', 7000))).toHaveLength(5);
  }, 60000);
  it('דחייה דורשת סיבה, אינה בדיקה שעברה, ואינה מסתירה כשל שנמצא', async () => {
    load(proj('shed')); deferCheck('geometry', '  '); expect(state('geometry')).toBe('not-run'); deferCheck('geometry', 'אחרי סגירת מידות'); expect(st('geometry')).toMatchObject({ state: 'deferred', why: ['נדחתה: אחרי סגירת מידות'] }); undeferCheck('geometry'); expect(state('geometry')).toBe('not-run');
    load(clashing()); await runChecks(['geometry']); deferCheck('geometry', 'x'); expect(state('geometry')).toBe('fail'); expect(shownIssues(get()).some((i) => i.code === 'CLASH')).toBe(true);
  });
  it('הפעלה מבטלת דחייה, ודחייה של אנליזה אינה מסתירה תוצאה', async () => {
    load(proj('shed')); deferCheck('geometry', 'x'); deferCheck('analysis', 'y'); expect(state('analysis')).toBe('deferred'); await runChecks(['geometry']); expect(state('geometry')).toBe('pass'); expect(get().p.checks.defer.geometry).toBeUndefined();
    A.importForces(JSON.stringify(resultsFor(get().p))); await settled(); expect(state('analysis')).toBe('pass');
  });
  it('בדיקה שצריכה אנליזה: בלי מנוע אינה נרשמת, ונשארת טרם נבדקה', async () => {
    load(proj('shed')); expect(needs(['connections'], get().p, get().m)).toEqual(['analysis']); expect(needs(['geometry'], get().p, get().m)).toEqual([]); (globalThis as { location?: unknown }).location ??= { protocol: 'file:' };
    await runChecks(['connections', 'deflection']); expect([state('connections'), state('deflection'), state('analysis')]).toEqual(['not-run', 'not-run', 'not-run']); expect(get().p.checks.runs).toEqual({});
    const j = [...get().m.joints.values()].find((x) => x.family === 'base')!; A.setLoads(j.id, 'V', 10); await settled(); expect(needs(['connections'], get().p, get().m)).toEqual([]);
  });
  it('תיקון מתוך הרשימה מעדכן את הבדיקות שהיו בתוקף, ואינו מפעיל אחרות', async () => {
    load({ ...proj('shed'), elements: [{ id: 'L', role: 'beam', profile: 'HEB200', a: { x: 40000, y: 0, z: 0 }, b: { x: 60000, y: 0, z: 0 } }] }); await runChecks(['fabrication']); const i = shownIssues(get()).find((x) => x.code === 'LENGTH')!; fixAndCheck(i.fix!); await settled(); await new Promise((r) => setTimeout(r, 30));
    expect(shownIssues(get()).some((x) => x.code === 'LENGTH')).toBe(false); expect(state('fabrication')).toBe('partial'); expect(state('geometry')).toBe('not-run');
  });
  it('כשל חוזק מוצג אחרי בדיקת המחברים בלבד', async () => { load(proj('shed')); const j = [...get().m.joints.values()].find((x) => x.family === 'base')!; A.setLoads(j.id, 'V', 99999); await settled(); expect(shownIssues(get())).toEqual([]); await runChecks(['connections']); expect(state('connections')).toBe('fail'); expect(shownIssues(get()).some((i) => i.code === 'STRENGTH')).toBe(true); });
});

describe('רישום, אישור וקובץ', () => {
  it('הפעלה ודחייה אינן מבטלות אישור, ודחייה נרשמת בו', async () => {
    load(proj('shed')); deferCheck('fabrication', 'מחר'); await settled(); expect(releaseRefusals(get(), 'production')[0]!.code).toBe('OPEN_CHECKS'); commit((p) => closed(p)); await settled(); A.approve({ by: 'מתכנן', license: '', ref: 'חישוב' }); await settled(); expect(approvalOf(get().p)).not.toBeNull(); expect(get().p.approval!.open.map((o) => `${o.id}:${o.state}`)).toEqual(expect.arrayContaining(['fabrication:deferred', 'connections:not-run'])); expect(get().p.approval!.open.some((o) => o.id === 'geometry')).toBe(false); expect(state('geometry')).toBe('pass');
    await runChecks(['fabrication']); expect(approvalOf(get().p)).not.toBeNull(); expect(releaseRefusals(get(), 'production')).toEqual([]);
  });
  it('נשמר בקובץ ונשאר בתוקף אחרי פתיחה, ורישום פגום או מזויף אינו נחשב', async () => {
    forced(); await settled(); await runChecks(['geometry', 'connections', 'deflection', 'fabrication']); const t = JSON.stringify(get().p), b = ['geometry', 'connections', 'deflection', 'fabrication'].map((x) => state(x as CheckId)); load(parseProject(t)); expect(['geometry', 'connections', 'deflection', 'fabrication'].map((x) => state(x as CheckId))).toEqual(b); expect(b).not.toContain('stale');
    load({ ...clashing(), checks: { runs: { geometry: { key: 'x', at: '', state: 'pass' } }, defer: {} } }); expect(state('geometry')).toBe('stale');
    for (const x of [null, 5, { runs: 5 }, { runs: { geometry: null, abc: { key: 'a', at: '', state: 'pass' }, connections: { key: 1 } }, defer: { geometry: { why: ' ' }, x: null } }]) expect(parseChecks(x)).toEqual({ runs: {}, defer: {} });
  });
  it('גבול היסט שנחצה נכשל רק אחרי הפעלה', async () => { const p = proj('shed'); forced({ ...p, basis: withValues(p.basis, { driftLimit: 1500 }) }); await settled(); expect(state('deflection')).toBe('not-run'); expect(shownIssues(get())).toEqual([]); await runChecks(['deflection']); expect(state('deflection')).toBe('fail'); });
});
