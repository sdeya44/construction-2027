import { describe, expect, it } from 'vitest';
import { withParam } from '../src/app/actions';
import { derive } from '../src/connect/engine';
import type { StructObj } from '../src/model/types';
import { buildStructure } from '../src/structures';
import { proj } from './results';

/** מסלול הכוח בחזית: כל עמוד חזית נשען על קורת הגג בצומת של הקשירה, ומוט לחיצה ממשיך ממנו עד מפתח הקשירה */
const loose = (o: StructObj): string[] => {
  const e = buildStructure(o).elems, k = (id: string) => id.slice(3), posts = e.filter((x) => /^G\d\./.test(k(x.id))), st = e.filter((x) => k(x.id).startsWith('ST')), br = e.filter((x) => k(x.id).startsWith('BR')), out: string[] = [];
  const ys = [...new Set(e.filter((x) => /^F/.test(k(x.id))).map((x) => Math.round(x.a.y)))].sort((a, b) => a - b), near = (x: number, y: number, p: { x: number; y: number }, r: number) => Math.abs(p.x - x) < r && Math.abs(p.y - y) < 5;
  const braced = new Set(br.map((x) => Math.min(x.a.y, x.b.y)));
  for (const p of posts) {
    const y0 = k(p.id).startsWith('G0') ? ys[0]! : ys[ys.length - 1]!, step = y0 === ys[0] ? 1 : -1; let y = y0, ok = false;
    for (let i = ys.indexOf(y0); ys[i + step] !== undefined; i += step) {
      const n = ys[i + step]!, s = st.find((q) => (near(p.a.x, y, q.a, 5) && near(p.a.x, n, q.b, 5)) || (near(p.a.x, y, q.b, 5) && near(p.a.x, n, q.a, 5))); if (!s) break;
      if (braced.has(Math.min(y, n)) && br.some((q) => near(p.a.x, y, q.a, 300) || near(p.a.x, y, q.b, 300)) && br.some((q) => near(p.a.x, n, q.a, 300) || near(p.a.x, n, q.b, 300))) { ok = true; break; } y = n;
    }
    // עמוד מתחת לרכס: מוט לחיצה משני צדיו, מחוץ לפלטות הרכס
    if (!ok && [-1, 1].every((d) => st.some((q) => near(p.a.x + d * 550, y0, q.a, 60) || near(p.a.x + d * 550, y0, q.b, 60)))) ok = true;
    if (!ok) out.push(p.id);
  }
  return out;
};
describe('עמודי החזית נתמכים בקשירת הגג', () => {
  const o = proj('shed').objects[0]!;
  it('סככת ברירת המחדל', () => { expect(loose(o)).toEqual([]); });
  const vs: [string, Record<string, number | string | number[]>][] = [['קשירה במפתח ראשון בלבד', { braced: 'first' }], ['מפתח 12 מ׳', { span: 12000 }], ['מפתח 30 מ׳', { span: 30000 }], ['חד-שיפועי', { roof: 'mono', span: 12000 }], ['שני מפתחים', { nspan: 2 }], ['מרווח 5 מ׳', { bays: [5000, 5000, 5000, 5000] }], ['מפתח אחד לאורך', { bays: [6000] }], ['עמודי חזית כל 4 מ׳', { postStep: 4000 }], ['שיפוע 25%', { slope: 25 }]];
  it.each(vs)('%s: כל עמוד נתמך, ואין בעיה חוסמת', (_n, f) => { const q = Object.entries(f).reduce((a, [k, v]) => withParam(a, k, v), o); expect(loose(q)).toEqual([]); expect(derive({ ...proj('shed'), objects: [q] }).issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]); });
  it('בלי קשירות אין מוטות', () => { expect(buildStructure(withParam(o, 'braced', 'none')).elems.some((e) => /\/ST/.test(e.id))).toBe(false); });
});
