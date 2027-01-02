import { describe, expect, it } from 'vitest';
import { cutout, fitsAt, KIND_LABEL, relation, relationAt, relationsOf, RELATIONS, sameAs, sample, targetsOf, type Kind } from '../src/connect/arrange';
import { derive } from '../src/connect/engine';
import { partRows } from '../src/connect/parts';
import { CONN_TYPES } from '../src/connect/registry';
import { isStudio } from '../src/connect/studio';
import { newProject } from '../src/model/defaults';
import type { LibraryItem } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';

const at = (key: string, a?: string, b?: string) => { const r = relation(key), s = sample(r, a ?? r.pa, b ?? r.pb), j = s.id ? derive(s.local, true).joints.get(s.id)! : null; return { r, s, j }; };
const ok = (key: string, a?: string, b?: string) => fitsAt(at(key, a, b).j!.site).filter((x) => !x.why).map((x) => x.key);

describe('בחירת מחבר לפי האלמנטים וצורת המפגש', () => {
  it('לכל צורת מפגש שיש לה משפחה נמצא צומת אחד לפחות, ופרט שמתאים', () => {
    for (const r of RELATIONS) { const { j } = at(r.key); if (!r.family) { expect(j, r.key).toBeNull(); continue; } expect(j, r.key).toBeTruthy(); expect(relationAt(j!.site).key).toBe(r.key); expect(ok(r.key).length, r.key).toBeGreaterThan(0); }
  });
  it('פטה, אלכסון וקורה מקבלים רשימות שונות', () => {
    expect(ok('purlinBeam')).toEqual(['cleatPlate', 'cleatAngle']); expect(ok('girtCol')).toEqual(['cleatPlate', 'cleatAngle']); expect(ok('purlinBeam', 'RHS120x60x4')).toEqual(['seatWeld']);
    expect(ok('braceCol')).toEqual(['gussetBolt', 'weld']); expect(ok('braceCol', 'CHS88.9x4')).toEqual(['gussetTongue', 'weld']); expect(ok('cross')).toEqual(['crossBolt']);
    expect(ok('beamColF').length).toBe(11); expect(ok('beamColF', 'IPE300', 'SHS200x8').length).toBe(5); expect(ok('beamColW')).not.toContain('haunch');
  });
  it('פרט שאינו מתאים מופיע עם הסיבה', () => { const f = fitsAt(at('beamColF', 'IPE300', 'SHS200x8').j!.site).find((x) => x.key === 'endplate')!; expect(f.why).toMatch(/עמוד חלול/); });
  it('ברירת המחדל היא הפרט שהתוכנה בוחרת לבד, והיא ראשונה', () => { for (const r of RELATIONS.filter((x) => x.family)) { const { j } = at(r.key), l = fitsAt(j!.site); expect(l[0]!.auto, r.key).toBe(true); expect(l[0]!.key, r.key).toBe(j!.type!.key); } });
  it('כל פרט שמוצע נבנה בלי בעיה גאומטרית', () => {
    for (const r of RELATIONS.filter((x) => x.family)) { const { s, j } = at(r.key); for (const f of fitsAt(j!.site)) if (!f.why) { const q = derive({ ...s.local, joints: { [s.id!]: f.choice } }, true).joints.get(s.id!)!; expect([r.key, f.key, q.error ?? '', q.problems]).toEqual([r.key, f.key, '', []]); } }
  });
  it('כל סוג מחבר של התוכנה מופיע לפחות במפגש אחד. סוגי המחולל נבחרים בצומת עצמו', () => {
    const seen = new Set<string>(); for (const r of RELATIONS.filter((x) => x.family)) for (const f of fitsAt(at(r.key).j!.site)) seen.add(f.key);
    expect(CONN_TYPES.map((t) => t.key).filter((k) => k !== 'custom' && !isStudio(k) && !seen.has(k))).toEqual([]);
  });
  it('פרט של החברה מוצע רק במפגש שהוא מתאים לו', () => {
    const lib: LibraryItem[] = [{ id: 'x1', name: 'תושבת שלנו', family: 'seat', type: 'cleatPlate', params: { d: 16 } }], here = (k: string, a?: string) => fitsAt(at(k, a).j!.site, lib).find((x) => x.key === 'lib:x1');
    expect(here('purlinBeam')?.why).toBeNull(); expect(here('purlinBeam', 'RHS120x60x4')?.why).toBeTruthy(); expect(here('braceCol')).toBeUndefined();
  });
  it('הבחירות במסך: רק יעדים אפשריים', () => { expect(targetsOf('purlin').map((x) => KIND_LABEL[x])).toEqual(['קורה', 'עמוד', 'פטה']); expect(targetsOf('hang')).toEqual(['purlin', 'beam']); for (const a of ['column', 'beam', 'purlin', 'brace', 'web', 'fly', 'hang'] as Kind[]) for (const b of targetsOf(a)) expect(relationsOf(a, b).length).toBeGreaterThan(0); });
  it('סככה: לכל צומת יש צורת מפגש, וצמתים זהים נמצאים', () => {
    const p = { ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: defaultParams(generatorOf('shed')) }] }, m = derive(p); for (const j of m.joints.values()) expect(relationAt(j.site).family).toBe(j.family);
    expect(sameAs(m.joints.values(), relation('beamColF'), 'IPE450', 'IPE550').length).toBe(10); expect(sameAs(m.joints.values(), relation('base'), 'IPE550', '').length).toBe(10);
  });
  it('רשימת החלקים: כמויות ומידות של הברך', () => {
    const { s } = at('beamColF'), j = derive({ ...s.local, joints: { [s.id!]: { type: 'haunch' } } }, true).joints.get(s.id!)!, r = partRows(j);
    expect(r.map((x) => x.n)).toEqual(r.map((_, i) => i + 1)); expect(r.find((x) => x.kind === 'bolt')!.count).toBe(j.b!.bolts.length); expect(r.filter((x) => x.kind === 'plate').reduce((a, x) => a + x.count, 0)).toBe(j.b!.parts.filter((m) => m.kind === 'plate').length); expect(r.find((x) => x.name === 'פלטת קצה')!.dim).toMatch(/^PL\d+×\d+×\d+$/); expect(r[r.length - 1]!.kind).toBe('weld');
  });
  it('בתמונה של ברך הקורה ארוכה מהברך, גם כשהאורך הוא ברירת מחדל', () => { const { s } = at('beamColF'), c = cutout(s.local, s.id!, { type: 'haunch' })!, j = derive(c.p, true).joints.get(c.id)!, b = c.p.elements.find((e) => e.id === 'A')!; expect(b.b.x - b.a.x).toBeGreaterThan(Number(j.params.hL) + 300); });
  it('התמונה נבנית מאותו פרט: אותם חלקים אחרי קיצור האלמנטים', () => {
    for (const k of ['base', 'beamColF', 'purlinBeam2', 'cross', 'braceCol']) { const { s, j } = at(k), c = cutout(s.local, s.id!, null)!, q = derive(c.p, true).joints.get(c.id)!; expect(q.type?.key, k).toBe(j!.type?.key); expect(partRows(q).map((x) => [x.name, x.dim, x.count]), k).toEqual(partRows(j!).map((x) => [x.name, x.dim, x.count])); }
  });
});
