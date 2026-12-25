import { derive } from '../../src/connect/engine';
import { casesOf } from '../../src/connect/forces';
import { withBasis } from '../../src/checks/code';
import { connType } from '../../src/connect/registry';
import { detailKey, newIntent, request } from '../../src/connect/studio';
import { newProject } from '../../src/model/defaults';
import type { ConnChoice, Elem, JointLoads, Project, StudioIntent } from '../../src/model/types';
import { withValues } from '../results';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const free = (...e: Omit<Elem, 'id'>[]): Project => { const p = newProject(); p.elements = e.map((x, i) => ({ ...x, id: `E${i}` })); p.basis = withValues(p.basis, { footL: 1200, footW: 1200, footH: 600, footKind: 'pad', baseKind: 'plate' }); return p; };
const col = (p: string): Omit<Elem, 'id'> => ({ role: 'column', profile: p, a: v(0, 0, 0), b: v(0, 0, 4000) });
const raf = (p: string, s: 1 | -1, up = 600): Omit<Elem, 'id'> => ({ role: 'rafter', profile: p, a: v(s * 4000, 0, 3000), b: v(0, 0, 3000 + up) });
const V: JointLoads = { V: 60, T: 0, C: 10, M: 0 }, M: JointLoads = { V: 40, T: 0, C: 20, M: 70, Mr: 20 };
/** צומת, סוג, כוחות. כל שורה היא מבנה אמיתי בתוכנה, בכיוונים ובזוויות שונים */
export const SCENES: Record<string, { p: Project; id: string; type: string; loads: JointLoads; intent?: Partial<StudioIntent> }> = {
  knee: { p: free(col('HEB260'), { role: 'rafter', profile: 'IPE330', a: v(0, 0, 3900), b: v(6000, 0, 4500) }), id: 'E1:a', type: 's.knee', loads: M },
  'knee-left': { p: free(col('HEB260'), { role: 'rafter', profile: 'IPE330', a: v(0, 0, 3900), b: v(-6000, 0, 4500) }), id: 'E1:a', type: 's.knee', loads: M },
  'knee-turned': { p: free({ ...col('HEB260'), up: v(Math.cos(0.7), Math.sin(0.7), 0) }, { role: 'rafter', profile: 'IPE330', a: v(0, 0, 3900), b: v(6000 * Math.cos(0.7), 6000 * Math.sin(0.7), 4500) }), id: 'E1:a', type: 's.knee', loads: M },
  'knee-plain': { p: free(col('HEA300'), { role: 'beam', profile: 'IPE400', a: v(5000, 0, 3000), b: v(0, 0, 3000) }), id: 'E1:b', type: 's.knee', loads: M, intent: { options: { haunch: false, stiff: true, top: true, bottom: true, mid: 1 } } },
  fin: { p: free(col('HEB300'), { role: 'beam', profile: 'IPE330', a: v(0, 0, 3000), b: v(5000, 0, 3000) }), id: 'E1:a', type: 's.fin', loads: V },
  'fin-rhs': { p: free(col('RHS200x120x8'), { role: 'beam', profile: 'IPE240', a: v(0, 0, 3000), b: v(0, 5000, 3000) }), id: 'E1:a', type: 's.fin', loads: { V: 30, T: 0, C: 0, M: 0 } },
  beam: { p: free({ role: 'beam', profile: 'IPE450', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'beam', profile: 'IPE300', a: v(0, 0, 3075), b: v(0, 4000, 3075) }), id: 'E1:a', type: 's.beam', loads: V },
  'beam-low': { p: free({ role: 'beam', profile: 'IPE450', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'beam', profile: 'IPE240', a: v(0, -4000, 3000), b: v(0, 0, 3000) }), id: 'E1:b', type: 's.beam', loads: { V: 30, T: 0, C: 0, M: 0 } },
  ridge: { p: free(raf('IPE330', -1), raf('IPE330', 1)), id: 'E0:b~E1:b', type: 's.ridge', loads: { V: 10, T: 0, C: 20, M: 50, Mr: 10 } },
  splice: { p: free({ role: 'beam', profile: 'IPE400', a: v(0, 0, 3000), b: v(4000, 0, 3000) }, { role: 'beam', profile: 'IPE400', a: v(4000, 0, 3000), b: v(9000, 0, 3000) }), id: 'E0:b~E1:a', type: 's.splice', loads: { V: 50, T: 0, C: 0, M: 60 } },
  base: { p: free(col('HEA240')), id: 'E0:a', type: 's.base', loads: { V: 10, T: 20, C: 200, M: 0 } },
  'base-rhs': { p: free(col('RHS200x120x8')), id: 'E0:a', type: 's.base', loads: { V: 5, T: 0, C: 100, M: 0 } },
  diagonal: { p: free({ ...col('HEB200') }, { role: 'brace', profile: 'CHS88.9x4', a: v(0, 0, 600), b: v(3000, 0, 3000) }), id: 'E1:a', type: 's.diagonal', loads: { T: 40, C: 0 } },
  'diagonal-down': { p: free({ ...col('HEB200') }, { role: 'brace', profile: 'RHS100x60x4', a: v(-3000, 0, 600), b: v(0, 0, 3000) }), id: 'E1:b', type: 's.diagonal', loads: { T: 40, C: 0 } },
  bframe: { p: free({ ...col('HEB240') }, { role: 'brace', profile: 'SHS80x4', a: v(0, 0, 600), b: v(3000, 0, 2600) }), id: 'E1:a', type: 's.bframe', loads: { T: 50, C: 0 } },
  purlin: { p: free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3500) }, { role: 'purlin', profile: 'C200x70x20x2.5', a: v(...at(3000, 6000, 500, 0, 0, 260, -3000)), b: v(...at(3000, 6000, 500, 0, 0, 260, 3000)), up: v(-500 / Math.hypot(6000, 500), 0, 6000 / Math.hypot(6000, 500)) }), id: 'E1@E0', type: 's.purlin', loads: { V: 8, T: 5, C: 0, Vy: 1.5 } },
  'purlin-z': { p: free({ role: 'rafter', profile: 'IPE300', a: v(3000, 0, 3000), b: v(-3000, 0, 3500) }, { role: 'purlin', profile: 'Z200x60x20x2', a: v(...at(3000, -6000, 500, 0, 0, 260, 3000)), b: v(...at(3000, -6000, 500, 0, 0, 260, -3000)), up: v(500 / Math.hypot(6000, 500), 0, 6000 / Math.hypot(6000, 500)) }), id: 'E1@E0', type: 's.purlin', loads: { V: 6, T: 0, C: 0, Vy: 1 } },
  'purlin-rhs': { p: free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'purlin', profile: 'RHS100x50x4', a: v(0, -3000, 3210), b: v(0, 3000, 3210) }), id: 'E1@E0', type: 's.purlinrhs', loads: { V: 8, T: 0, C: 0, Vy: 1 } },
};
/** נקודה על קורה משופעת שעוברת ב-x=0, בגובה z0+dz/2, ומעליה off בניצב */
function at(_x: number, dx: number, dz: number, _t: number, _u: number, off: number, y: number): [number, number, number] { const L = Math.hypot(dx, dz), n = dx > 0 ? 1 : -1; return [(-dz / L) * off * n, y, 3000 + dz / 2 + ((dx * n) / L) * off]; }

export const intentOf = (k: string): StudioIntent => ({ ...newIntent(SCENES[k]!.type), ...SCENES[k]!.intent });
/** הפרויקט עם הבחירה והכוחות, והבקשה שהתוכנה שולחת למחולל */
export function prepare(k: string, base = SCENES[k]!.p) {
  const s = SCENES[k]!, choice: ConnChoice = { type: s.type, studio: intentOf(k) }, p: Project = { ...base, joints: { [s.id]: choice }, loads: { [s.id]: s.loads } }, m = derive(p), j = m.joints.get(s.id); if (!j) throw new Error(`הצומת ${s.id} לא זוהה: ${[...m.joints.keys()].join(', ')}`);
  return withBasis(p.basis, () => ({ p, m, j, key: detailKey(j.site, choice.studio!), req: request(p, j.site, choice.studio!, casesOf(p, j.site, connType(s.type)!, choice, false)) }));
}
