import { describe, expect, it } from 'vitest';
import { setValue, valueOf } from '../src/basis';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';
import { getProfile } from '../src/profiles/library';
import { buildStructure, defaultParams, generatorOf } from '../src/structures';
import { applyStart, outside, start, startRows } from '../src/structures/start';

const shed = (params: Record<string, unknown> = {}, f: (p: Project) => Project = (p) => p) => { const p = f({ ...newProject(), objects: [{ id: 'S', gen: 'shed', name: 'סככה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(generatorOf('shed')), ...params } }] as Project['objects'] }); return [p, p.objects[0]!] as const; };
const basis = (id: string, v: number | string) => (p: Project): Project => ({ ...p, basis: setValue(p.basis, id, v, '', '', '') });

describe('טבלת הפתיחה', () => {
  it('לכל מידה בטווח יש שורה, עם פרופילים קיימים שנבנים', () => {
    for (let span = 12000; span <= 24000; span += 1500) for (let height = 4000; height <= 8000; height += 1000) {
      const [p, o] = shed({ span, height }); expect(outside(p, o)).toEqual([]); const q = applyStart(p, 'S', '', ''), x = q.objects[0]!;
      for (const k of ['column', 'rafter', 'post', 'eave', 'strut', 'hangP']) expect(getProfile(String(x.params[k]))).toBeTruthy();
      expect(buildStructure(x).elems.length).toBeGreaterThan(50); expect(outside(q, x)).toEqual([]); expect(startRows(q, x)).toEqual([]);
    }
  });
  it('מידה בין שתי שורות מקבלת את השורה הגדולה', () => expect(start({ span: 18500, height: 6100 })!.params).toEqual(start({ span: 20000, height: 8000 })!.params));
  it('מפתח או גובה גדולים יותר אינם מקבלים פרופיל קל יותר', () => {
    const I = (s: number, h: number, k: string) => getProfile(String(start({ span: s, height: h })!.params[k])).props.Iy, S = [12000, 15000, 18000, 20000, 24000], H = [4000, 6000, 8000];
    for (const k of ['column', 'rafter', 'post']) for (const [i, s] of S.entries()) for (const [j, h] of H.entries()) { if (i) expect(I(s, h, k)).toBeGreaterThanOrEqual(I(S[i - 1]!, h, k)); if (j) expect(I(s, h, k)).toBeGreaterThanOrEqual(I(s, H[j - 1]!, k)); }
  });
  it('בחירה חזקה יותר של המשתמש נשארת: מרווח צפוף, פח עבה וראש גדול', () => {
    const [p] = shed({ height: 8000, girtStep: 700 }, (x) => basis('footL', 1500)(basis('sheetT', 0.9)(x))), q = applyStart(p, 'S', 'עכשיו', 'מתכנן');
    expect(q.objects[0]!.params.girtStep).toBe(700); expect(valueOf(q.basis, 'footL')).toBe(1500); expect(valueOf(q.basis, 'sheetT')).toBe(0.9); expect(valueOf(q.basis, 'footW')).toBe(1200);
  });
});
describe('מחוץ לטווח', () => {
  it.each([[{ span: 25000 }, 'מפתח 25'], [{ span: 10000 }, 'מפתח 10'], [{ height: 9000 }, 'גובה 9'], [{ height: 3500 }, 'גובה 3.5'], [{ bays: [6000, 8000] }, 'מרווח מסגרות 8'], [{ bays: Array<number>(5).fill(6000) }, 'אורך 30'], [{ slope: 20 }, 'שיפוע 20%'], [{ roof: 'mono' }, 'חד-שיפועי'],
    [{ nspan: 2 }, 'יותר ממפתח'], [{ girts: false }, 'בלי פטות קיר'], [{ gable: false }, 'חזית'], [{ fly: 0 }, 'שינוי ב'], [{ column: 'HEA400' }, 'מסדרה אחרת'], [{ girtStep: 2000 }, 'מרווח פטות קיר']] as [Record<string, unknown>, string][])('%j', (c, t) => { const [p, o] = shed(c), l = outside(p, o); expect(l.join('|')).toContain(t); expect(startRows(p, o)).toEqual([]); expect(applyStart(p, 'S', '', '')).toBe(p); });
  it.each([['vb', 36, 'רוח 36'], ['terrain', '0', 'שטח 0'], ['snowOn', 'yes', 'שלג']] as const)('הגדרה %s', (id, v, t) => { const [p, o] = shed({}, basis(id, v)); expect(outside(p, o).join('|')).toContain(t); });
  it('תשובת "לא" על שלג ורעידת אדמה נשארת בטווח', () => { const [p, o] = shed({}, (x) => basis('seismic', 'no')(basis('snowOn', 'no')(x))); expect(outside(p, o)).toEqual([]); });
  it('רוח חלשה או שטח מוגן נשארים בטווח', () => { const [p, o] = shed({}, (x) => basis('terrain', 'III')(basis('vb', 24)(x))); expect(outside(p, o)).toEqual([]); });
  it('משטח ששונה, אלמנט נוסף או מבנה שני', () => { const [p, o] = shed(); expect(outside({ ...p, surfaces: { 'S/wallL': { clad: false } as never } }, o)).toHaveLength(1); expect(outside({ ...p, objects: [o, { ...o, id: 'T' }] }, o)).toHaveLength(1); });
});
