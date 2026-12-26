import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildAnalysisModel } from '../../src/analysis/model';
import { withBasis } from '../../src/checks/code';
import { derive, type Model } from '../../src/connect/engine';
import { sizeStudioJoint } from '../../src/connect/design';
import { casesOf, parseForces } from '../../src/connect/forces';
import { detailKey, mergeDetail, newIntent, parseDetail, request, STUDIO_TYPES } from '../../src/connect/studio';
import { computeFabrication } from '../../src/fab/marks';
import type { ConnChoice, Project, StudioDetail } from '../../src/model/types';
import { defaultParams, generatorOf } from '../../src/structures';
import { proj, withValues } from '../results';
import { connType } from '../../src/connect/registry';
import { LIBRARY } from '../../src/connect/studioLibrary';
import { libScenes, prepare, SCENES } from './scenes';

/*
 * מול המחולל עצמו, ומול שני מנועי האנליזה. דורש את תיקיית engine/connector ואת הסביבה של engine.
 * K27_LIVE=1 npx vitest run tests/connector/live.test.ts. עם K27_RECORD=1 נרשמים גם הפרטים שהבדיקות הרגילות משתמשות בהם.
 */
const live = !!process.env.K27_LIVE && existsSync('engine/connector/server.py'), py = existsSync('engine/.venv/bin/python') ? 'engine/.venv/bin/python' : 'python3';
let child: ChildProcess, port = 0;
async function ask(req: unknown): Promise<StudioDetail> { const r = await fetch(`http://127.0.0.1:${port}/api/node/k27`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) }), x = (await r.json()) as { error?: string; detail: unknown }; if (!r.ok) throw new Error(x.error); return parseDetail(x.detail); }
describe.skipIf(!live)('המחולל החי', () => {
  beforeAll(async () => { child = spawn(py, ['engine/connector/server.py', '--port', '0', '--embedded']); port = await new Promise<number>((ok, no) => { let s = ''; child.stdout!.on('data', (b: Buffer) => { s += String(b); const m = /KAYAN-CONNECTOR (\d+)/.exec(s); if (m) ok(Number(m[1])); }); child.on('exit', () => no(new Error('המחולל נסגר'))); }); }, 60000);
  afterAll(() => { child?.stdin!.end(); });
  const got: Record<string, StudioDetail> = {};
  for (const k of Object.keys(SCENES)) it(`${k}: הפרט יושב על המבנה ועובר את בדיקות התוכנה`, async () => {
    const q = prepare(k), d = (got[k] = await ask(q.req)), m = derive({ ...q.p, details: { [q.key]: d } }), j = m.joints.get(SCENES[k]!.id)!; expect(j.error).toBeUndefined(); expect(j.problems).toEqual([]); expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    expect(j.report!.missing).toEqual([]); expect(['partial', 'none']).toContain(j.report!.status);
  }, 120000);
  it('רישום לבדיקות הרגילות', () => { if (process.env.K27_RECORD) writeFileSync('tests/fixtures/connector.json', JSON.stringify(got)); });

  it.each(LIBRARY.map((l) => l[0]))('ספרייה, %s: יושב על המבנה, בלי שגיאות, עם חוזק ועם חלקי ייצור', async (id) => {
    for (const s of libScenes(id)) {
      const type = `s.lib.${id}`, q = prepare(type, s.p, { ...s, type }); expect(connType(type)!.fits(q.j.site), 'התאמה ראשונית').toBeNull();
      const d = await ask(q.req), p = { ...q.p, details: { [q.key]: d } }, m = derive(p), j = m.joints.get(s.id)!; expect(d.problems).toEqual([]); expect(j.error).toBeUndefined(); expect(j.problems).toEqual([]);
      expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]); expect(j.report!.missing).toEqual([]); expect(['partial', 'none'], `${j.report!.governing} ${j.report!.maxUtil}`).toContain(j.report!.status); expect(j.report!.uncovered ?? []).toEqual(j.report!.status === 'none' ? expect.any(Array) : []);
      const f = computeFabrication(p, m), n = d.plates.length + (d.profs?.length ?? 0); expect(f.parts.length).toBeGreaterThanOrEqual(new Set([...d.plates.map((x) => x.k), ...(d.profs ?? []).map((x) => x.k)]).size ? 2 : 1); expect(n + d.welds.length).toBeGreaterThan(0);
    }
  }, 120000);

  it('סככה שלמה: אנליזה, כל הצמתים המתאימים במחולל, בדיקה וחלקי ייצור', async () => {
    let p: Project = proj('shed'); p.objects[0]!.params = defaultParams(generatorOf('shed')); p = { ...p, basis: withValues(p.basis, { footL: 1800, footW: 1800, footH: 800 }) }; let m = derive(p); const dir = mkdtempSync(join(tmpdir(), 'k27-'));
    const analyse = (q: Project, x: Model): Project => { const a = buildAnalysisModel(q, x); expect(a.problems).toEqual([]); writeFileSync(join(dir, 'm.json'), JSON.stringify(a.model)); const r = spawnSync(py, ['engine/run.py', join(dir, 'm.json'), join(dir, 'f.json')], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr + r.stdout); return { ...q, forces: { ...parseForces(readFileSync(join(dir, 'f.json'), 'utf8')), at: 'בדיקה' } }; };
    const joints: Record<string, ConnChoice> = {}, washers = { design: { washers: true } }, seen: Record<string, number> = {};
    for (const j of m.joints.values()) { const t = STUDIO_TYPES.find((x) => x.families.includes(j.family) && !x.fits(j.site) && (j.family !== 'beamColumn' || x.studio === (j.fixity === 'pinned' ? 'fincol' : 'knee')) && x.studio !== 'bframe'); if (t) { joints[j.id] = { type: t.key, studio: { ...newIntent(t.key), ...(t.studio === 'base' ? washers : {}) } }; seen[t.key] = (seen[t.key] ?? 0) + 1; } }
    console.log('סככה:', m.joints.size, 'צמתים, במחולל:', JSON.stringify(seen)); expect(Object.keys(joints).length).toBeGreaterThan(20);
    const refused = new Set<string>(); let details: NonNullable<Project['details']> = {}, asked = 0;
    const fill = async (q: Project): Promise<Project> => {
      m = derive({ ...q, details }); const jobs = new Map<string, ReturnType<typeof request>>();
      withBasis(q.basis, () => { for (const id of Object.keys(q.joints)) { const j = m.joints.get(id)!, i = q.joints[id]!.studio!, r = request(q, j.site, i, j.type ? casesOf(q, j.site, j.type, j.choice, m.forcesValid) : []), o = jobs.get(r.key); if (o) { const has = new Set(o.cases.map((c) => c.key)); o.cases.push(...r.cases.filter((c) => !has.has(c.key))); } else jobs.set(r.key, r); } });
      const n: typeof details = {}; for (const [k, r] of jobs) try { asked++; n[k] = mergeDetail(undefined, await ask(r)); } catch (e) { refused.add((e as Error).message); for (const id of Object.keys(q.joints)) if (withBasis(q.basis, () => detailKey(m.joints.get(id)!.site, q.joints[id]!.studio!)) === k) delete q.joints[id]; }
      details = n; return { ...q, details };
    };
    p = await fill({ ...p, joints }); m = derive(p); const geo = asked; console.log('פרטים שונים:', geo, 'סירובים:', [...refused]);
    console.log('שגיאות גאומטריה:', m.issues.filter((i) => i.severity === 'error' && i.jointId && joints[i.jointId!]).slice(0, 6).map((i) => i.message));
    p = analyse(p, m); p = await fill(p); m = derive(p); expect(m.forces.state).toBe('complete');
    const mine = [...m.joints.values()].filter((j) => p.joints[j.id]); for (const j of mine) { expect(j.error, j.id).toBeUndefined(); expect(j.report?.missing, j.id).toEqual([]); }
    expect(m.issues.filter((i) => i.code === 'STUDIO')).toEqual([]);
    const by: Record<string, { n: number; u: number; s: Record<string, number>; b: Set<string>; g?: string | undefined }> = {}; for (const j of mine) { const r = (by[j.type!.key] ??= { n: 0, u: 0, s: {}, b: new Set() }); r.n++; if (Number.isFinite(j.report!.maxUtil) && j.report!.maxUtil > r.u) { r.u = j.report!.maxUtil; r.g = j.report!.governing; } r.s[j.report!.status] = (r.s[j.report!.status] ?? 0) + 1; j.report!.uncovered?.forEach((x) => r.b.add(x)); }
    for (const [k, r] of Object.entries(by)) console.log(k, r.n, r.u.toFixed(2), r.g, JSON.stringify(r.s), [...r.b].slice(0, 5));
    // התאמה לכוחות: מכל סוג נבחר הצומת החמור. התוצאה נבדקת שוב בתוכנה, על אותם כוחות
    for (const k of Object.keys(by)) {
      const j = mine.filter((x) => x.type!.key === k && x.report!.status !== 'partial').sort((a, b) => b.report!.maxUtil - a.report!.maxUtil)[0]; if (!j) continue; const x = (await sizeStudioJoint(p, j.id, async (q) => { const h = await fetch(`http://127.0.0.1:${port}/api/node/k27`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) }), y = (await h.json()) as { error?: string }; if (!h.ok) throw new Error(y.error); return y; }))!, r = x.state.report!;
      console.log('התאמה', k, j.report!.maxUtil.toFixed(2), '→', r.maxUtil.toFixed(2), r.status, 'עומד', x.ok, 'אנליזה מחדש', x.rerun, r.governing, JSON.stringify(x.choice.studio)); expect(x.ok, k).toBe(true); expect(x.state.problems).toEqual([]);
    }
    const f = computeFabrication(p, m); expect(f.parts.length).toBeGreaterThan(50); const size = JSON.stringify(p.details).length; console.log('גודל הפרטים בקובץ:', Math.round(size / 1024), 'KB. בקשות:', asked); expect(size).toBeLessThan(6e6);
  }, 900000);
});
