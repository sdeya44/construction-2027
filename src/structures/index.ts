import type { Elem, StructObj } from '../model/types';
import { retire } from './axes';
import { Builder, Reader, type Built, type Generator, type Params } from './kit';
import { shed } from './shed';
import { building, platform, rack, tower } from './frames';
import { arch, canopy, truss } from './roofs';
import { stair } from './stair';

export type { Built, Generator, ParamDef, Params, Surface } from './kit';

export const GENERATORS: Generator[] = [shed, building, platform, stair, truss, canopy, rack, arch, tower];
export const generatorOf = (key: string): Generator => {
  const g = GENERATORS.find((x) => x.key === key);
  if (!g) throw new Error(`מחולל לא מוכר: ${key}`);
  return g;
};
export const defaultParams = (g: Generator): Params => Object.fromEntries(g.params.map((d) => [d.key, d.def]));

const cache = new WeakMap<StructObj, { stock: number; built: Built }>();
/** המבנה כולו נגזר מהפרמטרים. אובייקט שלא השתנה אינו מחושב שוב. */
export function buildStructure(o: StructObj, stock = 12000): Built {
  const hit = cache.get(o);
  if (hit && hit.stock === stock) return hit.built;
  const g = generatorOf(o.gen), b = new Builder(o, stock);
  g.build(b, new Reader(o, g.params));
  const built: Built = { issues: b.issues, elems: b.elems, surfaces: b.surfaces, grid: b.grid };
  cache.set(o, { stock, built });
  return built;
}
/** אותו מבנה אחרי שינוי, כשכל קו שנשאר במקומו שומר על המזהה שלו. נקרא בכל שינוי שיכול לשנות את מספר האלמנטים. */
export function keepIds(old: StructObj, now: StructObj, stock = 12000, stockNow = stock): StructObj {
  const g = GENERATORS.find((x) => x.key === now.gen); if (!g || old.gen !== now.gen) return now;
  const a = new Builder(old, stock); g.build(a, new Reader(old, g.params));
  const b = new Builder(now, stockNow, false, a.lines); g.build(b, new Reader(now, g.params));
  const axes = Object.fromEntries(Object.entries(now.axes ?? {}).filter(([k, x]) => !k.startsWith('~') || (!x.ids.length && !b.lines.has(k.slice(1)))));
  for (const [k, l] of a.lines) if (!b.lines.has(k)) axes[`~${k}`] = retire(l);
  // נשמר רק מה ששונה ממספור לפי הסדר
  for (const [k, l] of b.lines) { const base = k.endsWith(':u') ? 1 : 0; if (l.next !== l.ids.length + base || l.ids.some((x, i) => x !== String(i + base)) || l.gone?.length) axes[`~${k}`] = { ids: l.ids, next: l.next, ...(l.gone?.length ? { gone: l.gone } : {}) }; }
  return Object.keys(axes).length || now.axes ? { ...now, axes } : now;
}
/** מזהה ישן מול מזהה נוכחי של כל אלמנט, לקבצים מגרסה 1 */
export function structureIds(o: StructObj, stock = 12000): [string, string][] {
  const g = GENERATORS.find((x) => x.key === o.gen); if (!g) return [];
  const was = new Builder(o, stock, true); g.build(was, new Reader(o, g.params, true));
  return buildStructure(o, stock).elems.map((e, i) => [was.elems[i]!.id, e.id]);
}
export const structureGrid = (o: StructObj) => buildStructure(o).grid;
export type { Elem };
