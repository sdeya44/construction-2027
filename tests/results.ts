import { setValue, type DesignBasis, type Value } from '../src/basis';
import { buildAnalysisModel, type AnalysisModel } from '../src/analysis/model';
import { asked, localRoles } from '../src/analysis/contract';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { Project, Sag } from '../src/model/types';
import { defaultParams, generatorOf } from '../src/structures';
import { coverage } from '../src/checks/coverage';
import { buildEnvelope } from '../src/envelope';
import { makeExternal } from '../src/external';

/** סככה חלשה, שלא עומדת בבדיקות. הבדיקות נבנו עליה, ולכן היא קבועה ואינה תלויה בברירת המחדל של התוכנה */
export const WEAK = { column: 'HEA240', rafter: 'IPE330', purlin: 'Z200x80x20x2', girt: 'C150x50x20x2', post: 'IPE240', flyP: 'L50x5', fly: 0, hang: false, lines: 0, girtTop: false };
export const paramsOf = (gen: string) => ({ ...defaultParams(generatorOf(gen)), ...(gen === 'shed' ? WEAK : {}) });
/** בסיס שמעביר מומנט ויסוד בודד. הבדיקות שנבנו עליהם אינן תלויות בברירת המחדל */
export const RIGID = { baseKind: 'plate', footKind: 'pad' } as const;
export const proj = (gen: string, f: Partial<Project> = {}, rot = 0): Project => { const g = generatorOf(gen); return { ...newProject(), objects: [{ id: 'S1', gen, name: g.name, origin: { x: 0, y: 0, z: 0 }, rot, params: paramsOf(gen) }], ...(gen === 'shed' ? { basis: withValues(newProject().basis, RIGID) } : {}), ...f }; };
export type Row = { joint: string; member: string; combo: string; N: number; Vy: number; Vz: number; Mx: number; My: number; Mz: number };
/** קובץ תוצאות מלא למודל, במבנה שהמנוע מחזיר. הכוחות קטנים ואינם תוצאה של חישוב. */
export function resultsOf(M: AnalysisModel) {
  const cs = M.combos!, role = new Map(localRoles(M)), asks = (c: (typeof cs)[number], k: string) => asked(c.only, role.get(k));
  return {
    format: 'k27-forces/1', units: { force: 'kN', moment: 'kNm' }, engine: { name: 'OpenSees', version: '3' }, modelKey: M.modelKey, loadsKey: M.loadsKey as string | undefined, inputKey: M.inputKey as string | undefined,
    ends: cs.filter((c) => c.kind === 'uls').flatMap((c) => M.ends.filter((e) => asks(c, e.member)).map((e): Row => ({ joint: e.joint, member: e.member, combo: c.id, N: 1, Vy: 0, Vz: 1, Mx: 0, My: 0, Mz: 0 }))),
    members: Object.fromEntries(M.track.map((k) => { const l = M.elements.filter((e) => e.member === k), x = [l[0]!.x0, l[l.length - 1]!.x1]; return [k, { x, f: Object.fromEntries(cs.filter((c) => c.kind === 'uls' && asks(c, k)).map((c) => [c.id, [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0]])) }]; })) as Record<string, { x: number[]; f: Record<string, number[]> }>,
    defl: Object.fromEntries(M.spans.map((s): [string, Sag] => [s.id, { role: s.role, members: s.members, L: s.L, tip: s.tip, v: [-1, 'S1', 0], r: [1, 'S1', 0], vv: [-1, 'S1', 0], vr: [1, 'S1', 0], ...(s.role === 'column' ? { top: [1, 'S1', Math.round(s.L)] as Sag['v'] } : {}) }])),
    report: { status: 'ok', check: 'PyNite', reasons: [] as string[], facts: [], notes: [], combos: cs.map((c) => ({ id: c.id, kind: c.kind, text: '', ok: true, ...(c.only ? { only: c.only } : {}), d: 1, drift: 0.001 })) } as { status: string; check: string; reasons: string[]; facts: never[]; notes: never[]; combos: { id: string; kind: string; text: string; ok: boolean }[] } | undefined,
  };
}
export const resultsFor = (p: Project) => resultsOf(buildAnalysisModel(p, derive(p)).model);
/** ערכים שקבע המתכנן, עם מקור */
export const withValues = (b: DesignBasis, v: Record<string, Value>, source = 'בדיקה'): DesignBasis => Object.entries(v).reduce((q, [id, x]) => setValue(q, id, x, source, 'בודק', '2026-01-01T00:00:00Z'), b);
/** מסמך חיצוני שסוגר את כל הבדיקות שהתוכנה לא השלימה, לבדיקות של מסלול הייצור */
export const DOC = { name: 'calc.pdf', size: 4, sha256: '00', data: 'JVBERg==' };
export function closed(p: Project, m = derive(p)): Project {
  const checks = coverage(m, buildEnvelope(p, m.surfaces)).filter((c) => c.state !== 'pass' && c.state !== 'na').map((c) => c.id);
  return { ...p, external: [makeExternal({ ...p, external: [] }, m, { group: true, checks, items: [], combos: 'כל הצירופים', clause: 'הכול', edition: 'EN', by: 'מתכנן', license: '', ref: 'תיק חישובים', file: DOC })] };
}
