import { dot, sub } from '../core/vec';
import type { FabPart, Member } from '../model/types';
import { localFrame } from './frame';
import { memberSolid } from './solid';

/** תחום האלמנט לאורך צירו (t ביחס לנקודת ההתחלה), כולל חיתוכי קצה. */
export function axialExtent(m: Member): { tMin: number; tMax: number } {
  const f = localFrame(m);
  if (!m.startCut && !m.endCut && !m.saddle) return { tMin: 0, tMax: f.length };
  const s = memberSolid(m);
  const tMin = Math.min(...s.startRing.map((p) => dot(sub(p, m.start), f.ex)));
  const tMax = Math.max(...s.endRing.map((p) => dot(sub(p, m.start), f.ex)));
  return { tMin, tMax };
}

/** כל אלמנט הוא חלק ייצור אחד: חיבור המשך מפצל את האלמנט עוד לפני זיהוי הצמתים. */
export function buildParts(members: Member[]): FabPart[] {
  return members.filter((m) => m.kind !== 'bolt' && m.kind !== 'anchor').map((m) => {
    const { tMin, tMax } = axialExtent(m);
    return { id: `${m.id}.P1`, memberId: m.id, index: 1, t0: tMin, t1: tMax, length: tMax - tMin, profile: m.profile, material: m.material };
  });
}
