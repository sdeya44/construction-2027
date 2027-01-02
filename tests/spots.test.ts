import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/app/files';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { buildStructure } from '../src/structures';
import { freeBays, freeSet, mark, marksFor, setSettings, spots, type Mark } from '../src/structures/spots';

const proj = (gen: string, params: Project['objects'][number]['params'], rot = 0): Project => ({ ...newProject(), objects: [{ id: 'O', gen, name: gen, origin: { x: 1000, y: 2000, z: 0 }, rot, params }] });
const HOUSE = { levels: [4000, 4000], bx: [6000, 6000], by: [6000, 6000], column: 'SHS200x4', beamX: 'IPE270', beamY: 'IPE270', braced: false };
const c = freeSet(), els = (p: Project) => p.objects.flatMap((o) => buildStructure(o).elems), errors = (p: Project) => derive(p).issues.filter((i) => i.severity === 'error').map((i) => i.message);
const all = (p: Project, t: Mark, on = true) => mark(p, t, spots(p, t, c).filter((s) => !s.why), on, c);

describe('סימון חיזוקים על המודל', () => {
  it('בניין שתי קומות, 3 על 3 צירים: 48 אלכסוני פינה של 80 על 80 ס"מ, בלי שגיאות', () => {
    const p = proj('building', HOUSE), r = all(p, 'knee'); expect(r.why).toBeUndefined();
    const k = els(r.p).filter((e) => e.role === 'brace'); expect(k).toHaveLength(48); expect(errors(r.p)).toEqual([]);
    // קו האלכסון חוצה את פני העמוד 800 מתחת לקורה, ואת תחתית הקורה 800 מפני העמוד
    for (const e of k) { const run = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), rise = e.b.z - e.a.z, under = (e.b.z > 4000 ? 8000 : 4000) - 270, t = rise / run; expect(e.a.z + 100 * t).toBeCloseTo(under - 800, 3); expect((under - e.a.z) / t - 100).toBeCloseTo(800, 3); }
    expect(els(all(r.p, 'knee', false).p)).toHaveLength(els(p).length);
  });
  it('הסימון הראשון שומר על הקשירות שהיו, ומסיר רק את מה שנלחץ', () => {
    const p = proj('building', { ...HOUSE, braced: true }), was = els(p).filter((e) => e.role === 'brace').length, l = spots(p, 'X', c), on = l.filter((s) => s.on);
    expect(on).toHaveLength(8); expect(was).toBe(16);
    expect(els(mark(p, 'X', [on[0]!], false, c).p).filter((e) => e.role === 'brace')).toHaveLength(14);
    expect(els(mark(p, 'X', [l.find((s) => !s.on)!], true, c).p).filter((e) => e.role === 'brace')).toHaveLength(18);
  });
  it.each(['X', 'B', 'beam', 'truss'] as const)('%s בכל קיר של הבניין, בלי שגיאות', (t) => { const r = all(proj('building', HOUSE), t); expect(r.why).toBeUndefined(); expect(spots(r.p, t, c).every((s) => s.on)).toBe(true); expect(errors(r.p)).toEqual([]); });
  it('תקרה בלי מקום לקשירה: הפרויקט לא משתנה, ויש הסבר', () => { const p = proj('building', HOUSE), r = all(p, 'roof'); expect(r.p).toBe(p); expect(r.why).toContain('קורות המשנה'); const ok = all(proj('building', { ...HOUSE, beamX: 'IPE300', beamY: 'IPE300' }), 'roof'); expect(ok.why).toBeUndefined(); expect(errors(ok.p)).toEqual([]); });
  it('חיזוק נשאר במקומו כשמשנים מפתח', () => { const p = proj('building', HOUSE), s = spots(p, 'X', c).at(-1)!, q = mark(p, 'X', [s], true, c).p; q.objects[0]!.params.by = [6000, 5000]; expect(spots(q, 'X', c).filter((x) => x.on).map((x) => x.key)).toEqual([s.key]); });
  it('מפתח עם X אינו מקבל אלכסון פינה, ולהפך', () => { const p = proj('building', HOUSE), q = mark(p, 'X', [spots(p, 'X', c)[0]!], true, c).p; expect(spots(q, 'knee', c).filter((s) => s.why)).toHaveLength(2); const k = mark(p, 'knee', [spots(p, 'knee', c)[0]!], true, c).p; expect(spots(k, 'X', c).filter((s) => s.why)).toHaveLength(1); });

  const SHED = { span: 18000, height: 6000, bays: [6000, 6000, 6000, 6000] };
  it('סככה: המצב ההתחלתי נשמר, ואגד B עם קורת המשך עוברים על כל הקיר', () => {
    const p = proj('shed', SHED), l = spots(p, 'X', c), before = els(p).filter((e) => e.role === 'brace').length; expect(l).toHaveLength(8); expect(l.filter((s) => s.on)).toHaveLength(4);
    const off = mark(p, 'X', l.filter((s) => s.on), false, c).p, B = spots(off, 'B', c).filter((s) => s.group === 'קיר A'), q = mark(mark(off, 'B', [B[0]!], true, c).p, 'beam', B.slice(1), true, c).p;
    expect(before).toBeGreaterThan(0); const beams = els(q).filter((e) => /BW0\..*\.B$/.test(e.id)); expect(beams).toHaveLength(4); expect(new Set(beams.map((e) => Math.round(e.a.z))).size).toBe(1); expect(errors(q)).toEqual([]);
  });
  it('קשירת גג: משבצת לכל מפתח, מקיר לקיר', () => { const p = proj('shed', SHED), l = spots(p, 'roof', c); expect(l).toHaveLength(4); expect(l.every((s) => s.polys.length === 2)).toBe(true); const q = mark(p, 'roof', [l[1]!], true, c).p; expect(spots(q, 'roof', c).map((s) => s.on)).toEqual([true, true, false, true]); });
  it('עמוד שחיזוק נשען עליו אינו ניתן לביטול', () => { const p = proj('shed', SHED), l = spots(p, 'omit', c); expect(l).toHaveLength(6); expect(l.filter((s) => s.why)).toHaveLength(4); const r = mark(p, 'omit', [l.find((s) => !s.why)!], true, c); expect(r.why).toBeUndefined(); const n = (x: Project) => els(x).filter((e) => e.role === 'column').length; expect(n(r.p)).toBe(n(p) - 1); });
  it('המשבצת מסתובבת עם המבנה', () => { const a = spots(proj('building', HOUSE), 'X', c)[0]!.polys[0]![1]!, b = spots(proj('building', HOUSE, 90), 'X', c)[0]!.polys[0]![1]!; expect([a.x, a.y]).toEqual([7000, 2000]); expect(b.x).toBeCloseTo(1000); expect(b.y).toBeCloseTo(8000); });
  it('שינוי מידה חל על מה שכבר סומן', () => { const q = all(proj('building', HOUSE), 'knee').p, o = setSettings(q.objects[0]!, { kneeDrop: 1000, kneeProfile: 'SHS100x5' }), k = buildStructure(o).elems.filter((e) => e.role === 'brace'); expect(k).toHaveLength(48); expect(k.every((e) => e.profile === 'SHS100x5')).toBe(true); });

  it('אלמנטים חופשיים: אותו סימון בלי מבנה פרמטרי, גם בצורה לא סימטרית', () => {
    const b = proj('building', HOUSE), free: Project = { ...newProject(), elements: els(b).filter((e) => !(Math.max(e.a.x, e.b.x) > 7200 && Math.max(e.a.y, e.b.y) > 8200)).map(({ objId: _, ...e }, i) => ({ ...e, id: `e${i}` })) };
    expect(freeBays(free.elements)).toHaveLength(20);
    for (const t of ['X', 'B', 'beam', 'truss', 'knee'] as const) { const l = spots(free, t, c), r = mark(free, t, l, true, c); expect(r.why).toBeUndefined(); expect(spots(r.p, t, c).every((s) => s.on)).toBe(true); expect(errors(r.p)).toEqual([]); expect(mark(r.p, t, spots(r.p, t, c), false, c).p.elements).toEqual(free.elements); }
  });
  it('נשמר בקובץ ונפתח אותו דבר', () => { const q = all(proj('building', HOUSE), 'knee').p; expect(els(parseProject(JSON.stringify(q)))).toEqual(els(q)); });
  it('מבנה בלי שלד מתאים אינו מציע כלים', () => expect(marksFor('canopy')).toEqual([]));
});
