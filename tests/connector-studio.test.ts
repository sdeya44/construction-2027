import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shotKey } from '../src/app/view/detail';
import { altJob, runAlt } from '../src/connect/alternatives';
import { cutout, fitsAt } from '../src/connect/arrange';
import { aroundJoint } from '../src/connect/design';
import { derive } from '../src/connect/engine';
import { isStudio, parseDetail } from '../src/connect/studio';
import type { StudioDetail } from '../src/model/types';
import { prepare, SCENES } from './connector/scenes';

/* פרט מהמחולל בתוך הסטודיו החדש: בוחר, חלופות ותמונה */
const D = JSON.parse(readFileSync('tests/fixtures/connector.json', 'utf8')) as Record<string, StudioDetail>;
const of = (k: string) => { const q = prepare(k), id = SCENES[k]!.id, p = { ...q.p, details: { [q.key]: parseDetail(D[k]) } }, m = derive(p); return { p, m, id, j: m.joints.get(id)!, bare: q.p }; };
describe('פרט מהמחולל בסטודיו', () => {
  it.each(['knee', 'fin', 'ridge', 'purlin', 'base'])('%s: ברצועת החלופות מופיעה התוצאה שחושבה, ולא "לא מתאים"', (k) => {
    const { p, m, id, j } = of(k), rows = [...runAlt(structuredClone(altJob(p, m.joints, id, [], false, []).job))], x = rows.find((r) => isStudio(r.key))!;
    expect(rows.filter((r) => isStudio(r.key)).map((r) => r.key)).toEqual([SCENES[k]!.type]); expect(x.choice).toEqual(j.choice);
    expect(x.state).toBe(j.report!.status === 'fail' ? 'fail' : j.report!.status === 'partial' ? 'ok' : 'open'); if (j.report!.status !== 'none') expect(x.util).toBeCloseTo(j.report!.maxUtil, 9);
  }, 60000);
  it('פרט שעוד לא חושב הוא "אין מסקנה" או כשל עם הסיבה, ולעולם לא עומד', () => { const { bare, id } = of('knee'), m = derive(bare), x = [...runAlt(altJob(bare, m.joints, id, [], false, []).job)].find((r) => isStudio(r.key))!; expect(x.state).toBe('fail'); expect(x.note).toMatch(/לא חושב/); });
  it('הבוחר עם התמונות אינו מציע סוגים מהמחולל', () => { for (const k of ['knee', 'fin', 'base']) { const l = fitsAt(of(k).j.site); expect(l.length).toBeGreaterThan(2); expect(l.some((x) => isStudio(x.key))).toBe(false); } });
  it('קיצור האלמנטים לתמונה אינו מנתק את הפרט, והתמונה מתחלפת כשהחישוב מגיע', () => {
    for (const k of ['knee', 'fin', 'ridge', 'purlin']) { const { p, id, j, bare } = of(k), local = aroundJoint(p, j), c = cutout(local, id, j.choice!)!, s = derive(c.p, true).joints.get(id)!; expect(s.error ?? null).toBeNull(); expect(s.b!.bolts.length).toBe(j.b!.bolts.length); expect(shotKey(bare, id, j.choice!)).not.toBe(shotKey(p, id, j.choice!)); }
  });
});
