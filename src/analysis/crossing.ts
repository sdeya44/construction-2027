import type { AnalysisModel } from './model';

let last: { key: string; out: [string, string][] } | null = null;
/** צומת שנופל על אלמנט שאינו מחובר אליו: [צומת, אלמנט]. המנוע מסרב למודל כזה, adapters.crossing_nodes, וכאן זה נאמר לפני ההרצה */
export function crossing(M: AnalysisModel): [string, string][] {
  if (last?.key === M.inputKey && M.inputKey) return last.out;
  const K = Object.entries(M.nodes), tied = new Set(M.links.flatMap((l) => [`${l.i}|${l.j}`, `${l.j}|${l.i}`])), out: [string, string][] = [];
  for (const e of [...M.elements, ...M.links]) {
    const a = M.nodes[e.i]!, b = M.nodes[e.j]!, x = b[0]! - a[0]!, y = b[1]! - a[1]!, z = b[2]! - a[2]!, L = Math.hypot(x, y, z);
    for (const [k, q] of K) {
      const px = q[0]! - a[0]!, py = q[1]! - a[1]!, pz = q[2]! - a[2]!, t = (px * x + py * y + pz * z) / L; if (!(t > 0.5 && t < L - 0.5)) continue; const s = t / L;
      if (Math.hypot(px - s * x, py - s * y, pz - s * z) < 0.5 && k !== e.i && k !== e.j && !tied.has(`${k}|${e.i}`) && !tied.has(`${k}|${e.j}`)) out.push([k, 'member' in e ? e.member : e.id]);
    }
  }
  last = { key: M.inputKey, out }; return out;
}
