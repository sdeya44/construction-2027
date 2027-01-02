import { beforeAll, describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { derive, type Model } from '../src/connect/engine';
import { allTables, productionZip, sheetSet } from '../src/drawing/set';
import { buildEnvelope, flatWidth, type Envelope } from '../src/envelope';
import { faceViews, plateDxf } from '../src/fab/cutfiles';
import { computeFabrication, type Fabrication } from '../src/fab/marks';
import { nestParts } from '../src/fab/nesting';
import { newProject } from '../src/model/defaults';
import { makeApproval } from '../src/approval';
import { closed } from './results';
import { openRelease } from '../src/release';
import type { Project } from '../src/model/types';
import { defaultParams, GENERATORS } from '../src/structures';

const make = (gen: string, params = {}): { p: Project; d: Model; fab: Fabrication; e: Envelope } => {
  const g = GENERATORS.find((x) => x.key === gen)!, p = newProject('בדיקה');
  p.objects.push({ id: 'o', gen, name: g.name, origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(g), ...params } });
  Object.assign(p, { external: closed(p).external }); p.approval = makeApproval(p, { by: 'מתכנן', license: '', ref: 'בדיקה' }, []); const d = derive(p); return { p, d, fab: computeFabrication(p, d), e: buildEnvelope(p, d.surfaces) };
};
/** קורא DXF: ישויות לפי שכבה */
const read = (s: string) => { const l = s.split(/\r?\n/), out: { type: string; layer: string; v: Record<string, number[]> }[] = []; let on = false; for (let i = 0; i < l.length - 1; i += 2) { const c = l[i]!.trim(), v = l[i + 1]!; if (c === '2' && v === 'ENTITIES') on = true; if (!on) continue; if (c === '0') out.push({ type: v, layer: '', v: {} }); else if (out.length) { const e = out[out.length - 1]!; if (c === '8') e.layer = v; else (e.v[c] ??= []).push(Number(v)); } } return out; };

let shed: ReturnType<typeof make>;
beforeAll(() => { shed = make('shed'); });

describe('פלטות', () => {
  it('ב-DXF יש אותם קדחים ואותן מידות כמו בפלטה', () => {
    const ns = nestParts(shed.d, shed.fab), rel = openRelease({ kind: 'production', p: shed.p, m: shed.d, env: shed.e, fab: shed.fab, current: () => shed.p }); expect(ns.length).toBeGreaterThan(5);
    for (const n of ns) {
      const e = read(plateDxf(rel, n)), c = e.filter((x) => x.type === 'CIRCLE'); expect(c.length, n.mark).toBe(n.holes.length);
      const xs = e.filter((x) => x.type === 'VERTEX' && x.layer === 'CUT').map((x) => x.v['10']![0]!); expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(Math.max(...n.poly.map((q) => q.x)), 2);
    }
  });
  it('כל בורג עובר בקדח בכל פלטה שלו', () => {
    const holes = nestParts(shed.d, shed.fab).reduce((a, n) => a + n.holes.length * n.qty, 0), plate = new Set(shed.d.members.filter((m) => m.kind === 'plate').map((m) => m.id));
    expect(holes).toBe(shed.d.connections.flatMap((c) => c.bolts.flatMap((b) => b.holesIn.filter((h) => plate.has(h)))).length);
  });
});
describe('פרופילים', () => {
  it('הקדחים בפאות בתוך המתאר ובכמות הנכונה', () => {
    for (const p of shed.fab.parts.filter((x) => ['IPE', 'HEA'].some((f) => x.profile.startsWith(f)))) {
      const v = faceViews(p, shed.d); expect(v.map((x) => x.key)).toEqual(['web', 'top', 'bottom']);
      expect(v.reduce((a, x) => a + x.holes.length, 0), p.mark).toBe(p.holes.length);
      for (const f of v) for (const h of f.holes) { expect(h.y).toBeGreaterThan(h.d); expect(h.y).toBeLessThan(f.h - h.d); expect(h.x).toBeGreaterThan(0); expect(h.x).toBeLessThan(p.length); }
    }
  });
});
describe('מעטפת', () => {
  it('שטח הלוחות שווה לשטח המשטח פחות פתחים', () => {
    const s = shed.d.surfaces.find((x) => x.kind === 'wall')!, p = { ...shed.p, surfaces: { [s.id]: { openings: [{ id: 'a', kind: 'door' as const, x: 2000, z: 0, w: 4000, h: 4000 }] } } }, e = buildEnvelope(p, shed.d.surfaces), c = e.surfaces.find((x) => x.s.id === s.id)!;
    const a = (q: [number, number][]) => Math.abs(q.reduce((t, r, i) => { const w = q[(i + 1) % q.length]!; return t + r[0] * w[1] - w[0] * r[1]; }, 0)) / 2;
    expect(c.sheets.reduce((t, x) => t + a(x.poly), 0) / c.net).toBeCloseTo(1, 2); expect(c.area - c.net).toBe(16e6);
  });
  it('סככה דו-שיפועית: רוכב אחד, שתי מזחלות, מרזב לכל שטח', () => {
    expect(shed.e.flashings.filter((f) => f.key === 'ridge').length).toBe(1); expect(shed.e.gutters.length).toBe(2); expect(shed.e.issues).toEqual([]);
    for (const g of shed.e.gutters) { expect(g.areaPer).toBeLessThanOrEqual(shed.p.settings.gutter.areaPerDown); expect(g.pieces.reduce((a, x) => a + x.outlets.length, 0)).toBe(g.downs.length); }
  });
  it('שני מפתחים: מזחלת גיא אחת באמצע', () => { const x = make('shed', { nspan: 2 }); expect(x.e.gutters.filter((g) => g.valley).length).toBe(1); expect(x.e.gutters.length).toBe(3); });
  it('פריסת כיפוף קצרה מסכום מידות החוץ', () => { expect(flatWidth([100, 100], 2)).toBeCloseTo(200 - (8 - (Math.PI / 2) * 2.84), 1); });
});
describe('חבילה', () => {
  it('כל המחוללים מפיקים את כל הגיליונות והרשימות', () => { for (const g of GENERATORS) { const x = make(g.key); for (const r of sheetSet(x.p, x.d, x.fab)) { const s = r.make(); expect(s.ents.length, `${g.key} ${r.id}`).toBeGreaterThan(10); for (const e of s.ents) { const q = e.k === 'poly' ? e.pts : e.k === 'line' ? [e.a, e.b] : e.k === 'circle' ? [e.c] : [e.p]; if (q.some((k) => !Number.isFinite(k.x) || !Number.isFinite(k.y))) throw new Error(`${g.key} ${r.id}: קואורדינטה לא חוקית`); } } expect(allTables(x.p, x.d, x.fab, x.e).length).toBeGreaterThan(4); } }, 120000);
  it('ה-ZIP מלא', async () => {
    const z = unzipSync(await productionZip(openRelease({ kind: 'production', p: shed.p, m: shed.d, env: shed.e, fab: shed.fab, current: () => shed.p }), { drawings: true, plates: true, profiles: true, nest: true, gutters: true, lists: true, ifc: true })), n = Object.keys(z);
    for (const d of ['01-', '02-', '03-', '04-', '05-', '06-', '07-']) expect(n.some((x) => x.startsWith(d)), d).toBe(true);
    expect(strFromU8(z['06-drawings/drawings.pdf']!.slice(0, 5))).toBe('%PDF-'); expect(n.filter((x) => x.startsWith('01-')).length).toBe(nestParts(shed.d, shed.fab).length);
    const { writeFileSync } = await import('node:fs'); if (process.env.OUT) writeFileSync(process.env.OUT, z['06-drawings/drawings.pdf']!);
  }, 120000);
});
