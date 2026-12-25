import type { JointState } from '../../connect/engine';
import { add, cross, dot, len, norm, scale, sub, v3, type Vec3 } from '../../core/vec';
import { faceJoint } from '../../connect/conntype';
import { localFrame } from '../../geometry/frame';

export type JointView = 'iso' | 'front' | 'end' | 'top';
/** מאיפה מסתכלים על צומת, מהמרכז אל המצלמה. אותו כיוון בתצוגה הראשית ובתמונות הספרייה */
export function jointDir(j: JointState, view: JointView): Vec3 {
  const s = j.site, X = s.dir, /** בהמשך ישר שני הצירים מקבילים, ואין מהם מישור */ side = s.main ? cross(X, norm(sub(s.main.end, s.main.start))) : v3(0, 0, 0), z = len(side) > 0.05 ? norm(side) : Math.abs(X.y) > 0.7 ? v3(1, 0, 0) : v3(0, -1, 0);
  const off = j.plates.reduce((a, q) => a + (Math.abs(dot(q.n, z)) > 0.9 ? dot(sub(q.o, s.p), z) : 0), 0), sg = Math.abs(off) > 3 ? Math.sign(off) : Math.abs(z.z) > 0.7 ? Math.sign(z.z) : z.y > 0.3 || (Math.abs(z.y) <= 0.3 && z.x > 0) ? -1 : 1;
  const rod = rodDir(j, z); if (rod && (view === 'iso' || view === 'front')) return norm(rod[view]);
  return norm(view === 'front' ? scale(z, sg) : view === 'end' ? add(X, v3(0, 0, 0.001)) : view === 'top' ? add(scale(z, 0.001 * sg), v3(0, 0, 1)) : add(add(scale(z, sg), scale(X, 0.55)), v3(0, 0, Math.abs(z.z) > 0.7 ? 0 : 0.45)));
}
/** מוט תמיכה או תלייה: מהצד שבו הוא נמצא ומהצד הפתוח של הזוויתן, אחרת גוף הקורה מסתיר אותו */
function rodDir(j: JointState, z: Vec3): { iso: Vec3; front: Vec3 } | null {
  const s = j.site;
  if (s.family === 'hang') { const w = localFrame(s.sec).u; return s.main?.role !== 'girt' ? { iso: add(add(scale(w, -1), scale(z, 0.6)), v3(0, 0, -0.5)), front: scale(w, -1) } : { iso: add(add(w, scale(z, 0.5)), v3(0, 0, 0.3)), front: w }; }
  if (s.family === 'fly') { const f = localFrame(s.sec), o = s.sec.start, h = v3(o.x - s.sec.end.x, o.y - s.sec.end.y, 0); return { iso: add(add(norm(h), scale(f.u, 0.9)), v3(0, 0, 0.15)), front: f.u }; }
  return null;
}

/** כיוון התמונה בספרייה: באלכסון מלמעלה, מהצד שבו נמצאות הפלטות */
export function pictureDir(j: JointState): Vec3 {
  const s = j.site, up = v3(0, 0, 1), rod = rodDir(j, v3(0, -1, 0)); if (rod) return jointDir(j, 'iso');
  const f = localFrame(s.sec), flat = (q: Vec3): Vec3 | null => { const h = v3(q.x, q.y, 0); return len(h) > 0.2 ? norm(h) : null; };
  // הציר האופקי של התמונה: לאורך האלמנט המתחבר. בעמוד: לאורך הקורה שמעליו, או בניצב לאגף
  const X = flat(s.family === 'seat' ? f.ex : s.dir) ?? (s.main && flat(sub(s.main.end, s.main.start))) ?? flat(f.v) ?? v3(1, 0, 0), S = cross(up, X), mix = (a: number, b: number, c: number) => norm(add(add(scale(X, a), scale(S, b)), scale(up, c)));
  const seat = s.family === 'seat', mid = scale(add(s.sec.start, s.sec.end), 0.5), from = seat ? mid : s.p, steel = (j.b?.parts ?? []).filter((q) => q.kind === 'plate' || q.kind === 'cleat').map((q) => scale(add(q.start, q.end), 0.5)), /** בפטה הצד נמדד בניצב לגוף, אחרת שיפוע הגג מזיז אותו */ w = seat ? scale(f.u, Math.sign(dot(f.u, S)) || 1) : S, side = steel.reduce((a, q) => a + dot(sub(q, from), w), 0) / (steel.length || 1), sg = Math.abs(side) > 3 ? Math.sign(side) : -1;
  if (s.family === 'cross' && s.main) { const n = cross(X, up), k = Math.sign(dot(sub(mid, scale(add(s.main.start, s.main.end), 0.5)), n)) || 1; return norm(add(scale(n, k), add(scale(X, 0.55), v3(0, 0, 0.3)))); }
  if (seat && s.main?.role === 'column') return norm(add(add(scale(s.dir, 1), scale(X, 0.6)), v3(0, 0, (steel.reduce((a, q) => a + q.z - mid.z, 0) < -1 ? -1 : 1) * 0.55)));
  // שתי פטות: מהצד הפתוח, שבו השנייה אינה מוצגת
  if (seat) return mix(s.sec2 ? -0.9 * Math.sign(dot(sub(mid, s.p), X)) : -0.9, sg, 0.5);
  if (s.family === 'brace' && s.main && s.main.role !== 'column') return mix(0.5, sg, 1);
  if (s.family === 'beamColumn' && faceJoint(s).face.kind === 'web') return mix(1, 0.55 * sg, 0.6);
  return s.family === 'web' ? mix(0.35, sg, 0.6) : s.family === 'base' ? mix(0.8, -1, 0.55) : mix(0.7, sg, 0.5);
}

/** סימונים שנופלים זה על זה מתרחקים, כדי שכל מספר ייקרא. k: יחס הגובה לרוחב של יחידות המידה */
export function apart(l: [number, number][], need: number, k = 1): void {
  for (let r = 0; r < 40; r++) for (let i = 0; i < l.length; i++) for (let n = i + 1; n < l.length; n++) {
    const a = l[i]!, b = l[n]!, dx = b[0] - a[0], dy = (b[1] - a[1]) * k, d = Math.hypot(dx, dy); if (d >= need) continue;
    const ux = d > 1e-4 ? dx / d : 1, uy = d > 1e-4 ? dy / d : 0, m = (need - d) / 2 + 1e-4; a[0] -= ux * m; b[0] += ux * m; a[1] -= (uy * m) / k; b[1] += (uy * m) / k;
  }
}
