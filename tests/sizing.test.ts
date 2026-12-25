import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/app/files';
import { runSize } from '../src/checks/sizeJob';
import { applySizes, fit, groupsOf, series, suggest, type Suggestion } from '../src/checks/sizing';
import { allElems, derive } from '../src/connect/engine';
import { massPerMeter, getProfile } from '../src/profiles/library';
import type { Project } from '../src/model/types';

/* סככה 5×5 עם כוחות אמיתיים מהמנוע */
const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8')), m = derive(p), by = (l: Suggestion[], k: string) => l.find((x) => x.id.endsWith(`.${k}`))!, w = (n: string) => massPerMeter(getProfile(n), 7850);
/** אותם כוחות על חתך אחר: כל הדוח המלא מחושב מחדש */
const real = (q: Project, ids: string[]) => { const f = { ...p.forces!, modelKey: derive({ ...q, forces: null }).analysisKey, inputKey: undefined } as NonNullable<Project['forces']>, r = derive({ ...q, forces: f }); expect(r.forcesValid).toBe(true); return Math.max(...ids.map((i) => r.memberReports.get(i)!.util)); };
describe('הצעת פרופילים', () => {
  it('הקבוצות לפי המקום שבו נקבע הפרופיל, גם כששני פרמטרים באותו פרופיל', () => {
    const g = groupsOf(p, m); expect(g.map((x) => x.id.split('.')[1]).sort()).toEqual(['brace', 'column', 'eave', 'purlin', 'rafter', 'strut']);
    const eave = g.find((x) => x.id.endsWith('.eave'))!, strut = g.find((x) => x.id.endsWith('.strut'))!; expect(eave.profile).toBe(strut.profile); expect(eave.members.some((x) => strut.members.includes(x))).toBe(false);
    expect(new Set(g.flatMap((x) => x.members)).size).toBe(m.memberReports.size);
  });
  it('הסדרה ממוינת מהקל לכבד, באותה משפחה', () => { const l = series('IPE220'); expect(l.every((x) => x.startsWith('IPE'))).toBe(true); expect(l.map(w)).toEqual([...l.map(w)].sort((a, b) => a - b)); });
  it('כל הצעה קלה או עומדת, והניצול שלה זהה לחישוב המלא על החתך החדש', () => {
    const l = [...suggest(p, m, 0.9)], go = l.filter((x) => x.to); expect(go.length).toBeGreaterThan(0);
    for (const x of go) { expect(x.toState).toBe('ok'); if (x.state === 'ok') expect(w(x.to!)).toBeLessThan(w(x.profile)); const u = real(applySizes(p, [x]), x.members); expect(u).toBeLessThanOrEqual(x.toUtil + 1e-6); if (!/שקיעה|היסט/.test(x.note)) expect(u).toBeCloseTo(x.toUtil, 3); }
  }, 120000);
  it('פרופיל קל שהברך אינה נכנסת בו אינו מוצע', () => {
    const l = [...suggest(p, m, 0.9)].map((x): Suggestion => (x.id.endsWith('.rafter') ? { ...x, to: 'IPE160', toUtil: 0.9, toState: 'ok', kg: -100 } : { ...x, to: null })), bad = derive({ ...applySizes(p, l), forces: null }); expect(bad.issues.some((i) => i.code === 'FIXITY')).toBe(true);
    const n = by(fit(p, m, l, (q) => derive(q)), 'rafter'); expect(n.to === null || derive({ ...applySizes(p, [n]), forces: null }).issues.every((i) => i.code !== 'FIXITY')).toBe(true); expect(n.to).not.toBe('IPE160');
  }, 120000);
  it('בסבב חוזר לא מקטינים, ומה שעומד נשאר', () => { expect([...suggest(p, m, 0.9, true)].every((x) => x.to === null)).toBe(true); });
  it('בלי כוחות תקפים אין הצעה, וההחלה נוגעת רק בפרמטר', () => {
    expect([...suggest({ ...p, forces: null }, derive({ ...p, forces: null }), 0.9)]).toEqual([]); const g = groupsOf(p, m).find((x) => x.id.endsWith('.strut'))!, q = applySizes(p, [{ ...g, to: 'HEA120', toUtil: 0, toState: 'ok', kg: 0, note: '' }]);
    expect(allElems(q).filter((e) => e.profile === 'HEA120').map((e) => e.id).sort()).toEqual([...g.members].sort()); expect(derive({ ...q }).forcesValid).toBe(false);
  });
  it('המשימה לתהליכון מקבלת ומחזירה נתונים בלבד', () => { const l = [...runSize(structuredClone({ p, target: 0.9, up: false, catalog: null }))]; expect(structuredClone(l)).toEqual(l); const end = l.at(-1)!; expect('list' in end && end.list.length).toBe(6); }, 120000);
});
