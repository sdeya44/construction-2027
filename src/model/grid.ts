import { structureGrid } from '../structures';
import type { Grid, Project } from './types';

/** צירים אפקטיביים: צירי המבנים (מבנה בלי סיבוב) ואחריהם צירים שהמשתמש הוסיף */
export function effectiveGrid(p: Project): Grid {
  const xs: number[] = [], ys: number[] = [], zs = new Map<number, string>();
  for (const o of p.objects) {
    const g = structureGrid(o);
    xs.push(...g.x); ys.push(...g.y); g.z.forEach((z) => zs.set(Math.round(z), ''));
  }
  // ציר שהמשתמש הוסיף בלי שם מצטרף לרצף; ציר עם שם נשאר כפי שנקבע
  const own = (l: { label: string; pos: number }[]) => l.filter((a) => !a.label).map((a) => a.pos);
  xs.push(...own(p.grid.x)); ys.push(...own(p.grid.y));
  const uniq = (l: number[]) => [...l].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1]! > 50);
  const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
  return {
    x: [...uniq(xs).map((pos, i) => ({ label: letter(i), pos })), ...p.grid.x.filter((a) => a.label)],
    y: [...uniq(ys).map((pos, i) => ({ label: String(i + 1), pos })), ...p.grid.y.filter((a) => a.label)],
    levels: [...[...zs.keys()].sort((a, b) => a - b).map((z) => ({ label: '', z })), ...p.grid.levels],
  };
}

export function nearestAxis(list: { label: string; pos: number }[], v: number): string {
  let best = '', d = Infinity;
  for (const a of list) if (Math.abs(a.pos - v) < d) { d = Math.abs(a.pos - v); best = a.label; }
  return best;
}
