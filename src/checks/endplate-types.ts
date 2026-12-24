import * as C from './ec3';

export interface ISecPair { beam: C.ISec; /** null = שתי פלטות קצה זו מול זו (רכס או המשך) */ col: C.ISec | null; steel: string }

/** לחץ דופן לבורג בשכבה הדקה מבין פלטת הקצה ואגף העמוד */
export function bearingCap(i: { col: C.ISec | null; tp: number; d: number; grade: string; gauge: number }, mp: C.Mat, mc: C.Mat, ys: number[]): number {
  const p = i.col && ys.length > 1 ? Math.min(...ys.slice(1).map((y, k) => ys[k]! - y)) : 3 * C.holeD(i.d);
  return C.Fb(i.d, i.grade, i.col ? Math.min(i.tp, i.col.tf) : i.tp, Math.min(mp.fu, mc.fu), null, p, null, i.gauge);
}
