import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { buildAnalysisModel } from '../../src/analysis/model';
import { derive } from '../../src/connect/engine';
import { parseForces } from '../../src/connect/forces';
import { CASES, caseProject } from './cases';

/*
 * npm run sweep: כל סככה עוברת אנליזה בשני המנועים ובדיקה של כל המחברים והאלמנטים. כ-25 שניות לסככה.
 * התוצאה מושווית ל-expected.json: הידרדרות נכשלת, ושיפור נכשל עד שמעדכנים ב-SWEEP=update, כדי שלא ילך לאיבוד.
 * K27_PY: פייתון שמותקנים בו מנועי החישוב. SWEEP_ONLY: חלק משם של סככה.
 */
const run = promisify(execFile), FILE = 'tests/sweep/expected.json', old = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, unknown>) : {}, now: Record<string, unknown> = { ...old }, dir = mkdtempSync(join(tmpdir(), 'k27-sweep-'));
const count = (l: string[]) => Object.fromEntries([...new Set(l)].sort().map((k) => [k, l.filter((x) => x === k).length]));
it.each(CASES.filter((c) => c.full && c.name.includes(process.env.SWEEP_ONLY ?? '')).map((c, i) => [c.name, c, i] as const))('%s', async (name, c, i) => {
  const p = caseProject(c), at = (k: string) => join(dir, `${i}.${k}.json`), b = buildAnalysisModel(p, derive(p)); expect(b.problems).toEqual([]); writeFileSync(at('model'), JSON.stringify(b.model));
  await run(process.env.K27_PY ?? 'python', ['engine/run.py', at('model'), at('forces')], { maxBuffer: 1e8 }).catch((e: Error) => { if (!existsSync(at('forces'))) throw e; });
  const f = parseForces(readFileSync(at('forces'), 'utf8')), m = derive({ ...p, forces: { ...f, at: '' } }), js = [...m.joints.values()].filter((j) => j.report), rep = [...m.memberReports.values()], top = (l: number[]) => Math.round(Math.max(0, ...l.filter(Number.isFinite)) * 100);
  const got = { combos: f.report!.combos.length, lost: f.report!.combos.filter((x) => !x.ok).length, loose: f.report!.combos.filter((x) => x.stay).length, state: m.forces.state, joints: js.length, jointFail: count(js.filter((j) => j.report!.status === 'fail').map((j) => j.type!.key)), jointOpen: count(js.filter((j) => j.report!.status === 'none').map((j) => j.type!.key)), uncovered: js.filter((j) => j.report!.uncovered?.length).length, memberFail: count(rep.filter((r) => r.status === 'fail').map((r) => m.byId.get(r.id)!.role ?? '')), memberOpen: rep.filter((r) => r.status === 'none').length, util: top(rep.map((r) => r.util)), service: m.issues.filter((x) => x.code === 'SERVICE').length };
  if (process.env.SWEEP === 'update') { now[name] = got; writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n'); } else { const was = old[name] as typeof got; expect(got).toEqual({ ...was, util: got.util }); expect(Math.abs(got.util - was.util)).toBeLessThanOrEqual(1); }
}, 300000);
