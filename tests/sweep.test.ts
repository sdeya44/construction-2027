import { describe, expect, it } from 'vitest';
import { analysisInput } from '../src/app/analysis';
import { derive } from '../src/connect/engine';
import { CASES, caseProject } from './sweep/cases';

/** הסריקה המהירה: כל סככה נבנית בלי התנגשויות ובלי חסימה. החישוב המלא: npm run sweep */
describe('סריקת סככות', () => {
  it.each(CASES.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const p = caseProject(c), m = derive(p), i = analysisInput(p, m);
    if (c.stop) { expect(i.problems.length).toBeGreaterThan(0); for (const x of i.problems) expect(x).toMatch(c.stop); expect(i.blocks.every((b) => b.fixes.length > 0)).toBe(true); } else { expect(i.problems).toEqual([]); expect(i.model!.combos!.length).toBeGreaterThan(20); }
    expect(m.issues.filter((x) => x.severity === 'error').map((x) => `${x.code}: ${x.message}`)).toEqual([]);
  });
});
