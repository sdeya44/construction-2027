import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { fromLegacy, gaps, GROUPS, invalid, isChanged, itemOf, ITEMS, newBasis, note, parseBasis, problems, resolve, setValue, valueOf, type Item, type Value } from '../src/basis';
import { contentKey } from '../src/approval';
import { parseProject } from '../src/app/files';
import { derive } from '../src/connect/engine';
import { coverage } from '../src/checks/coverage';
import { parseForces } from '../src/connect/forces';
import { proj, resultsFor, withValues } from './results';

const other = (i: Item): Value => (typeof i.value === 'boolean' ? !i.value : i.options ? i.options.find((o) => o.v !== i.value)!.v : i.id === 'cpiS' ? -0.5 : i.value === i.max ? i.min! : typeof i.value === 'number' ? Math.min(i.max!, i.value + i.step!) : 300);

describe('קטלוג', () => {
  it('כל ערך מוגדר פעם אחת, בקבוצה קיימת, עם מקור, וערך ברירת המחדל תקין', () => {
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    for (const i of ITEMS) { expect(GROUPS.some((g) => g.id === i.group), i.id).toBe(true); expect(i.ref.length, i.id).toBeGreaterThan(3); if (i.value !== null) expect(invalid(i, i.value), i.id).toBeNull(); }
  });
  it('גבולות שקיעה: ערכי התחלה עם מקור רשום, ולא ערך תקני. φ, שאין לו מקור, נשאר חסר', () => { const d = resolve(newBasis()); expect(d.limits).toEqual({ drift: 150, beam: 200, purlin: 200, girt: 150, post: 150, part: 'total' }); expect(d.open.phi).toBeNull(); for (const i of ITEMS.filter((x) => x.id.endsWith('Limit'))) { expect(i.evidence).toBe('start'); expect(i.ref).toMatch(/הצרפתי.*Steel Buildings in Europe.*הנספח עצמו לא נקרא.*1225 לא היה זמין/); } });
  it('מקדמי הצירופים זהים לספרייה eurocodepy, כמו שכתוב בקטלוג', () => {
    // הועתק מ-data/action_factors.json. ההשוואה מול הקובץ עצמו ב-engine/tests
    expect(resolve(newBasis()).factors).toMatchObject({ Gsup: 1.35, Ginf: 1, Q: 1.5, psiW: 0.6, psiS: 0.5, rho: 1.25, cdir: 1, mu1: 0.8 });
  });
  it('ספי הבקרה שמוצגים הם הספים שבמנוע', () => {
    const s = readFileSync('engine/solve.py', 'utf8'), v = (id: string) => itemOf(id)!.value as number, n = (k: string) => Number(new RegExp(`'${k}': \\(([\\d.]+)`).exec(s)![1]);
    expect([n('N'), n('M'), n('d'), Number(/RESIDUAL = ([\d.]+)/.exec(s)![1])]).toEqual([v('dN'), v('dM'), v('dd'), v('residual')]);
  });
});

const FLOOR = ['floorG', 'floorQ', 'psiP'];
describe('הערכים מגיעים לחישוב רק מבסיס התכן', () => {
  it('בקוד העומסים והצירופים לא נשאר מקדם של תקן', () => {
    for (const f of ['engine/loads.py', 'engine/solve.py', 'src/analysis/contract.ts', 'src/analysis/model.ts', 'src/connect/forces.ts', 'src/checks/code.ts', 'src/checks/coverage.ts', 'src/model/defaults.ts', 'src/geometry/clash.ts', 'src/geometry/audit.ts']) {
      const code = readFileSync(f, 'utf8').replace(/"""[\s\S]*?"""/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)(\/\/|#).*$/gm, '').replace('1.5 מ"מ', '');
      for (const x of ['1\\.35', '1\\.5', 'GAMMA =', 'PSI0', 'PHI0', 'CPI =', 'MINOR =', '1 / 200', 'CLASH_TOL = 0']) if (!(f.endsWith('defaults.ts') && x === '1\\.5')) expect(new RegExp(`(?<![\\d.])${x}(?!\\d)`).test(code), `${f}: ${x}`).toBe(false);
    }
  });
  const p = proj('shed'), m = derive(p), key = (b: typeof p.basis) => buildAnalysisModel({ ...p, basis: b }, m).model.inputKey, k0 = key(p.basis), base = withValues(p.basis, { snow: 0.4 }), k1 = key(base), k0s = k1;
  it.each(ITEMS.filter((i) => i.only && !FLOOR.includes(i.id)).map((i) => [i.id, i] as const))('%s: מגיע רק למבנה פתוח או עם פתחים, ואינו פוסל אנליזה של מבנה סגור', (id, i) => {
    const off = Object.fromEntries(['L', 'R', 'F', 'B'].map((k) => [`S1/wall.${k}`, { on: false }])), hole = (kind: 'door' | 'opening') => ({ 'S1/wall.F': { openings: [{ id: 'a', kind, x: 1000, z: 0, w: 4000, h: 4000 }] } }), q = { ...p, surfaces: id === 'doors' ? hole('door') : id === 'leak' ? hole('opening') : off }, mq = derive(q), at = (b: typeof p.basis) => buildAnalysisModel({ ...q, basis: b }, mq).model.inputKey;
    const b0 = withValues(base, { phi: 0.2 }), b = withValues(b0, { [id]: id === 'doors' ? 'open' : id === 'phi' ? 1 : other(i) }); expect(at(b)).not.toBe(at(b0)); expect(key(b)).toBe(k1); expect(i.ref).toContain('EN 1991-1-4'); expect(gaps(b0).map((g) => g.id)).not.toContain(id);
  });
  it.each(FLOOR)('%s: מגיע רק למבנה עם רצפה', (id) => {
    const q = proj('building'), mq = derive(q), at = (b: typeof p.basis) => buildAnalysisModel({ ...q, basis: b }, mq).model.inputKey, b0 = withValues(base, { wind: false, snowOn: 'no' }), b = withValues(b0, { [id]: other(itemOf(id)!) });
    expect(at(b)).not.toBe(at(b0)); expect(key(b)).toBe(key(b0)); expect(gaps(b0).map((g) => g.id)).not.toContain(id);
  });
  it('ties: מגיע רק לגג שיש בו קווי קשירה', () => {
    const o = p.objects[0]!, q = { ...p, objects: [{ ...o, params: { ...o.params, lines: 2 } }] }, mq = derive(q), at = (b: typeof p.basis) => buildAnalysisModel({ ...q, basis: b }, mq).model.inputKey, b = withValues(base, { ties: 'yes' });
    expect(at(b)).not.toBe(at(base)); expect(key(b)).toBe(k1); expect(contentKey({ ...q, basis: b })).not.toBe(contentKey({ ...q, basis: base }));
  });
  it.each(ITEMS.filter((i) => !i.fixed && !i.only && i.id !== 'ties').map((i) => [i.id, i] as const))('%s: השינוי מגיע לחישוב, ופוסל רק את מה שתלוי בו', (id, i) => {
    const pile = id === 'swell' || id.startsWith('pile'), base = withValues(p.basis, { snow: 0.4, ...(pile ? { footKind: 'pile', baseKind: 'pinned' } : {}) }), k1 = pile ? buildAnalysisModel({ ...p, basis: base }, derive({ ...p, basis: base })).model.inputKey : k0s;
    const b = withValues(base, { [id]: id === 'snow' ? 0.6 : id === 'baseKind' ? 'pinned' : id === 'footKind' ? 'pile' : other(i) }), D = resolve(b), D0 = resolve(base);
    if (i.affects !== 'none') expect(D).not.toEqual(D0); const seen = i.group === 'ground' ? buildAnalysisModel({ ...p, basis: b }, derive({ ...p, basis: b })).model.inputKey : key(b); expect(seen !== k1).toBe(i.affects === 'analysis' || id === 'snowOn' && valueOf(b, id) === 'no');
    if (i.affects === 'joints') expect([D.gamma, D.fck, D.minor, D.foot, D.ground, D.pile]).not.toEqual([D0.gamma, D0.fck, D0.minor, D0.foot, D0.ground, D0.pile]); if (i.affects === 'thin') expect(D.thin).not.toEqual(D0.thin); if (i.affects === 'geometry') expect([D.clash, D.contact]).not.toEqual([D0.clash, D0.contact]);
    expect(contentKey({ ...p, basis: b })).not.toBe(contentKey({ ...p, basis: base }));
  });
  it('מקור והערה אינם פוסלים אנליזה', () => expect(key({ ...setValue(p.basis, 'vb', 30, 'ת"י 414, אזור ב', 'א', ''), annex: 'x' })).toBe(k0));
  it('שלג שהוגדר כלא חל אינו נכנס לחישוב', () => expect(resolve(withValues(base, { snowOn: 'no' })).actions.snow).toBe(0));
  it('סבולת ההתנגשות פועלת גם אחרי חישוב קודם של אותו מודל', () => {
    const q = { ...proj('shed'), elements: [{ id: 'x1', role: 'beam' as const, profile: 'HEB200', a: { x: 40000, y: 0, z: 3000 }, b: { x: 43000, y: 0, z: 3000 } }, { id: 'x2', role: 'beam' as const, profile: 'HEB200', a: { x: 40000, y: 198.8, z: 3000 }, b: { x: 43000, y: 198.8, z: 3000 } }] }, hit = (b: typeof p.basis) => derive({ ...q, basis: b }).issues.filter((i) => i.elementId === 'x1' && i.severity === 'error').length;
    expect(hit(q.basis)).toBeGreaterThan(0); expect(hit(withValues(q.basis, { clash: 1.5 }))).toBe(0); expect(hit(q.basis)).toBeGreaterThan(0);
  });
});

describe('תיעוד שינויים', () => {
  it('נרשמים הערך הקודם, החדש, המקור, מי ומתי. חזרה לברירת המחדל נרשמת גם היא', () => {
    let b = setValue(newBasis(), 'vb', 33, 'ת"י 414', 'דיא', '2026-12-24T10:00:00Z'); expect(b.log).toEqual([{ id: 'vb', from: 30, to: 33, source: 'ת"י 414', by: 'דיא', at: '2026-12-24T10:00:00Z' }]); expect(isChanged(b, itemOf('vb')!)).toBe(true);
    b = setValue(b, 'vb', null, '', 'דיא', '2026-12-24T11:00:00Z'); expect(b.set.vb).toBeUndefined(); expect(b.log.map((c) => [c.from, c.to])).toEqual([[30, 33], [33, 30]]);
  });
  it('הקלדה רצופה של אותו ערך היא שורה אחת', () => { let b = newBasis(); for (const v of [31, 32, 33]) b = setValue(b, 'vb', v, undefined, 'א', '2026-12-24T10:00:30Z'); expect(b.log.map((c) => [c.from, c.to])).toEqual([[30, 33]]); });
  it('מקור שנוסף אחרי השינוי נכנס לרישום שלו', () => { let b = setValue(newBasis(), 'M2', 1.35, undefined, 'א', ''); b = setValue(b, 'M2', 1.35, 'נספח', '', ''); b = setValue(b, 'M2', null, '', 'א', '2026-12-24T10:00:00Z'); expect(b.log.map((c) => c.source)).toEqual(['נספח', '']); });
  it('מקור נשמר גם לערך שלא שונה, ואינו נחשב שינוי', () => { const b = setValue(newBasis(), 'live', 0.5, 'ת"י 412', 'א', ''); expect(b.set.live).toEqual({ value: null, source: 'ת"י 412' }); expect(b.log).toEqual([]); expect(isChanged(b, itemOf('live')!)).toBe(false); });
  it('דוח המחבר אומר איזה מקדם שונה ולפי מה', () => { expect(note(newBasis())).toContain('ערכים מומלצים'); expect(note(withValues(newBasis(), { M2: 1.3 }, 'נספח X'))).toMatch(/γM2=1\.3 \(נספח X\)/); });
  it('ערך תקני בלי מקור, ערך זר, ערך קבוע ולחץ פנימי הפוך נעצרים', () => {
    const b = newBasis(), one = (set: object) => problems({ ...b, set: set as typeof b.set }).length; expect(one({ Q: { value: 1.4, source: '' } })).toBe(1); expect(one({ Q: { value: 1.4, source: 'נספח' } })).toBe(0); expect(one({ abc: { value: 1, source: '' } })).toBe(1); expect(one({ dN: { value: 50, source: 'x' } })).toBe(1); expect(one({ cpiP: { value: -0.5, source: 'x' } })).toBe(1); expect(one({ vb: { value: 'a', source: '' } })).toBe(1);
    expect(problems(withValues(b, { roofS: 5000 }, ''))).toEqual(['גג: קשיחות גזירה של החיפוי נקבע בלי לציין מקור']); expect(problems(withValues(b, { roofS: 5000 }))).toEqual([]);
    expect(() => setValue(b, 'dN', 5, '', '', '')).toThrow(); expect(() => setValue(b, 'vb', 500, '', '', '')).toThrow(/מחוץ לתחום/);
  });
});

describe('קובץ', () => {
  it('נשמר ונקרא ללא שינוי, ותוכן פגום אינו מפיל את הקריאה', () => {
    const p = { ...proj('shed'), basis: withValues(newBasis(), { vb: 33, M2: 1.3, wind: false }) }; expect(parseProject(JSON.stringify(p)).basis).toEqual(p.basis);
    for (const x of [null, 5, [], { set: 5, log: 'x' }, { set: { vb: null, dead: { value: {} } } }]) expect(problems(parseBasis(x))).toEqual([]);
  });
  it('קובץ מלפני מרכז ההגדרות: העומסים, המקדמים והבטון עוברים, והמפתחות הישנים נעלמים', () => {
    const { basis: _, ...p } = proj('shed'), q = parseProject(JSON.stringify({ ...p, actions: { source: 'ת"י 414', dead: 0.12, live: 0.75, snow: 0, wind: true, vb: 33, terrain: 'III' }, settings: { ...p.settings, fck: 30, code: { edition: 'x', annex: 'נספח', gamma: { M0: 1, M1: 1, M2: 1.3, M5: 1, c: 1.5 } } } }));
    expect(resolve(q.basis)).toMatchObject({ actions: { dead: 0.12, live: 0.75, vb: 33, terrain: 'III' }, gamma: { M2: 1.3 }, fck: 30 }); expect(problems(q.basis)).toEqual([]); expect(q.basis.set.dead).toEqual({ value: null, source: 'ת"י 414' }); expect(q).not.toHaveProperty('actions'); expect(q.settings).not.toHaveProperty('code'); expect(fromLegacy(undefined, undefined)).toEqual(newBasis());
  });
});

describe('מה עוד לא הוכרע', () => {
  const g = (b = newBasis()) => Object.fromEntries(gaps(b).map((x) => [x.id, x.kind]));
  it('פרויקט חדש: ערכי ההתחלה, הגבולות והפעולות רשומים כפתוחים. ערך תקני אינו פער', () => expect(g()).toEqual({ snowOn: 'decide', seismic: 'decide', temperature: 'decide', cranes: 'decide', floors: 'decide', dead: 'site', live: 'site', vb: 'site', terrain: 'site', fck: 'site', footL: 'site', footW: 'site', footH: 'site', soilC: 'site', footTie: 'site', baseKind: 'site', footKind: 'site', ...Object.fromEntries(['D', 'L', 'N', 'B', 'A', 'S', 'Fc', 'Ft', 'Fh', 'K1', 'K2', 'Y'].map((k) => [`pile${k}`, 'site'])), swell: 'site', driftLimit: 'site', beamLimit: 'site', purlinLimit: 'site', girtLimit: 'site', postLimit: 'site', sheetT: 'site', sheetH: 'site', sheetP: 'site', sheetE: 'site', sheetA: 'site' }));
  it('מקור סוגר ערך התחלה, "לא חל" דורש נימוק, ו"חל" שאינו מחושב נשאר פתוח', () => {
    expect(g(setValue(newBasis(), 'live', 0.5, 'ת"י 412', '', ''))).not.toHaveProperty('live'); expect(g(withValues(newBasis(), { cranes: 'no' }, '')).cranes).toBe('reason'); expect(g(withValues(newBasis(), { cranes: 'no' }))).not.toHaveProperty('cranes'); expect(g(withValues(newBasis(), { seismic: 'yes' })).seismic).toBe('uncovered');
    const s = withValues(newBasis(), { snowOn: 'yes' }); expect(g(s)).toMatchObject({ snow: 'value' }); expect(g(withValues(s, { snow: 0.3 }))).not.toHaveProperty('snow'); const w = g(withValues(newBasis(), { wind: false }, '')); expect(w.wind).toBe('reason'); expect(w).not.toHaveProperty('vb');
  });
  it('גבול היסט: גבול שלא אושר נשאר פתוח, חריגה נכשלת וחוסמת ייצור, והאנליזה נשארת בתוקף', () => {
    const p = proj('shed'), q = { ...p, forces: { ...parseForces(JSON.stringify(resultsFor(p))), at: '' } }, env = { issues: [] } as unknown as Parameters<typeof coverage>[1], at = (lim: number | null) => { const m = derive({ ...q, basis: lim ? withValues(q.basis, { driftLimit: lim }) : q.basis }); return [m.forces.state, coverage(m, env).find((c) => c.id === 'deflection')!.state, m.issues.filter((i) => i.code === 'SERVICE').length]; };
    expect(at(null)).toEqual(['complete', 'partial', 0]); expect(at(500)).toEqual(['complete', 'partial', 0]); expect(at(1500)).toEqual(['complete', 'fail', 1]);
  });
});
