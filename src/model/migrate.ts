import { structureIds } from '../structures';
import { recommendedCode } from './defaults';
import type { Project } from './types';

/** מחליף מזהי אלמנטים בתוך מזהה מורכב: צומת (a~b, a@b, a*b, a:end), חלק של אלמנט מפוצל (a~2) ואלמנט ששוחרר ממבנה (a') */
export function renameId(id: string, map: Map<string, string>): string {
  return id.split(/([~@*:])/).map((t) => { const m = /^(.*?)('*)$/.exec(t)!; return (map.get(m[1]!) ?? m[1]!) + m[2]!; }).join('');
}
/**
 * קובץ מגרסה 1: כמה מזהים נבנו ממספר סידורי. המבנה נבנה פעמיים, בשם הישן ובשם החדש, והסדר זהה.
 * הפונקציה אינה משנה את הקלט.
 */
export function migrate1(o: Partial<Project>, stock: number): Partial<Project> {
  const map = new Map<string, string>();
  for (const x of Array.isArray(o.objects) ? o.objects : []) for (const [a, b] of structureIds(x, stock)) if (a !== b) map.set(a, b);
  const keys = <T,>(r: Record<string, T> | undefined): Record<string, T> => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [renameId(k, map), v]));
  return {
    ...o, schemaVersion: 2, overrides: keys(o.overrides), joints: keys(o.joints), loads: keys(o.loads), splices: keys(o.splices), forces: null, fixity: {},
    ...(Array.isArray(o.elements) ? { elements: o.elements.map((e) => ({ ...e, id: renameId(e.id, map) })) } : {}),
    ...(o.settings ? { settings: { ...o.settings, code: recommendedCode() } } : {}),
  };
}
