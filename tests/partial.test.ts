import { describe, expect, it } from 'vitest';
import * as A from '../src/app/actions';
import { analysisInput } from '../src/app/analysis';
import { parseProject } from '../src/app/files';
import { steps } from '../src/app/steps';
import { get, load, releaseRefusals } from '../src/app/store';
import { coverage } from '../src/checks/coverage';
import { groupsOf, suggest } from '../src/checks/sizing';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import { buildEnvelope } from '../src/envelope';
import type { Project } from '../src/model/types';
import { proj, resultsFor } from './results';

const idle = async () => { while (get().busy) await new Promise((r) => setTimeout(r, 5)); };
const p = proj('shed'), R = resultsFor(p), BAD = R.report!.combos.find((c) => c.kind === 'uls')!.id, RAF = 'S1/F2.RL0', WHY = 'העומס גבוה מעומס הקריסה';
/** הרצה שבה צירוף אחד נכשל בגלל קריסה של קורת גג, במבנה שהמנוע מחזיר */
const lost = () => ({ ...R, ends: R.ends.filter((e) => e.combo !== BAD), members: Object.fromEntries(Object.entries(R.members).map(([k, v]) => [k, { x: v.x, f: Object.fromEntries(Object.entries(v.f).filter(([c]) => c !== BAD)) }])), defl: {}, report: { ...R.report!, status: 'failed', reasons: ['1 לא הושלם'], combos: R.report!.combos.map((c) => (c.id === BAD ? { ...c, ok: false, why: WHY, member: RAF } : c)) } });
const withIt = (f: object): Project => ({ ...p, forces: { ...parseForces(JSON.stringify(f)), at: '' } });

describe('צירוף אחד נכשל', () => {
  const q = withIt(lost()), m = derive(q);
  it('שאר הכוחות בשימוש, והתוצאה חלקית ואומרת כמה חסר', () => {
    expect(m.forcesValid).toBe(true); expect(m.forces.state).toBe('partial'); expect(m.forces.reasons.join()).toContain(`1 מתוך ${R.report!.combos.length} צירופים לא הושלמו`); expect(m.forces.reasons.join()).not.toContain('לאורך');
    expect([...m.joints.values()].filter((j) => j.report).length).toBeGreaterThan(100); expect(m.memberReports.size).toBeGreaterThan(50);
  });
  it('האלמנט שקרס מסומן ככשל, הבדיקה נכשלת וייצור חסום', async () => {
    const i = m.issues.find((x) => x.code === 'MEMBER' && x.elementId === RAF)!; expect(i.message).toContain('קורס באנליזה'); expect(i.detail).toContain(WHY);
    const c = coverage(m, buildEnvelope(q, m.surfaces)); expect(c.find((x) => x.id === 'members')!.state).toBe('fail'); expect(c.find((x) => x.id === 'analysis')!.state).toBe('partial');
    load(p); A.importForces(JSON.stringify(lost())); await idle(); expect(releaseRefusals(get(), 'production').length).toBeGreaterThan(0); expect(steps(get()).next!.text).toContain('1 צירופים לא הושלמו'); expect(derive(parseProject(JSON.stringify(get().p))).forces.state).toBe('partial');
  });
  it('הצעת פרופילים: מה שקרס גדל, ושום פרופיל אינו קטן', () => {
    const g = groupsOf(q, m).find((x) => x.members.includes(RAF))!; expect(g).toMatchObject({ state: 'fail', why: 'קריסה באנליזה' });
    const l = [...suggest(q, m, 0.9)], r = l.find((x) => x.id === g.id)!; expect(r.to).toBe('IPE360'); expect(l.filter((x) => x.to).every((x) => x.kg > 0)).toBe(true);
  }, 60000);
  it('דוח שסותר את הכוחות, או פער בין המנועים, אינו נקלט', () => {
    expect(() => parseForces(JSON.stringify({ ...lost(), ends: R.ends }))).toThrow('לא הושלם'); expect(() => parseForces(JSON.stringify({ ...lost(), report: { ...lost().report, status: 'mismatch' } }))).toThrow('לא הושלמה'); expect(() => parseForces(JSON.stringify({ ...lost(), ends: [] }))).toThrow('לא הושלמה');
  });
});

describe('בדיקה מקדימה', () => {
  const shed = (x: object): Project => { const s = proj('shed'), o = s.objects[0]!; return { ...s, objects: [{ ...o, params: { ...o.params, ...x } }] }; }, blocks = () => analysisInput(get().p, get().m).blocks;
  it('חיפוי בלי פטות: חסימה אחת, וכל אחד מהתיקונים פותר אותה', async () => {
    load(shed({ girts: false })); await idle(); const b = blocks(); expect(b).toHaveLength(1); expect(b[0]!.list).toHaveLength(4); expect(b[0]!.fixes.map((f) => f.label)).toEqual(['החזרת פטות הקיר', 'הסרת החיפוי מהקירות']);
    b[0]!.fixes[0]!.run(); await idle(); expect(blocks()).toEqual([]);
    load(shed({ girts: false })); await idle(); blocks()[0]!.fixes[1]!.run(); await idle(); expect(blocks().every((x) => x.text.includes('φ'))).toBe(true);
  });
  it('חזית בלי עמודים', async () => { load(shed({ gable: false })); await idle(); const b = blocks(); expect(b).toHaveLength(1); b[0]!.fixes.find((f) => f.label.includes('עמודי החזית'))!.run(); await idle(); expect(blocks()).toEqual([]); });
  it('מחברים בלי הגדרת קשיחות: מגיעים למחבר עצמו', async () => { load(proj('truss')); A.setParam('S1', 'tie', 'SHS100x4'); await idle(); const b = blocks().find((x) => x.text.includes('בלי הגדרה'))!; b.fixes[0]!.run(); expect(get().m.joints.get(get().ui.jointId!)!.fixity).toBeNull(); });
  it('לכל בעיה יש שורה, גם כשאין תיקון מוכן', async () => { load(proj('building')); await idle(); const i = analysisInput(get().p, get().m); expect(i.problems.length).toBeGreaterThan(0); expect(i.blocks.length).toBeGreaterThan(0); });
});
