import type { DerivedModel, Member, Project } from '../model/types';
import type { Fabrication } from './marks';
import { effectiveGrid, nearestAxis } from '../model/grid';

/** מיקום קריא לאדם: צירים ומפלס, לשרטוטי הקמה ולרשימות */
export function memberLocation(m: Member, p: Project): string {
  const g = effectiveGrid(p);
  const span = (list: { label: string; pos: number }[], a: number, b: number) => {
    const x = nearestAxis(list, a), y = nearestAxis(list, b);
    return x === y ? x : `${x}–${y}`;
  };
  const x = span(g.x, m.start.x, m.end.x), y = span(g.y, m.start.y, m.end.y);
  const z = Math.min(m.start.z, m.end.z) / 1000;
  const at = [x, y].filter(Boolean).join('/');
  return `${at ? `ציר ${at}, ` : ''}מפלס ${z >= 0 ? '+' : ''}${z.toFixed(2)}`;
}

export function assemblyLocations(p: Project, d: DerivedModel, fab: Fabrication): Map<string, string> {
  const by = new Map<string, Set<string>>();
  for (const a of fab.assemblies) {
    const part = fab.byPart.get(a.main), m = part && d.byId.get(part.memberId);
    if (!m) continue;
    if (!by.has(a.mark)) by.set(a.mark, new Set());
    by.get(a.mark)!.add(memberLocation(m, p));
  }
  return new Map([...by].map(([k, v]) => [k, [...v].join('; ')]));
}
