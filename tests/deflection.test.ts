import { describe, expect, it } from 'vitest';
import { buildAnalysisModel, type AnalysisModel } from '../src/analysis/model';
import { matchForces } from '../src/analysis/contract';
import { unspanned } from '../src/analysis/spans';
import { itemOf, setValue, type Value } from '../src/basis';
import { coverage } from '../src/checks/coverage';
import { memberSag, ratio } from '../src/checks/service';
import { derive } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import type { Project, Sag } from '../src/model/types';
import { proj, resultsOf, withValues } from './results';

const p = proj('shed'), m = derive(p), M = buildAnalysisModel(p, m).model, env = { issues: [] } as unknown as Parameters<typeof coverage>[1];
const full = (B: AnalysisModel, f: (s: Sag, id: string) => void = () => {}) => { const R = resultsOf(B); for (const [k, s] of Object.entries(R.defl)) f(s, k); return R; };
const at = (R: ReturnType<typeof full>, v: Record<string, Value> = {}, q: Project = p) => { const d = derive({ ...q, basis: withValues(q.basis, v), forces: { ...parseForces(JSON.stringify(R)), at: '' } }); return { d, c: coverage(d, env).find((x) => x.id === 'deflection')!, bad: d.issues.filter((i) => i.code === 'SERVICE') }; };

describe('מפתחים לשקיעה', () => {
  const of = (B: AnalysisModel, k: string) => B.spans.filter((s) => s.members.includes(k));
  it('קורת גג: מעמוד לעמוד דרך הרכס. בחזית העמודים תומכים', () => {
    const mid = of(M, 'S1/F2.RL0'); expect(mid).toHaveLength(1); expect(mid[0]).toMatchObject({ role: 'rafter', tip: null }); expect(mid[0]!.members.sort()).toEqual(['S1/F2.RL0', 'S1/F2.RR0']); expect(mid[0]!.L).toBeCloseTo(18000, 0);
    const gable = M.spans.filter((s) => s.members.some((k) => k.startsWith('S1/F0.R'))); expect(gable.length).toBe(3); for (const s of gable) expect(s.L).toBeLessThan(6100);
  });
  it('פטה: בין מסגרת למסגרת. כל אלמנט אופקי נמדד, פעם אחת בכל נקודה', () => {
    const pur = M.spans.filter((s) => s.role === 'purlin'); for (const s of pur) expect(s.L).toBeCloseTo(6000, -2); const el = M.spans.flatMap((s) => s.els.map((e) => e.id)); expect(new Set(el).size).toBe(el.length);
    expect(new Set(el)).toEqual(new Set(M.elements.filter((e) => ['rafter', 'beam', 'purlin', 'girt', 'column'].includes(e.role)).map((e) => e.id))); expect(new Set(M.spans.map((s) => s.id)).size).toBe(M.spans.length);
  });
  it('גגון: שני זיזים מהעמוד, כל אחד עד הקצה החופשי', () => { const q = proj('canopy'), l = buildAnalysisModel(q, derive(q)).model.spans.filter((s) => s.role === 'rafter' && s.members[0] === 'S1/R1'); expect(l.map((s) => [s.tip, Math.round(s.L / 100)])).toEqual([['a', 10], ['b', 50]]); });
  it('רשימת המפתחים אינה חלק מחתימת הקלט, ולכן תוצאות קודמות נשארות בתוקף', () => { const R = resultsOf(M) as Partial<ReturnType<typeof resultsOf>>; delete R.defl; const x = at(R as ReturnType<typeof full>); expect(x.d.forces.state).toBe('complete'); expect(x.c.state).toBe('partial'); expect(x.c.why.join()).toMatch(/השקיעות לא נמדדו/); });
  it('עמוד ועמוד חזית: מפתח אחד מהבסיס עד הראש, וקורה שנתמכת בו אינה מחלקת אותו', () => { const c = M.spans.filter((s) => s.role === 'column'); expect(c).toHaveLength(14); for (const s of c) { expect(s.tip).toBeNull(); expect(s.L).toBeCloseTo(M.columns.find((x) => x.member === s.members[0])!.height, 0); } });
  it('עמוד עם חיבור המשך נמדד עד הראש, ולא עד החיבור', () => {
    const q = { ...p, splices: { 'S1/F1.C0': [2500] } }, d = derive(q), B = buildAnalysisModel(q, d).model, c = B.spans.filter((s) => s.role === 'column' && s.members[0]!.startsWith('S1/F1.C0')); expect(c).toHaveLength(1); expect(c[0]!.members).toHaveLength(2); expect(c[0]!.L).toBeCloseTo(of(M, 'S1/F1.C0')[0]!.L, 0);
  });
  it('אלמנט שלא זוהתה לו תמיכה אינו נעלם: הוא נספר כחסר', () => { const none = { ...M, spans: M.spans.filter((s) => !s.members.includes('S1/E0.0')) }; expect(unspanned(M)).toEqual([]); expect(unspanned(none)).toEqual(['S1/E0.0']); expect(matchForces(parseForces(JSON.stringify(resultsOf(M))), { model: none, problems: [], notes: [] }, new Map([...m.joints].map(([k, j]) => [k, [j.site.sec.id, ...(j.site.sec2 ? [j.site.sec2.id] : [])]]))).sag).toEqual({ lost: 1, of: M.spans.length }); });
});

describe('גבולות שקיעה', () => {
  const raf = 'S1/F2.RL0', wide = { beamLimit: 190, purlinLimit: 100 }, R = full(M, (s, id) => { s.v = [s.members.includes(raf) ? -90 : -1, 'S1', 5]; s.r = [s.role === 'purlin' && id.startsWith('S1/PL0.0.') ? 40 : s.members.includes(raf) ? 90 : 1, 'S2', 5]; s.vv = [s.members.includes(raf) ? -60 : -1, 'S1', 5]; });
  it('ערכי ההתחלה: כתוב שהם לא אושרו, עד שנרשם מקור', () => {
    const x = at(full(M)); expect(x.c.state).toBe('partial'); expect(x.c.why.join('\n')).toMatch(/לא אושרו לפרויקט: היסט ראש עמוד, שקיעת קורה, שקיעת פטת גג, שקיעת פטת קיר, כיפוף עמוד/);
    let b = p.basis; for (const k of ['driftLimit', 'beamLimit', 'purlinLimit', 'girtLimit', 'postLimit']) b = setValue(b, k, itemOf(k)!.value, 'סוכם עם הלקוח', '', ''); expect(at(full(M), {}, { ...p, basis: b }).c.why.join()).not.toMatch(/לא אושרו/);
  });
  it('חריגה נכשלת וחוסמת ייצור, עם האלמנט, הערך והצירוף', () => {
    const x = at(R, { ...wide, beamLimit: 250 }); expect(x.c.state).toBe('fail'); expect(x.c.why.join('\n')).toMatch(/קורה: L\/200/); expect(x.c.why.join('\n')).toMatch(/פטת גג: L\/150/); expect(x.bad).toHaveLength(1); expect(x.bad[0]!.message).toMatch(/קורת גג IPE330.*L\/200.*L\/250.*S1/); expect(x.bad[0]!.severity).toBe('error'); expect([raf, 'S1/F2.RR0']).toContain(x.bad[0]!.elementId);
    expect(at(R, wide).bad).toEqual([]); expect(at(R, { ...wide, purlinLimit: 200 }).c.state).toBe('fail');
  });
  it('עמידה בכל הגבולות נשארת חלקית, עם מה שלא נבדק', () => { const x = at(R, wide); expect(x.c.state).toBe('partial'); expect(x.c.why.join()).toMatch(/לא נבדקו גמישות המחברים/); expect(x.c.why.join()).toMatch(/דקות דופן חושבו לפי החתך המלא/); });
  it('עמוד: ההיסט שלו מול גבול ההיסט, הכיפוף מול גבול משלו', () => {
    const post = 'S1/G0.C0', Q = full(M, (s) => { if (s.members[0] === post) { s.top = [100, 'S7', s.L]; s.r = [60, 'S8', 3000]; } }), L0 = M.spans.find((s) => s.members[0] === post)!.L, x = at(Q); expect(x.d.drift).toBeCloseTo(100 / L0, 6);
    expect(x.bad.map((i) => i.elementId)).toEqual([post, post]); expect(x.bad.map((i) => i.message).join('\n')).toMatch(/היסט ראש עמוד H\/.*[^]*כיפוף L\//); expect(at(Q, { driftLimit: 50, postLimit: 80 }).bad).toEqual([]);
  });
  it('פטת קיר מול הגבול שלה ולא של פטת גג', () => { const Q = full(M, (s) => { if (s.role === 'girt') s.r = [35, 'S3', 3000]; }); expect(at(Q).bad).toEqual([]); const b = at(Q, { girtLimit: 200 }).bad; expect(b).toHaveLength(1); expect(b[0]!.message).toMatch(/פטת קיר C150.*חורגים גם 43 אלמנטים דומים/); });
  it('קורה שהשקול האופקי שלה עובר את הגבול: לא כשל ולא שתיקה', () => { const Q = full(M, (s) => { if (s.members[0] === 'S1/E0.0') s.r = [34, 'S18', 3000]; }), x = at(Q); expect(x.bad).toEqual([]); expect(x.c.why.join()).toMatch(/ב-1 קורות השקול עם התזוזה האופקית/); });
  it('על איזה חלק מהעומס חל הגבול: החלטה מפורשת', () => { expect(at(R, { ...wide, beamLimit: 250, sagPart: 'variable' }).bad).toEqual([]); expect(at(R, { ...wide, beamLimit: 320, sagPart: 'variable' }).bad[0]!.message).toMatch(/עומס משתנה בלבד/); });
  it('שלג יחד עם רוח: רשום שלא נבדק', () => { const s = { ...p, basis: withValues(p.basis, { snow: 0.5, snowOn: 'yes' }) }; expect(at(full(buildAnalysisModel(s, derive(s)).model), {}, s).c.why.join()).toMatch(/שלג יחד עם רוח/); });
  it('מפתח חסר בתוצאה: כתוב כמה חסרים', () => { const Q = full(M); delete Q.defl[Object.keys(Q.defl)[3]!]; expect(at(Q).c.why.join()).toMatch(/חסרה שקיעה ב-1 מתוך/); });
  it('שורה פגומה נדחית', () => { for (const k of ['v', 'top'] as const) { const Q = full(M); (Object.values(Q.defl).find((s) => s[k])![k] as unknown[])[0] = null; expect(() => at(Q)).toThrow(/שקיעה/); } });
  it('לאלמנט אחד מוצג המפתח החמור שלו', () => { const x = at(R); expect(ratio(memberSag(x.d, raf)[0]!, 'total')).toBeCloseTo(90 / M.spans.find((s) => s.members.includes(raf))!.L, 6); expect(memberSag(x.d, 'S1/F2.C0')[0]!.top).toBeDefined(); });
});
