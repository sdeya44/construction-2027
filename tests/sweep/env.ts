import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { buildAnalysisModel } from '../../src/analysis/model';
import { crossing } from '../../src/analysis/crossing';
import type { Env, Phase } from '../../src/checks/finish';
import { hostSizes } from '../../src/checks/host';
import { runSize } from '../../src/checks/sizeJob';
import type { Suggestion } from '../../src/checks/sizing';
import { strengthenMany } from '../../src/connect/design';
import { derive } from '../../src/connect/engine';
import { parseForces } from '../../src/connect/forces';
import type { ForceSet, Project } from '../../src/model/types';

const exec = promisify(execFile);
/** אנליזה בשני המנועים, כמו שהשירות המקומי מריץ. K27_PY: פייתון עם engine/requirements.txt */
export async function solve(p: Project): Promise<Omit<ForceSet, 'at'>> {
  const dir = mkdtempSync(join(tmpdir(), 'k27-')), A = join(dir, 'm.json'), B = join(dir, 'f.json');
  try {
    const b = buildAnalysisModel(p, derive(p)); if (b.problems.length) throw new Error(b.problems.join('. ')); if (crossing(b.model).length) throw new Error('צומת על אלמנט שאינו מחובר אליו'); writeFileSync(A, JSON.stringify(b.model));
    await exec(process.env.K27_PY ?? 'python', ['engine/run.py', A, B], { maxBuffer: 1e8 }).catch((e: Error) => { if (!existsSync(B)) throw e; }); return parseForces(readFileSync(B, 'utf8'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
/** הלולאה בלי מסך */
export function bare(p0: Project, log: (t: string) => void = () => undefined, by: typeof solve = solve): Env & { p: Project } {
  let m = derive(p0);
  const e = {
    p: p0, now: () => ({ p: e.p, m }), stopped: () => false, say: (f: Phase, n: number, t: string) => log(`${n} ${f}: ${t}`),
    put: async (f: (p: Project) => Project) => { e.p = f(e.p); m = derive(e.p); return true; },
    run: async () => { try { const f = await by(e.p); await e.put((p) => ({ ...p, forces: { ...f, at: '' } })); return ''; } catch (x) { return (x as Error).message; } },
    sizes: async () => { let l: Suggestion[] = []; for (const x of runSize({ p: e.p, target: 0.9, up: true, catalog: null })) if ('list' in x) l = x.list; log(l.filter((x) => x.to).map((x) => `${x.label} ${x.profile}->${x.to} (${x.why} ${x.util.toFixed(2)})`).join(', ') || 'אין הצעה'); return l; },
    hosts: async (ids: string[]) => { const g = hostSizes(e.p, m, ids); let r = g.next(); while (!r.done) r = g.next(); log(`קורות למחברים: ${(r.value as Suggestion[]).map((x) => `${x.label} ${x.profile}->${x.to}`).join(', ') || 'אין'}`); return r.value as Suggestion[]; },
    joints: async (ids: string[]) => { const g = strengthenMany(e.p, m, ids); let r = g.next(); while (!r.done) r = g.next(); log(`${Object.keys(r.value).length} מתוך ${ids.length}, ${new Set(Object.values(r.value).map((c) => JSON.stringify(c))).size} פרטים`); return { joints: r.value }; },
  };
  return e;
}
