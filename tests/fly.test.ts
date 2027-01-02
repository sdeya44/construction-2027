import { describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { withParam } from '../src/app/actions';
import { makeApproval } from '../src/approval';
import { strengthen } from '../src/connect/design';
import { angleStrut } from '../src/checks/member/fly';
import { derive, type Model } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import { buildEnvelope } from '../src/envelope';
import { computeBom, cutPlans } from '../src/fab/bom';
import { profileFiles } from '../src/fab/cutfiles';
import { projectToIfc } from '../src/fab/ifc';
import { computeFabrication } from '../src/fab/marks';
import { nestParts } from '../src/fab/nesting';
import { erectionSequence } from '../src/fab/sequence';
import { sheetSet } from '../src/drawing/set';
import type { Project } from '../src/model/types';
import { openRelease } from '../src/release';
import { buildStructure } from '../src/structures';
import { closed, proj, resultsFor } from './results';

const shed = (params: object = {}, f: Partial<Project> = {}): Project => { const p = proj('shed', f); p.objects[0] = { ...p.objects[0]!, params: { ...p.objects[0]!.params, ...params } }; return p; };
const bad = (m: Model) => m.issues.filter((i) => i.severity === 'error').map((i) => `${i.elementId} ${i.message}`), flies = (m: Model) => m.elems.filter((e) => e.role === 'fly');
type Q = Partial<Record<'N' | 'My', number>>;
/** כוחות ידועים לאורך אלמנט אחד בצירוף אחד */
const forced = (p: Project, id: string, st: (x: number, L: number) => Q): Project => {
  const r = resultsFor(p), M = buildAnalysisModel(p, derive(p)).model, l = M.elements.filter((e) => e.member === id), L = l[l.length - 1]!.x1, x = Array.from({ length: 41 }, (_, i) => (i * L) / 40), c = M.combos![0]!.id;
  for (const k of Object.keys(r.members)) for (const n of Object.keys(r.members[k]!.f)) r.members[k]!.f[n]!.fill(0); for (const e of r.ends) e.Vz = 0;
  r.members[id] = { x, f: Object.fromEntries(Object.keys(r.members[id]!.f).map((k) => [k, x.flatMap((q) => { const v = k === c ? st(q, L) : {}; return [v.N ?? 0, 0, 0, 0, v.My ?? 0, 0]; })])) }; return { ...p, forces: { ...parseForces(JSON.stringify(r)), at: '' } };
};
const RL = 'S1/F2.RL0', lt = (p: Project, id = RL) => derive(forced(p, id, () => ({ My: 80 }))).memberReports.get(id)!;

describe('הפרט עצמו', () => {
  it('ברירת המחדל: אין מוטות תמיכה', () => { expect(flies(derive(proj('shed')))).toEqual([]); });
  it.each<[object]>([[{ fly: 1, flyCol: 1 }], [{ fly: 2, flyCol: 2, flyP: 'L60x6' }], [{ fly: 1, rafter: 'IPE200', column: 'HEA160', post: 'IPE160', span: 9000 }], [{ fly: 1, flyCol: 1, braced: 'none', nspan: 2, rafter: 'IPE500' }], [{ fly: 1, roof: 'mono', span: 12000 }], [{ fly: 2, purlin: 'C180x70x20x2', girt: 'Z150x60x20x2', flyCol: 1 }], [{ fly: 1, slope: 25, rafter: 'HEA300', flyP: 'L70x7' }]])('בלי התנגשות, ומחובר בשני הקצוות: %o', (par) => {
    const m = derive(shed(par)), l = flies(m); expect(bad(m)).toEqual([]); expect(l.length).toBeGreaterThan(10);
    for (const e of l) { const a = m.joints.get(`${e.id}:a`)!, b = m.joints.get(`${e.id}:b`)!; expect([a.type?.key, b.type?.key]).toEqual(['flyWeb', 'flyLug']); expect(['purlin', 'girt']).toContain(a.site.main!.role); expect(['rafter', 'column']).toContain(b.site.main!.role); expect(m.joints.has(`${a.site.main!.id}@${b.site.main!.id}`) || [...m.joints.values()].some((j) => j.family === 'seat' && j.site.main!.id === b.site.main!.id && j.site.sec2?.id === a.site.main!.id)).toBe(true); }
  });
  it('המבנה מסובב: אותם מוטות, בלי התנגשות', () => { const p = shed({ fly: 2 }), q = shed({ fly: 2 }); q.objects[0] = { ...q.objects[0]!, rot: 37 }; const m = derive(q); expect(bad(m)).toEqual([]); expect(flies(m).length).toBe(flies(derive(p)).length); });
  it('פטה שאינה C או Z: אין פרט כזה, ולכן אין מוט', () => { expect(flies(derive(shed({ fly: 1, purlin: 'IPE120' })))).toEqual([]); });
  it('נכנס לרשימות, למספור, לשרטוטים, ל-IFC, לקובצי החיתוך ולסדר ההקמה', () => {
    const p = shed({ fly: 2, bays: [6000, 6000] }); p.external = closed(p).external; p.approval = makeApproval(p, { by: 'מתכנן', license: '', ref: 'בדיקה' }, []);
    const d = derive(p), fab = computeFabrication(p, d), env = buildEnvelope(p, d.surfaces), n = flies(d).length, rel = openRelease({ kind: 'production', p, m: d, env, fab, current: () => p }), L = fab.parts.filter((x) => x.profile === 'L50x5');
    expect(L.length).toBe(n); expect(L.every((x) => x.holes.length === 2 && x.length > 400 && x.length < 700)).toBe(true); expect(new Set(L.map((x) => x.mark)).size).toBeLessThan(4);
    expect(JSON.stringify(computeBom(d, fab))).toContain('L50x5'); expect(cutPlans(fab, p).some((c) => c.profile === 'L50x5')).toBe(true);
    expect(nestParts(d, fab).filter((x) => x.desc.includes('אוזן לתמיכת אגף')).reduce((a, x) => a + x.qty, 0)).toBe(n);
    // קדח הבורג בגוף הפטה
    expect(fab.parts.filter((x) => x.kind === 'purlin').reduce((a, x) => a + x.holes.length, 0) - (() => { const q = shed({ bays: [6000, 6000] }), e = derive(q); return computeFabrication(q, e).parts.filter((x) => x.kind === 'purlin').reduce((a, x) => a + x.holes.length, 0); })()).toBe(n);
    expect(Object.keys(profileFiles(rel)).some((f) => f.includes(L[0]!.mark))).toBe(true); expect(projectToIfc(rel)).toContain('L50x5'); expect(sheetSet(p, d, fab).length).toBeGreaterThan(0);
    const s = erectionSequence(d, fab), at = (k: string) => s.findIndex((x) => x.items.some((i) => i.mark === k)), mk = fab.assemblies.find((a) => fab.byPart.get(a.main)!.profile === 'L50x5')!.mark; expect(s[at(mk)]!.title).toBe('פטות');
  });
  it('המזהה הולך עם הפטה: פטה שנשארה במקומה שומרת על המוט, ומוט חדש מקבל מזהה חדש', () => {
    const o = shed({ fly: 1 }).objects[0]!, now = withParam(o, 'purlinStep', 1100), E = (x: typeof o) => new Map(buildStructure(x).elems.map((e) => [e.id, e])), a = E(o), b = E(now); let same = 0;
    for (const [id, e] of a) if (e.role === 'fly') { const q = b.get(id); if (!q) continue; same++; const pid = id.replace('/FB', '/P').replace(/\.\d+$/, ''), pa = [...a.values()].find((x) => x.id.startsWith(pid + '.'))!, pb = [...b.values()].find((x) => x.id.startsWith(pid + '.'))!; expect(q.a.x - e.a.x).toBeCloseTo(pb.a.x - pa.a.x, 6); }
    expect(same).toBeGreaterThan(5); expect(E(withParam(now, 'purlinStep', 1500))).toEqual(a);
  });
});

describe('התמיכה נספרת רק במקום שבו המוט קיים', () => {
  const p = shed({ fly: 2 });
  it('בלי מוט: מעמוד לעמוד. עם מוט בכל פטה שנייה: המרחק בין המוטות', () => { expect(lt(shed()).L!.lt).toBeCloseTo(18090, -1); const r = lt(p); expect(r.L!.lt).toBeGreaterThan(2800); expect(r.L!.lt).toBeLessThan(3600); expect(r.L!.y).toBeCloseTo(lt(shed()).L!.y, 0); expect(r.L!.y).toBeGreaterThan(18090 / 2); expect(r.open.join()).toMatch(/מוטות תמיכה לאגף הפנימי נספרו/); expect(lt(shed()).util / r.util).toBeGreaterThan(2.5); });
  it('מסגרת בלי מוט אינה נתמכת במוט של מסגרת אחרת', () => { const ids = flies(derive(p)).filter((e) => e.id.startsWith('S1/FBL0.') && e.id.endsWith('.2')).map((e) => e.id); expect(ids.length).toBe(3); const q = { ...p, overrides: Object.fromEntries(ids.map((k) => [k, { hidden: true }])) }; expect(lt(q).L!.lt).toBeGreaterThan(9000); expect(lt(q, 'S1/F1.RL0').L!.lt).toBeLessThan(3600); });
  it('מחיקת הפטה מבטלת את התמיכה, והמוט שנשאר באוויר מדווח', () => {
    const fb = flies(derive(p)).find((e) => /FBL0\.4\.2$/.test(e.id))!, pur = derive(p).joints.get(`${fb.id}:a`)!.site.main!.id, q = { ...p, overrides: { [pur]: { hidden: true } } }, m = derive(q); expect(m.issues.some((i) => i.code === 'LOOSE' && i.elementId === fb.id && i.message.includes('אינו תומך'))).toBe(true); expect(lt(q).L!.lt).toBeGreaterThan(5500);
    const b = buildAnalysisModel(q, m); expect(b.model.elements.some((e) => e.member === fb.id)).toBe(false); expect(b.notes.join()).toContain('אינם מחוברים בשני הקצוות');
  });
  it('מוט שאחד המחברים שלו בוטל אינו תומך', () => { const q: Project = { ...p, joints: { 'S1/FBL0.4.2:b': { type: 'none' } } }; const M = derive(q); expect(M.joints.get('S1/FBL0.4.2:b')!.type).toBeNull(); expect(buildAnalysisModel(q, M).problems.join()).toContain('אין מחבר: מוט תמיכה'); });
  it('הזזת פטה מזיזה את התמיכה', () => { const a = lt(shed({ fly: 1 })).L!.lt, b = lt(shed({ fly: 1, purlinStep: 1000 })).L!.lt; expect(a).toBeGreaterThan(1500); expect(b).toBeLessThan(0.95 * a); }, 20000);
  it('עמוד: רק כשהפרמטר של העמודים פעיל', () => { const C = 'S1/F2.C0'; expect(lt(p, C).L!.lt).toBeCloseTo(5834, -1); expect(lt(shed({ flyCol: 1 }), C).L!.lt).toBeLessThan(2600); const G = 'S1/G0.C0'; expect(lt(shed({ flyCol: 1 }), G).L!.lt).toBeLessThan(2600); });
});

describe('המוט במודל החישובי', () => {
  const p = shed({ fly: 2, flyCol: 2 }), M = buildAnalysisModel(p, derive(p)).model, E = M.elements.filter((e) => e.role === 'fly');
  it('מוט לחיצה ומתיחה, שקצה אחד שלו על הפטה והשני באגף הפנימי של הנושא', () => {
    expect(E.length).toBe(flies(derive(p)).length); expect(E.every((e) => e.kind === 'truss')).toBe(true);
    for (const e of E) { expect(M.elements.some((x) => x.role !== 'fly' && ['purlin', 'girt'].includes(x.role) && (x.i === e.i || x.j === e.i))).toBe(true); const l = M.links.find((x) => x.j === e.j)!, a = M.nodes[l.i]!, b = M.nodes[l.j]!; expect(M.elements.some((x) => ['rafter', 'column'].includes(x.role) && (x.i === l.i || x.j === l.i))).toBe(true); expect(Math.hypot(...a.map((c, i) => c - b[i]!))).toBeGreaterThan(60); }
  });
  it('אין קשר קצר שמקלקל את הדיוק, והפטות הנתמכות מחולקות', () => { for (const l of M.links) expect(Math.hypot(...M.nodes[l.i]!.map((c, i) => c - M.nodes[l.j]![i]!))).toBeGreaterThan(25); const on = new Set(E.map((e) => M.elements.find((x) => x.role !== 'fly' && (x.i === e.i || x.j === e.i))!.member)); for (const e of M.elements) if (on.has(e.member)) expect(e.x1 - e.x0).toBeLessThan(1601); });
});

describe('חוזק המוט', () => {
  it('זוויתן לחוץ עם בורג יחיד, מול חישוב ידני', () => {
    // L50x5 לפי EN 10056: iv=9.73, A=480. λ=530/9.73/86.8=0.628, עקומה b: χ=0.822
    const g = { M0: 1, M1: 1 }, r = angleStrut('L50x5', 275, g, 530, 10e3, 8)!; expect(r.X).toBeCloseTo(0.822, 1); expect(Math.abs(r.X / 0.822 - 1)).toBeLessThan(0.02);
    // הכוח באמצע האוזן, 4 מ"מ מאחורי הגב, ומרכז הכובד ב-14.2 מ"מ מכל גב: e=18.2 ו-10.8
    const I = 480 * 15.05 ** 2, Iyz = 65e3, d = I * I - Iyz * Iyz; expect(r.s).toBeGreaterThan((10e3 * 18.2 * 14.2) / I); expect(r.s).toBeLessThan((10e3 * 18.2 * 36 * I) / d + (10e3 * 10.8 * 36 * I) / d); expect(angleStrut('L50x5', 275, g, 530, 20e3, 8)!.util).toBeGreaterThan(2 * r.util);
    expect(angleStrut('L100x6', 355, g, 530, 10e3, 8)).toBeNull();
  });
  it('כוח התמיכה הוא 2.5% מכוח האגף, מחולק בקוסינוס הזווית, ונבדק גם בברגים ובריתוך', () => {
    const p = forced(shed({ fly: 2 }), RL, () => ({ N: -40, My: 100 })), m = derive(p), id = 'S1/FBL0.4.2', r = m.memberReports.get(id)!, want = (0.025 * (100e6 / (330 - 11.5) + 40e3 / 2)) / Math.cos(Math.PI / 4); expect(r.restraint!.N / want).toBeCloseTo(1, 2);
    for (const e of ['a', 'b']) { const j = m.joints.get(`${id}:${e}`)!; expect(j.report!.status).toBe('partial'); expect(j.report!.governing).toContain('תמיכה באגף'); expect(j.report!.rows.some((x) => Math.abs(x.Ed - want / 1e3) < 0.1)).toBe(true); }
    // לחיצה באגף שהפטה יושבת עליו אינה מעמיסה את המוט
    const t = derive(forced(shed({ fly: 2 }), RL, () => ({ My: -100 }))); expect(t.memberReports.get(id)!.restraint!.N).toBe(0); expect(r.open.join()).toMatch(/קשיחות התמיכה באגף/);
  });
  it('חיזוק אוטומטי רואה גם את כוח התמיכה, שאינו כוח בקצה האלמנט', () => {
    const p = forced(shed({ fly: 2 }), RL, () => ({ N: -40, My: 210 })), weak = [...derive(p).joints.values()].filter((j) => j.family === 'fly' && j.report?.status === 'fail').map((j) => j.id); expect(weak.length).toBeGreaterThan(0);
    const got = Object.fromEntries(weak.map((id) => [id, strengthen(p, id)?.choice]).filter((x) => x[1])), n = derive({ ...p, joints: got as Project['joints'] }); expect(Object.keys(got)).toEqual(weak);
    for (const id of weak) { const j = n.joints.get(id)!; expect(j.report!.rows.some((x) => x.combo?.startsWith('תמיכה באגף'))).toBe(true); expect(j.report!.status, `${id} ${j.report!.governing}`).toBe('partial'); }
  }, 60000);
});
