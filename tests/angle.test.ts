import { describe, expect, it } from 'vitest';
import { jointDir, pictureDir } from '../src/app/view/angle';
import { fitsAt, relation, RELATIONS, sample } from '../src/connect/arrange';
import { derive } from '../src/connect/engine';
import { localFrame } from '../src/geometry/frame';
import { dot, scale, sub, add } from '../src/core/vec';

const at = (key: string, type?: string) => { const r = relation(key), s = sample(r, r.pa, r.pb); return derive({ ...s.local, joints: type ? { [s.id!]: { type } } : {} }, true).joints.get(s.id!)!; };
const real = RELATIONS.filter((r) => r.family);
describe('כיוון המבט על צומת', () => {
  it('בכל צורת מפגש ובכל מבט יש כיוון תקין, גם בהמשך ישר', () => { for (const r of real) for (const v of ['iso', 'front', 'end', 'top'] as const) { const d = jointDir(at(r.key), v); expect(Math.hypot(d.x, d.y, d.z), `${r.key} ${v}`).toBeCloseTo(1, 6); } });
  it('בתמונה: כיוון תקין לכל פרט, ולא לאורך האלמנט המתחבר', () => { for (const r of real) { const j = at(r.key); for (const f of fitsAt(j.site)) if (!f.why) { const q = derive({ ...sample(r, r.pa, r.pb).local, joints: { [j.id]: f.choice } }, true).joints.get(j.id)!, d = pictureDir(q); expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6); expect(Math.abs(dot(d, q.site.sec.role === 'column' ? { x: 0, y: 0, z: 1 } : q.site.dir)), `${r.key} ${f.key}`).toBeLessThan(0.93); } } });
  it('הפלטה בצד המצלמה ולא מאחורי הגוף', () => { for (const [k, t] of [['beamColF', 'fin'], ['beamBeam', 'fin'], ['purlinBeam', 'cleatPlate'], ['girtCol', 'cleatPlate'], ['purlinBeam', 'cleatAngle'], ['girtCol', 'cleatAngle']] as const) { const j = at(k, t), q = j.b!.parts.find((x) => x.kind === 'plate' || x.kind === 'cleat')!, w = localFrame(j.site.sec).u, p = { o: scale(add(q.start, q.end), 0.5), n: j.plates[0]?.n ?? w }, mid = scale(add(j.site.sec.start, j.site.sec.end), 0.5), ax = scale(p.n, Math.sign(dot(sub(p.o, mid), p.n))); expect(dot(pictureDir(j), ax), `${k} ${t}`).toBeGreaterThan(0.2); } });
});
