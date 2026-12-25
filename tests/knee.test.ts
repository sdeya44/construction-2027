import { describe, expect, it } from 'vitest';
import { derive } from '../src/connect/engine';
import type { Elem, Project } from '../src/model/types';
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
});
