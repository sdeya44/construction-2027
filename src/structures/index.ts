import type { Elem, StructObj } from '../model/types';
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
  g.build(b, new Reader(o.params, g.params));
  const built: Built = { elems: b.elems, surfaces: b.surfaces, grid: b.grid };
  cache.set(o, { stock, built });
  return built;
}
export const structureGrid = (o: StructObj) => buildStructure(o).grid;
export type { Elem };
