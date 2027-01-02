import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { makeApproval } from '../src/approval';
import { parseProject } from '../src/app/files';
import { coverage } from '../src/checks/coverage';
import { derive } from '../src/connect/engine';
import { productionZip } from '../src/drawing/set';
import { buildEnvelope } from '../src/envelope';
import { externalState, makeExternal, openChecks, type NewExternal } from '../src/external';
import type { Project } from '../src/model/types';
import { openRelease, refusals } from '../src/release';
import { closed, DOC, proj } from './results';

const doc = (x: Partial<NewExternal>): NewExternal => ({ group: false, checks: [], items: [], combos: 'U33', clause: '6.2.7.2', edition: 'EN 1993-1-8:2005', by: 'מתכנן', license: '123', ref: 'דף 4', file: DOC, ...x });
const why = (p: Project) => { const m = derive(p); return refusals({ kind: 'production', p, m, env: buildEnvelope(p, m.surfaces), current: () => p }).map((r) => r.code); };
const sign = (p: Project): Project => ({ ...p, approval: makeApproval(p, { by: 'מתכנן', license: '', ref: 'x' }, []) });

describe('ממצא ביקורת F-07: אין שחרור לייצור עם בדיקה פתוחה', () => {
  it('השחזור: אישור בלבד, בלי אנליזה בכלל, פתח ייצור. עכשיו נדחה', () => { const p = sign(proj('shed')); expect(why(p)).toEqual(['OPEN_CHECKS']); });
  it('עם מסמך לכל בדיקה פתוחה, ואחריו אישור: אפשר, והמסמך בתוך החבילה', async () => {
    const p = sign(closed(proj('shed'))); expect(why(p)).toEqual([]); const m = derive(p), r = openRelease({ kind: 'production', p, m, env: buildEnvelope(p, m.surfaces), current: () => p });
    const z = unzipSync(await productionZip(r, { drawings: false, plates: false, profiles: false, nest: false, gutters: false, lists: false, ifc: false })); expect(strFromU8(z['00-external-calculations/X1-calc.pdf']!)).toBe('%PDF');
  });
  it('מסמך שסוגר רק חלק: האחרות נשארות פתוחות', () => { const p = proj('shed'), m = derive(p), x = makeExternal(p, m, doc({ group: true, checks: ['connections'] })), q = { ...p, external: [x] }, c = coverage(m, buildEnvelope(p, m.surfaces)), left = openChecks(q, m, c).map((k) => k.id); expect(left).not.toContain('connections'); expect(left).toContain('members'); });
  it('שינוי בקלט, בעומס או במהדורה מבטל את המסמך ואת האישור', () => {
    const p = sign(closed(proj('shed'))); for (const q of [{ ...p, settings: { ...p.settings, steel: 'S355' as const } }, { ...p, objects: [{ ...p.objects[0]!, params: { ...p.objects[0]!.params, height: 6500 } }] }, { ...p, revision: { ...p.revision, current: 'B' } }]) expect(why(q)).toEqual(['OPEN_CHECKS']);
  });
});

describe('מחבר שהתוכנה פסלה, וחישוב חיצוני סוגר אותו', () => {
  const p0 = proj('shed'), id = [...derive(p0).joints.values()].find((j) => j.family === 'base')!.id, p: Project = { ...p0, loads: { [id]: { V: 99999 } } }, m = derive(p);
  it('בלי חישוב: כשל חוסם. מסמך כללי אינו סוגר כשל', () => { expect(m.issues.find((i) => i.jointId === id && i.code === 'STRENGTH')!.severity).toBe('error'); const q = { ...p, external: [makeExternal(p, m, doc({ group: true, checks: ['connections'] }))] }; expect(why(q)).toEqual(['RELEASE_BLOCKED']); });
  const q: Project = { ...p, external: [makeExternal(p, m, doc({ items: [id] }))] };
  it('עם חישוב לפריט: אזהרה עם שם המסמך, והניצול נשאר מוצג', () => { const d = derive(q), i = d.issues.find((x) => x.jointId === id && x.code === 'EXTERNAL')!; expect(i.severity).toBe('warning'); expect(i.message).toMatch(/נסגר בחישוב חיצוני X1: דף 4, מתכנן/); expect(d.joints.get(id)!.report!.status).toBe('fail'); expect(coverage(d, buildEnvelope(q, d.surfaces)).find((c) => c.id === 'connections')!.why.join()).toMatch(/1 נסגרו בחישוב חיצוני/); });
  it('כוח אחר, פרט אחר או פלדה אחרת מבטלים. שינוי במחבר אחר לא', () => {
    const st = (x: Project) => externalState(x, derive(x), x.external[0]!); expect(st(q)).toBe('valid'); expect(st({ ...q, loads: { [id]: { V: 99998 } } })).toBe('changed'); expect(st({ ...q, joints: { [id]: { type: 'basePlate', params: { t: 40 } } } })).toBe('changed'); expect(st({ ...q, settings: { ...q.settings, steel: 'S355' } })).toBe('changed'); expect(derive({ ...q, loads: { [id]: { V: 99998 } } }).issues.find((x) => x.jointId === id && x.code === 'STRENGTH')!.severity).toBe('error');
    const other = [...derive(p0).joints.values()].filter((j) => j.family === 'base')[1]!.id; expect(st({ ...q, loads: { ...q.loads, [other]: { V: 5 } } })).toBe('valid'); expect(st({ ...q, objects: [] })).toBe('gone');
  });
  it('חסר פרט חובה: נדחה. נשמר בקובץ, ורישום פגום נזרק', () => {
    for (const k of ['by', 'clause', 'edition', 'combos', 'ref'] as const) expect(() => makeExternal(p, m, doc({ items: [id], [k]: ' ' }))).toThrow(/חסר/); expect(() => makeExternal(p, m, doc({ items: [id], file: { ...DOC, size: 0 } }))).toThrow(/קובץ/); expect(() => makeExternal(p, m, doc({}))).toThrow(/סוגר/);
    expect(parseProject(JSON.stringify(q)).external).toEqual(q.external); expect(parseProject(JSON.stringify({ ...q, external: [{ id: 'X1' }, null, 5] })).external).toEqual([]);
  });
});
