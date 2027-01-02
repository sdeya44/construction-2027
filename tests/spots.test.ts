import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/app/files';
import { buildAnalysisModel } from '../src/analysis/model';
import { derive } from '../src/connect/engine';
import { buildEnvelope } from '../src/envelope';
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
  it('קשירת גג: לכל מפתח חלקים בשני השיפועים, לפי עמודי החזית', () => { const p = proj('shed', SHED), l = spots(p, 'roof', c); expect(l).toHaveLength(16); expect(new Set(l.map((s) => s.cell)).size).toBe(4); const k = l.find((s) => !s.on)!.cell, q = mark(p, 'roof', l.filter((s) => s.cell === k), true, c).p; expect(new Set(spots(q, 'roof', c).filter((s) => s.on).map((s) => s.cell)).size).toBe(3); });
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

describe('מקטעים וחיפוי', () => {
  const SHED = { span: 18000, height: 6000, bays: [6000, 6000, 6000, 6000] }, FLOOR = { ...HOUSE, beamX: 'IPE300', beamY: 'IPE300' };
  const set = (p: Project, d: Parameters<typeof setSettings>[1]): Project => ({ ...p, objects: p.objects.map((o) => setSettings(o, d)) }), braces = (p: Project, re: RegExp) => els(p).filter((e) => re.test(e.id));
  it('X בסככה: כל מקטע לגובה בנפרד, ושינוי החלוקה שומר על מה שסומן', () => {
    const p = set(proj('shed', SHED), { tiers: 2 }), l = spots(p, 'X', c); expect(l).toHaveLength(16); expect(l.filter((s) => s.on)).toHaveLength(8);
    const q = mark(p, 'X', [l.find((s) => s.on && s.part[0] === 1)!], false, c).p; expect(braces(p, /\/BW/).length - braces(q, /\/BW/).length).toBe(2); expect(spots(q, 'X', c).filter((s) => s.on)).toHaveLength(7); expect(errors(q)).toEqual([]);
    const four = spots(set(q, { tiers: 4 }), 'X', c); expect(four.filter((s) => s.on)).toHaveLength(14);
    const low = mark(p, 'X', [l.find((s) => !s.on && s.part[0] === 0)!], true, c).p; expect(spots(low, 'X', c).filter((s) => s.on)).toHaveLength(9);
  });
  it('גג סככה: חלקים בכל שיפוע, חלק עם אלכסון וחלק בלי', () => {
    const p = set(proj('shed', SHED), { roofParts: 3 }), l = spots(p, 'roof', c); expect(l).toHaveLength(24); expect(l.filter((s) => s.on)).toHaveLength(12); expect(errors(p)).toEqual([]);
    const q = mark(p, 'roof', [l[1]!], false, c).p; expect(braces(p, /\/BR/).length - braces(q, /\/BR/).length).toBe(2); expect(errors(q)).toEqual([]);
  });
  it('תקרת בניין: שדה מתחלק, וכל חלק נבחר בנפרד', () => { const p = set(proj('building', FLOOR), { floorParts: 2 }), l = spots(p, 'roof', c); expect(l).toHaveLength(16); const q = mark(p, 'roof', [l[0]!, l[3]!], true, c).p; expect(braces(q, /\/FB/)).toHaveLength(4); expect(spots(q, 'roof', c).filter((s) => s.on)).toHaveLength(2); expect(errors(q)).toEqual([]); });

  const area = (p: Project, kind: string) => buildEnvelope(p, derive(p).surfaces).surfaces.filter((s) => s.s.kind === kind && s.on).reduce((a, s) => a + s.net, 0) / 1e6;
  it('סככה: סגור למטה ופתוח למעלה. השטח, הפטות והלוחות לפי מה שסגור', () => {
    const p = set(proj('shed', SHED), { cladParts: 2, cladLow: 3000 }), l = spots(p, 'clad', c), A = l.filter((s) => s.group === 'קיר A'); expect(A).toHaveLength(8); expect(A.every((s) => s.on)).toBe(true); expect(els(p)).toEqual(els(proj('shed', SHED)));
    const q = mark(p, 'clad', A.filter((s) => s.part[0] === 1), false, c).p, w = derive(q).surfaces.find((s) => s.id.endsWith('wall.L'))!, E = buildEnvelope(q, derive(q).surfaces), L = E.surfaces.find((s) => s.s.id === w.id)!;
    expect(errors(q)).toEqual([]); expect(Math.max(...L.sheets.flatMap((s) => s.pts.map((v) => v.z)))).toBeLessThan(3100); expect(L.sheets.reduce((a, s) => a + s.w * s.len, 0) / 1e6).toBeCloseTo(L.net / 1e6, 0);
    expect(braces(q, /\/W0\./).every((e) => e.a.z < 3100)).toBe(true); expect(braces(q, /\/W1\./)).toEqual(braces(p, /\/W1\./)); expect(E.flashings.filter((f) => f.key === 'over')).toHaveLength(1);
  });
  it('סככה: מפתח אחד פתוח, וחלק מהחזית', () => {
    const p = proj('shed', SHED), l = spots(p, 'clad', c), a = l.find((s) => s.name.startsWith('קיר A, בין ציר 2'))!, f = l.find((s) => s.group === 'חזית קדמית')!, q = mark(p, 'clad', [a, f], false, c).p; expect(errors(q)).toEqual([]);
    expect(area(p, 'wall') - area(q, 'wall')).toBeGreaterThan(65); expect(spots(q, 'clad', c).filter((s) => !s.on && !s.inner)).toHaveLength(2); expect(els(mark(q, 'clad', [a, f], true, c).p)).toEqual(els(p));
  });
  it.each([1, 2])('סככה: קיר פנימי, %i מפתחים לרוחב', (nspan) => { const p = set(proj('shed', { ...SHED, nspan }), { cladParts: 2, cladLow: 2500 }), l = spots(p, 'clad', c).filter((s) => s.inner), g = l.filter((s) => s.group === (nspan > 1 ? 'פנים, ציר B' : 'פנים, מסגרת 3')); expect(g.length).toBeGreaterThan(3); const q = mark(p, 'clad', g, true, c).p; expect(area(q, 'inner')).toBeGreaterThan(60); expect(area(q, 'wall')).toBeCloseTo(area(p, 'wall')); expect(errors(q)).toEqual([]); });
  it('סככה דו-מפתחית: קיר פנימי לרוחב', () => { const p = proj('shed', { ...SHED, nspan: 2 }), q = mark(p, 'clad', spots(p, 'clad', c).filter((s) => s.group === 'פנים, מסגרת 2'), true, c).p; expect(area(q, 'inner')).toBeGreaterThan(120); expect(errors(q)).toEqual([]); });
  it.each(['SHS200x4', 'HEB200'])('בניין %s: חיפוי בהיקף ובפנים, בכל חלק לגובה', (column) => {
    const p = set(proj('building', { ...HOUSE, column }), { cladParts: 2, cladLow: 1500 }), l = spots(p, 'clad', c); expect(l).toHaveLength(48); expect(l.some((s) => s.on)).toBe(false); expect(derive(p).surfaces.filter((s) => s.kind !== 'floor')).toHaveLength(0);
    const all2 = mark(p, 'clad', l, true, c); expect(all2.why).toBeUndefined(); expect(spots(all2.p, 'clad', c).every((s) => s.on)).toBe(true); expect(errors(all2.p)).toEqual([]);
    const half = mark(p, 'clad', l.filter((s) => s.part[0] === 0), true, c).p; expect(errors(half)).toEqual([]); expect(area(half, 'wall')).toBeLessThan(0.45 * area(all2.p, 'wall'));
    expect(spots(all2.p, 'X', c).filter((s) => s.why)).toHaveLength(8);
  });
  it('קיר שכובה במעטפת: לחיצה על חלק סוגרת רק אותו', () => { const p0 = proj('shed', SHED), p = { ...p0, surfaces: { 'O/wall.L': { on: false } } }, l = spots(p, 'clad', c).filter((s) => s.group === 'קיר A'); expect(l.some((s) => s.on)).toBe(false); const q = mark(p, 'clad', [l[0]!], true, c).p; expect(spots(q, 'clad', c).filter((s) => s.group === 'קיר A').map((s) => s.on)).toEqual([true, false, false, false]); });
  it('האנליזה מקבלת רק את מה שסגור, והרוח רואה את הפתוח', () => {
    const p = proj('shed', SHED), l = spots(p, 'clad', c), q = mark(p, 'clad', [l.find((s) => s.name.startsWith('קיר A, בין ציר 2'))!], false, c).p, M = (x: Project) => buildAnalysisModel(x, derive(x)), load = (x: Project) => M(x).model.areas.filter((a) => a.surface.endsWith('wall.L')).reduce((s, a) => s + (a.width * Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1], a.to[2] - a.from[2])) / 1e6, 0);
    expect(M(q).stops).toEqual([]); expect(load(q) / load(p)).toBeCloseTo(0.75, 1); expect(M(q).model.shapes[0]!.open!.list.some((o) => o.side === 'L' && Math.abs(o.area / 1e6 - 37) < 3)).toBe(true);
  });
  it.each(['platform', 'rack'])('%s: חיפוי כל הקירות, בלי התנגשות ועם תמיכה לכל הלוחות', (gen) => {
    const p = proj(gen, {}), e0 = els(p).filter((e) => e.role === 'brace').length, q = mark(p, 'clad', spots(p, 'clad', c).filter((s) => !s.why && !s.inner), true, c).p;
    expect(errors(q)).toEqual([]); expect(els(q).filter((e) => e.role === 'brace')).toHaveLength(e0); expect(buildAnalysisModel(q, derive(q)).stops.filter((s) => s.kind === 'clad')).toEqual([]);
  });
});
