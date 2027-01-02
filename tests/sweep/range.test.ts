import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { setValue } from '../../src/basis';
import { accept, plans } from '../../src/checks/advice';
import { finish } from '../../src/checks/finish';
import type { Project } from '../../src/model/types';
import { SCOPE, start } from '../../src/structures/start';
import { caseProject } from './cases';
import { bare } from './env';

/*
 * הטווח הנתמך: 15 סככות סגורות דו-שיפועיות, מטבלת הפתיחה ועד סוף ההשלמה, עם שני המנועים. גמור: אפס כשלים ואפס חלקים בלי מסקנה.
 * הצעות מאושרות עד שלוש פעמים, וכל סבב נרשם ב-range.json. RANGE=12x4,24x8 מריץ חלק. SWEEP=update כותב, ל-RANGE_FILE אם ניתן.
 */
const FILE = process.env.RANGE_FILE ?? 'tests/sweep/range.json', read = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}) as Record<string, unknown>, old = read(), want = process.env.RANGE?.split(',');
const grid = [4000, 6000, 8000].flatMap((height) => [12000, 15000, 18000, 20000, 24000].map((span) => ({ name: `${span / 1000}x${height / 1000}`, span, height }))).filter((g) => !want || want.includes(g.name)).sort((a, b) => (want ? want.indexOf(a.name) - want.indexOf(b.name) : 0));
const opened = (p: Project, v: Record<string, number>) => ({ ...p, basis: Object.entries(v).reduce((a, [k, x]) => setValue(a, k, x, 'טבלת פתיחה', '', ''), p.basis) });
it.each(grid.map((g) => [g.name, g] as const))('%s', async (name, { span, height }) => {
  const base = caseProject({ name, params: { span, height } }), s = start(base.objects[0]!.params)!, p = opened({ ...base, objects: base.objects.map((o) => ({ ...o, params: { ...o.params, ...s.params } })) }, s.basis), got: { ok: boolean; open: number }[] = [];
  let e = bare(p);
  for (let k = 0; k < 4; k++) {
    const r = await finish(e, { members: true, joints: true }), g = plans(e.p, e.now().m, r); let x = g.next(); while (!x.done) x = g.next(); const l = x.value.filter((q) => !q.alt), m = e.now().m;
    const why: Record<string, number> = {}; for (const j of m.joints.values()) if (j.report?.status === 'none') { const t = `${j.type?.key}: ${j.report.open[0] ?? ''}`.slice(0, 160); why[t] = (why[t] ?? 0) + 1; }
    for (const q of m.members) { const c = m.memberReports.get(q.id); if (c && c.status !== 'partial') { const t = `${q.role} ${q.profile} ${c.status}: ${c.status === 'fail' ? c.rows[0]?.name : c.open[0]}`.slice(0, 200); why[t] = (why[t] ?? 0) + 1; } }
    got.push({ ok: r.ok, open: r.left.open, why: r.why, runs: r.runs, members: Object.fromEntries(r.members.map((c) => [c.label, `${c.from} > ${c.to}`])), left: { members: r.left.members.length, service: r.left.service, joints: r.left.joints.length, clash: r.left.clash }, rest: why, plans: Object.fromEntries(l.flatMap((q) => q.rows.map((w) => [w.label, `${w.from} > ${w.to}`]))) } as never);
    if (process.env.SWEEP === 'update') writeFileSync(FILE, JSON.stringify({ ...read(), [name]: got }, null, 1) + '\n'); if (!l.length) break; if (k < 3) e = bare(accept(l, p, e.p, '', ''));
  }
  if (process.env.SWEEP !== 'update') expect(got).toEqual(old[name]); else expect(SCOPE.span[1]).toBeGreaterThanOrEqual(span);
}, 3600000);
