import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { accept, plans } from '../../src/checks/advice';
import { finish, type Outcome } from '../../src/checks/finish';
import { CASES, caseProject } from './cases';
import { bare } from './env';

/*
 * npm run sweep: "השלמה אוטומטית" על כל סככה, עם שני המנועים, כמו בתוכנה. מה שיוצא מושווה ל-finish.json.
 * הצעות שמחכות לאישור מאושרות כאן, עד חמש פעמים, בלי חלופות שאינן מסומנות מראש, וכל סבב נרשם.
 */
const FILE = 'tests/sweep/finish.json', old = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}) as Record<string, unknown>;
const brief = (r: Outcome) => ({ ok: r.ok, why: r.why, runs: r.runs, members: Object.fromEntries(r.members.map((c) => [c.label, `${c.from} > ${c.to}`])), joints: r.joints.length, frame: r.frame, left: { members: r.left.members.length, service: r.left.service, joints: r.left.joints.length, clash: r.left.clash, open: r.left.open } });
it.each(CASES.filter((c) => c.full && c.name.includes(process.env.SWEEP_ONLY ?? '')).map((c) => [c.name, c] as const))('%s', async (name, c) => {
  const p = caseProject(c), all = { members: true, joints: true }, got: object[] = []; let e = bare(p);
  for (let k = 0; k < 6; k++) {
    const r = await finish(e, all), g = plans(e.p, e.now().m, r); let x = g.next(); while (!x.done) x = g.next(); const l = x.value.filter((q) => !q.alt);
    got.push({ ...brief(r), plans: Object.fromEntries(l.flatMap((q) => q.rows.map((w) => [w.label, `${w.from} > ${w.to}`]))) }); if (!l.length) break; if (k < 5) e = bare(accept(l, p, e.p, '', ''));
  }
  if (process.env.SWEEP === 'update') { const cur = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as object) : {}; writeFileSync(FILE, JSON.stringify({ ...cur, [name]: got }, null, 1) + '\n'); } else expect(got).toEqual(old[name]);
}, 3600000);
