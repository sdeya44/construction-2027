import { add, dot, norm, scale, sub, v3 } from '../../core/vec';
import { flag, mm, type ConnType } from '../conntype';
import { endPoint, view } from '../site';
import { refPoint } from '../comps';
import { pairOf } from './endplates';

/**
 * פרט חופשי: הסוג קובע רק איך נחתך קצה האלמנט. כל השאר הוא רכיבים שהמשתמש מוסיף (comps.ts).
 */
export const custom: ConnType = {
  key: 'custom', name: 'פרט חופשי', desc: 'מתחילים מאלמנטים נקיים ומרכיבים פלטות, זוויתנים, צלעות וברגים.',
  families: ['base', 'beamColumn', 'beamBeam', 'apex', 'splice', 'cap', 'brace', 'web', 'seat'],
  params: [mm('gap', 'מרחק הקצה מהנושא', 0, 1500, 1), { key: 'd', label: 'בורג', kind: 'bolt' }, flag('square', 'קצה ישר', 'חיתוך ניצב לאלמנט, במקום במקביל לפאת הנושא')],
  defaults: (s) => { const h = view(s.sec).s.h; return { gap: s.family === 'base' ? 0 : 10, d: h < 130 ? 12 : h < 230 ? 16 : 20, square: false }; },
  fits: (s) => (s.family === 'cross' ? 'לא מתאים להצטלבות' : null), carries: 'VTCM',
  build(b, p) {
    const s = b.site, g = p.n('gap'), O = refPoint(s);
    if (s.family === 'seat') return;
    if (s.family === 'apex' || s.family === 'splice') {
      const q = pairOf(s), cut = (m: typeof s.sec, end: 'a' | 'b', dir: typeof q.N, sg: number) => b.cut(m, end, add(q.O, scale(p.b('square') ? dir : scale(q.N, sg), g / 2)), p.b('square') ? dir : q.N);
      cut(q.a.m, s.end, s.dir, 1); cut(q.b.m, s.mainEnd!, scale(q.b.f.ex, s.mainEnd === 'a' ? 1 : -1), -1); return;
    }
    if (s.family === 'base') { const e = endPoint(s.sec, s.end); b.cut(s.sec, s.end, add(e, v3(0, 0, g)), p.b('square') ? s.dir : v3(0, 0, 1)); return; }
    const N = p.b('square') ? s.dir : normalToFace(s);
    b.cut(s.sec, s.end, add(O, scale(N, g)), N);
  },
};
function normalToFace(s: Parameters<ConnType['fits']>[0]) {
  const f = view(s.main!).f, d = s.dir, side = Math.abs(dot(d, f.v)) >= Math.abs(dot(d, f.u)) ? f.v : f.u, r = view(s.main!).s.round ? sub(d, scale(f.ex, dot(d, f.ex))) : scale(side, Math.sign(dot(d, side)) || 1);
  return norm(r);
}
