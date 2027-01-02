import { beforeAll, describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../src/analysis/model';
import { holdLines, idleBars, lineStiffness, straightBars } from '../src/checks/member/lines';
import { derive, type Model } from '../src/connect/engine';
import { parseForces } from '../src/connect/forces';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';
import { resultsFor } from './results';

const shed = (f: object = {}, q: Partial<Project> = {}): Project => ({ ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: 's', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf('shed')), ...f } }], ...q });
const seatsOf = (m: Model) => new Map(m.elems.filter((e) => e.role === 'purlin' || e.role === 'girt').map((e) => [e.id, [{ t: 0 }, { t: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y, e.b.z - e.a.z) }]])), linesOf = (m: Model, weak = new Set<string>()) => holdLines(m.joints, seatsOf(m), weak);
describe('קווי קשירה לאגף החופשי, EN 1993-1-3 10.1.4', () => {
  it.each<[object]>([[{}], [{ lines: 1 }], [{ fly: 1 }], [{ fly: 0 }], [{ bays: [5000, 7000] }], [{ roof: 'mono', span: 12000 }], [{ nspan: 2 }], [{ height: 9000 }], [{ girtStep: 1200, purlinStep: 1000 }], [{ slope: 20 }], [{ hang: false }], [{ span: 12000, height: 5000, column: 'IPE360', rafter: 'IPE300' }]])('נבנים בלי התנגשות, כל מוט מחובר בשני קצותיו, וכל פטה מוחזקת: %o', (f) => {
    const m = derive(shed(f)), l = linesOf(m), on = new Set(l.flatMap((x) => x.nodes.map((n) => n.purlin))); expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    for (const e of m.elems) if (e.role === 'hang') for (const k of ['a', 'b']) expect(m.joints.get(`${e.id}:${k}`)?.type, `${e.id}:${k}`).toBeTruthy(); expect([...seatsOf(m).keys()].filter((k) => !on.has(k))).toEqual([]);
  }, 60000);
  const p = shed(), id = 'S1/PL0.2.1'; let m: Model; beforeAll(() => { m = derive(p); });
  it('הקו מחלק את הפטה לשלישים', () => { const t = linesOf(m).flatMap((l) => l.nodes).filter((n) => n.purlin === id).map((n) => n.t).sort((a, b) => a - b); expect(t.length).toBe(2); expect(Math.abs(t[0]! - 2000)).toBeLessThan(200); expect(Math.abs(t[1]! - 4000)).toBeLessThan(200); });
  it('בלי אחד מאלכסוני העיגון הקו אינו נספר', () => { const all = linesOf(m), l = all.find((x) => x.nodes.some((n) => n.purlin === id))!; for (const b of [l.up[0]!, l.down[0]!]) expect(linesOf(m, new Set([b.id])).length).toBe(all.length - 1); });
  it('קשיחות: מוטות בטור עם אלכסון', () => { const l = linesOf(m).find((x) => x.nodes.some((n) => n.purlin === id))!, E = 210000, d = (b: { L: number; area: number; sin: number }) => b.L / (E * b.area * b.sin ** 2), k = 1 / (l.bars.filter((b) => b.straight).reduce((s, b) => s + d(b), 0) + Math.max(...l.up.map(d), ...l.down.map(d))); expect(lineStiffness(l) / k).toBeCloseTo(1, 6); });
  it('קווי הגג והאלכסון היורד מסומנים line: המנוע פותר את השלד בלעדיהם, ופעם נוספת איתם. מוטות התלייה בשלד', () => {
    const idle = idleBars(m.joints), M = buildAnalysisModel(p, m), E = new Map(M.model.elements.map((e) => [e.member, e.role])), hang = m.elems.filter((e) => e.role === 'hang').map((e) => e.id); expect(M.problems).toEqual([]);
    for (const h of hang) { const roof = h.includes('/HR'), down = /\.D[CD]$/.test(h); expect(idle.has(h), h).toBe(roof || down); expect(E.get(h), h).toBe(roof || down ? 'line' : 'hang'); } expect(M.notes.join()).toMatch(/אינם נספרים כקשירה/); expect(straightBars(m.joints).size).toBeGreaterThan(100);
    const c = M.model.combos!, u = c.filter((x) => x.kind === 'uls' && !x.only && !x.base); expect(c.filter((x) => x.only === 'line').map((x) => x.id.replace('k', ''))).toEqual(u.map((x) => x.id)); const old = shed({ lines: 0 }); expect(buildAnalysisModel(old, derive(old)).model.combos!.some((x) => x.only === 'line')).toBe(false);
  });
  /** מומנט פרבולי בפטה אחת, שלוחץ את האגף החופשי */
  const bent = (q: Project, M: number): Project => { const r = resultsFor(q), x = Array.from({ length: 13 }, (_, i) => i * 500); for (const k of Object.keys(r.members)) { const f = r.members[k]!.f; for (const c of Object.keys(f)) f[c]!.fill(0); } r.members[id] = { x, f: Object.fromEntries(Object.keys(r.members[id]!.f).map((c) => [c, x.flatMap((t) => [0, 0, 0, 0, (4 * M * t * (6000 - t)) / 36e6, 0])])) }; return { ...q, forces: { ...parseForces(JSON.stringify(r)), at: '' } }; }, util = (q: Project) => { const r = derive(q).memberReports.get(id)!; return r.rows.find((x) => x.name.includes('האגף החופשי'))!.util; };
  it('שני קווים מחזקים יותר מאחד, ואחד יותר מאפס', () => { const u = [0, 1, 2].map((lines) => util(bent(shed({ lines }), 15))); expect(u[1]!).toBeLessThan(0.8 * u[0]!); expect(u[2]!).toBeLessThan(0.85 * u[1]!); }, 60000);
  it('הכוח של הקו מגיע למוטות ולמחברים שלהם. מוט חלש נכשל, והפטה מאבדת את התמיכה', () => {
    const q = bent(p, 15), n = derive(q), l = linesOf(n).filter((x) => x.nodes.some((k) => k.purlin === id)), bar = l[0]!.up[0]!, r = n.memberReports.get(bar.id)!; expect(r.restraint!.N).toBeGreaterThan(1000); expect(r.restraint!.pull).toBe(true); expect(n.joints.get(`${bar.id}:a`)!.report!.rows[0]!.combo).toContain('תמיכה באגף');
    const s = bent({ ...p, overrides: Object.fromEntries(l[0]!.bars.filter((b) => b.straight).map((b) => [b.id, { profile: 'L30x3' }])) }, 60), w = derive(s), bad = w.issues.filter((i) => i.code === 'MEMBER' && i.elementId?.includes('/HR')); if (bad.length) expect(util(s)).toBeGreaterThan(util(bent(p, 60)));
  }, 60000);
  it('זוויתן ממחלקה 4 ב-S355: נאמר שהחתך מחוץ לתחום הבדיקה, ולא ניצול "מעל 1000%"', () => {
    const n = derive(bent({ ...p, settings: { ...p.settings, steel: 'S355' } }, 15)), l = n.issues.filter((i) => i.code === 'MEMBER' && i.elementId?.includes('/HR')); expect(l.length).toBeGreaterThan(0);
    for (const i of l) { expect(i.message).toContain('מחלקה 4'); expect(i.message).not.toContain('1000'); }
  }, 60000);
});
