import { describe, expect, it } from 'vitest';
import { derive } from '../src/connect/engine';
import type { Elem, Project } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';
import { proj } from './results';

const shed = (params: object, elements: Elem[] = []): Project => { const p = proj('shed'); p.objects[0] = { ...p.objects[0]!, params: { ...p.objects[0]!.params, ...params } }; return { ...p, elements }; };
const knees = (p: Project) => { const m = derive(p); return { m, k: [...m.joints.values()].filter((j) => j.family === 'beamColumn' && j.site.sec.role === 'rafter') }; };

describe('ברך של מסגרת', () => {
  it.each<[string, string, string?]>([['HEB300', 'IPE450'], ['IPE500', 'IPE450'], ['HEA360', 'IPE400'], ['HEB360', 'IPE500'], ['HEA240', 'IPE330'], ['IPE500', 'IPE450', 'mono']])('עמוד %s וקורה %s %s: כל הברכיים קשיחות, והגאומטריה תקינה', (column, rafter, roof = 'gable') => {
    const { m, k } = knees(shed({ column, rafter, roof, ...(roof === 'mono' ? { span: 12000, fly: 2 } : {}) })); expect(k.length).toBe(10); expect([...new Set(k.map((j) => `${j.type?.key}/${typeof j.fixity === 'object' && j.fixity!.sj > 1000 && j.stiff!.cls !== 'pinned' ? 'computed' : String(j.fixity)}`))]).toEqual(['haunch/computed']); expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
  }, 60000);
  it('כשהפרט הקשיח אינו נכנס והתוכנה עברה לפרקי, זו שגיאה ולא החלפה שקטה', () => {
    // צינור שנוגע רק בראש פלטת הקצה, במסגרת אחת
    const x: Elem = { id: 'X1', role: 'beam', profile: 'SHS40x4', a: { x: 135, y: 5700, z: 6038 }, b: { x: 135, y: 6300, z: 6038 } }, { m, k } = knees(shed({}, [x])), soft = k.filter((j) => j.fixity === 'pinned');
    expect(soft.length).toBeGreaterThan(0); for (const j of soft) expect(m.issues.some((i) => i.code === 'FIXITY' && i.severity === 'error' && i.jointId === j.id && i.message.includes('פרקי'))).toBe(true);
  }, 60000);
  it('ברך שלא נכנסה והוחלפה בפלטת קצה קשיחה: אזהרה עם הסיבה, ורק בצומת שהוחלף', () => {
    // אולם 30 מ' לפי הדוגמה של Steel Buildings in Europe. מוט התמיכה נגע כאן בבורג של הברך, עד שהמחולל הפסיק לשים תמיכות בגובה הברך
    const hall = { ...defaultParams(generatorOf('shed')), span: 30000, bays: Array(3).fill(7200), height: 6226, slope: 100 * Math.tan((5 * Math.PI) / 180), column: 'IPE500', rafter: 'IPE450', purlinStep: 1700, girtStep: 1900, fly: 1, flyCol: 2 };
    const clean = knees(shed(hall)); expect(clean.k.every((j) => j.type?.key === 'haunch')).toBe(true); expect(clean.m.issues.filter((i) => i.code === 'FIXITY')).toEqual([]);
    // צינור שנוגע בבורג של הברך, במסגרת אחת
    const x: Elem = { id: 'X1', role: 'beam', profile: 'SHS40x4', a: { x: 300, y: 7230, z: 5700 }, b: { x: 300, y: 7700, z: 5700 } }, { m, k } = knees(shed(hall, [x])), odd = k.filter((j) => j.type?.key !== 'haunch').map((j) => j.id).sort();
    expect(odd.length).toBeGreaterThan(0); expect(odd.length).toBeLessThan(k.length); const w = m.issues.filter((i) => i.code === 'FIXITY'); expect(w.map((i) => i.jointId).sort()).toEqual(odd); for (const i of w) { expect(i.severity).toBe('warning'); expect(i.message).toContain('נכנס לבורג'); }
  }, 60000);
  it('פרט שנקבע בכלל לכל הצמתים ואינו נכנס: נאמר שהוחלף', () => {
    const p = shed({ span: 30000, height: 6226, column: 'IPE500', rafter: 'IPE450', fly: 1, flyCol: 2 }), { m, k } = knees({ ...p, rules: { beamColumn: { type: 'haunch', params: { hH: 503, hL: 2740 } } } }), odd = k.filter((j) => j.type?.key !== 'haunch');
    expect(odd.length).toBeGreaterThan(0); for (const j of odd) expect(m.issues.some((i) => i.code === 'FIXITY' && i.jointId === j.id)).toBe(true);
  }, 60000);
});
