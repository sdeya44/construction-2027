import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { adviceOf, finish, type Outcome } from '../../src/checks/finish';
import { CASES, caseProject } from './cases';
import { bare } from './env';

/*
 * npm run sweep: "השלמה אוטומטית" על כל סככה, עם שני המנועים, כמו בתוכנה. מה שיוצא מושווה ל-finish.json.
 * סככה שאין לה פתרון בלי התמיכות שבוטלו בה, מקבלת את העצה, והלולאה רצה שוב מההתחלה.
 */
const FILE = 'tests/sweep/finish.json', old = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}) as Record<string, unknown>;
const brief = (r: Outcome) => ({ ok: r.ok, why: r.why, runs: r.runs, members: Object.fromEntries(r.members.map((c) => [c.label, `${c.from} > ${c.to}`])), joints: r.joints.length, frame: r.frame, left: { members: r.left.members.length, service: r.left.service, joints: r.left.joints.length, open: r.left.open } });
it.each(CASES.filter((c) => c.full && c.name.includes(process.env.SWEEP_ONLY ?? '')).map((c) => [c.name, c] as const))('%s', async (name, c) => {
  const p = caseProject(c), e = bare(p), r = await finish(e, { members: true, joints: true }), a = adviceOf(e.p, r.left)[0]; let got: object = brief(r);
  if (a) { const q = { ...p, objects: p.objects.map((o) => ({ ...o, params: { ...o.params, ...a.set } })) }; got = { ...got, advice: Object.keys(a.set).sort(), then: brief(await finish(bare(q), { members: true, joints: true })) }; }
  if (process.env.SWEEP === 'update') { const cur = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as object) : {}; writeFileSync(FILE, JSON.stringify({ ...cur, [name]: got }, null, 1) + '\n'); } else expect(got).toEqual(old[name]);
}, 1500000);
