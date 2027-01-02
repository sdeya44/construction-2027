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
  'lib-cleats': { p: free(col('HEB260'), { role: 'beam', profile: 'IPE300', a: v(0, 0, 3000), b: v(5000, 0, 3000) }), id: 'E1:a', type: 's.lib.cleat-col-flange', loads: { V: 50, T: 0, C: 0, M: 0 } },
  'lib-end-plate': { p: free(col('HEB300'), { role: 'beam', profile: 'IPE400', a: v(-6000, 0, 3000), b: v(0, 0, 3000) }), id: 'E1:b', type: 's.lib.bc-ep-both', loads: { V: 50, T: 0, C: 10, M: 60, Mr: 20 } },
  'lib-splice': { p: free({ role: 'beam', profile: 'IPE400', a: v(0, 0, 3000), b: v(4000, 0, 3000) }, { role: 'beam', profile: 'IPE400', a: v(4000, 0, 3000), b: v(9000, 0, 3000) }), id: 'E0:b~E1:a', type: 's.lib.bb-ep-flush', loads: { V: 50, T: 0, C: 0, M: 40, Mr: 10 } },
};
/** כל מחבר מהספרייה על צומת אחד לפחות שהוא מיועד לו */
const wide = (x: number, z = 3000, y = 0) => ({ a: v(0, 0, 3000), b: v(x, y, z) }), I300 = (x = 5000): Omit<Elem, 'id'> => ({ role: 'beam', profile: 'IPE300', ...wide(x) }), turned = (p: string): Omit<Elem, 'id'> => ({ ...col(p), up: v(0, 1, 0) }), through = (p: string): Omit<Elem, 'id'> => ({ role: 'beam', profile: p, a: v(0, -3000, 3000), b: v(0, 3000, 3000) });
const pair = (p: string, q = p): Omit<Elem, 'id'>[] => [{ role: 'column', profile: p, a: v(0, 0, 0), b: v(0, 0, 4000) }, { role: 'column', profile: q, a: v(0, 0, 4000), b: v(0, 0, 8000) }], line = (p: string): Omit<Elem, 'id'>[] => [{ role: 'beam', profile: p, a: v(0, 0, 3000), b: v(4000, 0, 3000) }, { role: 'beam', profile: p, a: v(4000, 0, 3000), b: v(9000, 0, 3000) }];
const MOMENT: JointLoads = { V: 30, T: 0, C: 10, M: 8, Mr: 3 }, SHEAR: JointLoads = { V: 25, T: 0, C: 0, M: 0 }, slab = (p: string) => [{ p: free(col(p)), id: 'E0:a', loads: { V: 5, T: 10, C: 200, M: 0 } as JointLoads }];
const sides = (c: string, l = SHEAR) => [5000, -5000].map((x) => ({ p: free(col(c), I300(x)), id: 'E1:a', loads: l })), web = (c: string, l = SHEAR) => [{ p: free(turned(c), I300()), id: 'E1:a', loads: l }], top = [{ p: free(through('IPE450'), { role: 'beam', profile: 'IPE300', a: v(0, 0, 3075), b: v(5000, 0, 3075) }), id: 'E1:a', loads: SHEAR }];
const inline = (...l: Omit<Elem, 'id'>[]) => ({ p: free(...l), id: 'E0:b~E1:a', loads: { V: 20, T: 0, C: 10, M: 6, Mr: 2 } as JointLoads }), brace = (m: string, b: string, to: ReturnType<typeof v>) => [{ p: free(through(m), { role: 'brace', profile: b, a: v(0, 0, 3000), b: to }), id: 'E1:a', loads: { T: 15, C: 0 } as JointLoads }];
const purlin = ['C200x60x20x2.5', 'Z200x60x20x2'].map((q) => ({ p: free({ role: 'rafter', profile: 'IPE300', a: v(-3000, 0, 3000), b: v(3000, 0, 3000) }, { role: 'purlin', profile: q, a: v(0, -3000, 3260), b: v(0, 3000, 3260) }), id: 'E1@E0', loads: { V: 2, T: 0, C: 0, Vy: 0.3 } as JointLoads }));
export function libScenes(id: string): { p: Project; id: string; loads: JointLoads }[] {
  if (id === 'base-chs') return slab('CHS219.1x6'); if (id === 'base-rhs') return slab('RHS200x150x8'); if (id.startsWith('base-')) return slab('HEB200');
  if (id === 'tube-t') return brace('RHS120x120x6', 'RHS80x80x4', v(0, 2000, 5500)); if (id === 'tube-chs-rhs') return brace('RHS120x120x6', 'CHS88.9x4', v(0, 2000, 5500)); if (id === 'strut-chs') return brace('IPE330', 'CHS114.3x5', v(4000, 0, 3000));
  if (id === 'splice-beam-inner') return [inline(...line('HEB300'))]; if (id === 'tube-splice-rhs') return [inline(...line('RHS150x150x6'))]; if (id === 'tube-splice-chs') return [inline(...line('CHS168.3x6'))]; if (id === 'cc-ep-size') return [inline(...pair('HEB300', 'HEB200'))]; if (id.startsWith('cc-') || id.startsWith('splice-column')) return [inline(...pair('HEB300'))]; if (id.startsWith('splice-') || id.startsWith('bb-')) return [inline(...line('IPE400'))];
  if (id === 'purlin-angle' || id === 'girt-angle') return purlin; if (id.endsWith('-beam-beam')) return top; if (id === 'tube-beam-ep') return [{ p: free(col('HEB200'), { role: 'beam', profile: 'RHS160x80x5', ...wide(5000) }), id: 'E1:a', loads: MOMENT }]; if (id === 'fin-skew') return [1500, -1500].map((y) => ({ p: free(col('HEB260'), { role: 'beam', profile: 'IPE300', ...wide(5000, 3000, y) }), id: 'E1:a', loads: SHEAR }));
  if (id === 'bc-ep-web') return web('HEB260', MOMENT); if (id === 'ep-col-web' || id === 'cleat-col-web') return web('HEB400'); if (id === 'seat-col-web') return web('HEB260', { ...SHEAR, V: 12 }); if (id === 'seat-col-flange') return sides('HEB260', { ...SHEAR, V: 12 }); if (id.endsWith('-web')) return web('HEB260'); if (id.startsWith('bc-') || id === 'web-doubler') return sides('HEB260', MOMENT); return sides('HEB260');
}
/** נקודה על קורה משופעת שעוברת ב-x=0, בגובה z0+dz/2, ומעליה off בניצב */
function at(_x: number, dx: number, dz: number, _t: number, _u: number, off: number, y: number): [number, number, number] { const L = Math.hypot(dx, dz), n = dx > 0 ? 1 : -1; return [(-dz / L) * off * n, y, 3000 + dz / 2 + ((dx * n) / L) * off]; }

export const intentOf = (k: string): StudioIntent => ({ ...newIntent(SCENES[k]!.type), ...SCENES[k]!.intent });
/** הפרויקט עם הבחירה והכוחות, והבקשה שהתוכנה שולחת למחולל */
export function prepare(k: string, base = SCENES[k]!.p, s: { id: string; type: string; loads: JointLoads } = SCENES[k]!) {
  const choice: ConnChoice = { type: s.type, studio: SCENES[k] ? intentOf(k) : newIntent(s.type) }, p: Project = { ...base, joints: { [s.id]: choice }, loads: { [s.id]: s.loads } }, m = derive(p), j = m.joints.get(s.id); if (!j) throw new Error(`הצומת ${s.id} לא זוהה: ${[...m.joints.keys()].join(', ')}`);
  return withBasis(p.basis, () => ({ p, m, j, key: detailKey(j.site, choice.studio!), req: request(p, j.site, choice.studio!, casesOf(p, j.site, connType(s.type)!, choice, false)) }));
}
