import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analysisInput } from '../src/app/analysis';
import { modes, thinGeo, weakAxis } from '../src/checks/member/thin';
import { derive, type Model } from '../src/connect/engine';
import { parseProject } from '../src/app/files';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { buildStructure, defaultParams, generatorOf } from '../src/structures';

/** ברירת המחדל של התוכנה עצמה, עם מוט תלייה אחד ובלי קווי קשירה. הקווים נבדקים ב-lines.test.ts */
const shed = (f: object = {}): Project => ({ ...newProject(), objects: [{ id: 'S1', gen: 'shed', name: 's', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf('shed')), lines: 0, girt: 'C200x80x25x3', hangP: 'L50x5', ...f } }] });
const bad = (m: Model) => m.issues.filter((i) => i.severity === 'error').map((i) => i.message), hangs = (m: Model) => m.elems.filter((e) => e.role === 'hang');

describe('מוטות תלייה לפטות קיר', () => {
  it.each<[object]>([[{}], [{ girt: 'Z200x80x20x2.5' }], [{ bays: [5000, 7000] }], [{ roof: 'mono', span: 12000 }], [{ nspan: 2 }], [{ gable: false }], [{ height: 9000 }], [{ girtStep: 1200 }], [{ braced: 'none' }], [{ span: 15000 }], [{ span: 20000 }], [{ slope: 20 }], [{ span: 12000, height: 5000, column: 'IPE360', rafter: 'IPE300' }]])('נבנים בלי התנגשות, וכל מוט מחובר בשני הקצוות: %o', (f) => {
    const m = derive(shed(f)), l = hangs(m); expect(bad(m)).toEqual([]); expect(l.length).toBeGreaterThan(10);
    for (const e of l) for (const k of ['a', 'b']) { const j = m.joints.get(`${e.id}:${k}`)!; expect(j.type?.key, `${e.id}:${k}`).toBe(j.site.main!.role === 'girt' ? 'hangBolt' : 'hangLug'); }
  }, 60000);
  it('סיבוב המבנה אינו משנה דבר', () => { const p = shed(), q = shed(); q.objects[0] = { ...q.objects[0]!, rot: 37 }; const m = derive(q); expect(bad(m)).toEqual([]); expect(hangs(m).length).toBe(hangs(derive(p)).length); }, 60000);
  it('פטות RHS: אין פרט כזה, ולכן אין מוטות', () => expect(hangs(derive(shed({ girt: 'RHS150x100x4' })))).toEqual([]));
  it('במודל החישובי: אנכי נושא גם לחיצה, אלכסון נושא מתיחה בלבד, ומוטות שנפגשים על פטה חולקים צומת (engine/tests/hang.json)', () => {
    const p = shed(), m = derive(p), { model: M, problems } = analysisInput(p, m); expect(problems).toEqual([]); const E = M!.elements.filter((e) => e.role === 'hang'); expect(E.length).toBe(hangs(m).length);
    for (const e of E) { const a = M!.nodes[e.i]!, b = M!.nodes[e.j]!, up = Math.abs(b[2]! - a[2]!) / Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) > 0.9; expect(e.kind, e.id).toBe(up ? 'truss' : 'tie'); }
    const at = (id: string, k: 'i' | 'j') => E.find((e) => e.member === `S1/${id}`)![k]; expect(at('HW0.0.DA', 'i')).toBe(at('HW0.0.DB', 'i'));
    const f = 'engine/tests/hang.json', t = JSON.stringify(M); if (process.env.UPDATE || !existsSync(f)) writeFileSync(f, t); expect(JSON.parse(t)).toEqual(JSON.parse(readFileSync(f, 'utf8')));
  });
  it('מוט שהפטה שלו נמחקה אינו במודל, ומדווח', () => { const p = shed(), m0 = derive(p), id = 'S1/HW0.0.DA', g = m0.joints.get(`${id}:a`)!.site.main!.id, q = { ...p, overrides: { [g]: { hidden: true } } }, m = derive(q); expect(m.issues.some((i) => i.code === 'LOOSE' && i.elementId === id && i.message.includes('אינו נושא את הפטות'))).toBe(true); expect(analysisInput(q, m).model!.elements.some((e) => e.member === id)).toBe(false); });
  it('קובץ שנשמר לפני שהפרמטרים נוספו: אותו מבנה, בלי מוטות ובלי פטה עליונה', () => {
    const p = shed(), { hang: _h, girtTop: _t, hangP: _p, ...old } = p.objects[0]!.params, q = parseProject(JSON.stringify({ ...p, objects: [{ ...p.objects[0]!, params: old }] })), e = buildStructure(q.objects[0]!).elems, n = buildStructure(p.objects[0]!).elems;
    expect(e.some((x) => x.role === 'hang')).toBe(false); expect(n.filter((x) => x.role === 'girt').length).toBeGreaterThan(e.filter((x) => x.role === 'girt').length);
  });
  it('כיפוף בציר החלש: לא קטן מהחישוב עם החתך המלא, וגדל ליניארית', () => { const g = thinGeo('C200x80x25x3', 1.5); if (typeof g === 'string') throw new Error(g); const m = modes('C200x80x25x3', g, 355), y = { M0: 1, M1: 1, M2: 1.25 } as never, u = weakAxis(m, g, 355, y, 1e6), full = (1e6 * (g.bp - m.gross.u + g.t / 2)) / m.gross.Iz / 355; expect(u).toBeGreaterThan(full); expect(u).toBeLessThan(1.6 * full); expect(weakAxis(m, g, 355, y, -2e6)).toBeCloseTo(2 * u, 9); });
});
