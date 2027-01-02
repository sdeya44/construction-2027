import { v3 } from '../core/vec';
import { sec } from '../profiles/sec';
import { railing, type Generator } from './kit';

/** גרם מדרגות ישר עם קורת ראש ועמודים אופציונליים */
export const stair: Generator = {
  key: 'stair', name: 'מדרגות', desc: 'גרם ישר: קורות אלכסון, שלחים, מעקה וקורת ראש',
  params: [
    { key: 'height', label: 'הפרש גובה', kind: 'm', def: 3000, min: 500, max: 6000, group: 'מידות' },
    { key: 'width', label: 'רוחב נקי', kind: 'mm', def: 1100, min: 600, max: 3000, group: 'מידות' },
    { key: 'rise', label: 'רום מבוקש', kind: 'mm', def: 170, min: 120, max: 220, group: 'מידות', hint: 'מותאם כך שכל הרומים שווים' },
    { key: 'going', label: 'שלח', kind: 'mm', def: 290, min: 220, max: 350, group: 'מידות' },
    { key: 'stringer', label: 'קורת אלכסון', kind: 'profile', def: 'UPN200', families: ['UPN', 'UPE', 'RHS', 'IPE'], group: 'שלד' },
    { key: 'tread', label: 'עובי שלח', kind: 'mm', def: 6, min: 4, max: 12, group: 'שלד' },
    { key: 'posts', label: 'עמודים בראש הגרם', kind: 'bool', def: true, group: 'שלד', hint: 'כבו אם הגרם נשען על מבנה קיים' },
    { key: 'post', label: 'עמוד', kind: 'profile', def: 'SHS100x5', families: ['SHS', 'RHS', 'HEA', 'HEB', 'IPE'], group: 'שלד', when: (p) => p.posts !== false },
    { key: 'rail', label: 'מעקה', kind: 'select', def: 'both', options: [{ v: 'both', label: 'שני הצדדים' }, { v: 'one', label: 'צד אחד' }, { v: 'none', label: 'ללא' }], group: 'תוספות' },
  ],
  build(b, p) {
    const Hh = p.num('height'), n = Math.max(2, Math.round(Hh / p.num('rise'))), r = Hh / n, g = p.num('going'), w = p.num('width');
    const st = p.str('stringer'), s = sec(st), tan = r / g, cos = 1 / Math.hypot(1, tan), ty = w / 2 + s.b / 2;
    const run = (n - 1) * g, drop = (s.h / 2 - 40) / cos;
    // קו אף השלחים מתחיל בשלח הראשון
    const z = (x: number) => r + x * tan - drop, x0 = -(r - drop) / tan, xE = run + 20;
    const zH = Hh - 5, hb = 'UPN200';
    // העמוד עומד מחוץ ללחי, גם כשהוא רחב. קורת הראש עוברת אותו כדי לשבת עליו.
    const ps = sec(p.str('post')), off = Math.max(150, Math.ceil(Math.max(ps.h, ps.b) / 2 + s.b / 2 + 10)), over = off + 150;
    for (const [i, y] of [[0, -ty], [1, ty]] as const) {
      // גב הפרופיל פונה לשלחים
      b.el(`S${i}`, 'stringer', st, v3(x0, y, 0), v3(xE, y, z(xE)), undefined, i === 0);
      if (p.str('rail') === 'both' || (p.str('rail') === 'one' && i === 1)) {
        const t = (x: number) => v3(x, y, z(x));
        railing(b, `R${i}`, t(Math.max(0, x0 + 300)), t(xE - 250), 900 + drop);
      }
      if (p.bool('posts')) b.el(`C${i}`, 'column', p.str('post'), v3(xE, y + Math.sign(y) * off, 0), v3(xE, y + Math.sign(y) * off, zH - sec(hb).h / 2));
    }
    b.el('H', 'beam', hb, v3(xE, -ty - over, zH - sec(hb).h / 2), v3(xE, ty + over, zH - sec(hb).h / 2));
    const tk = b.ids('T', Array.from({ length: n - 1 }, (_, i) => (i + 1) * r), 'start');
    for (let i = 0; i < n - 1; i++) {
      const t = p.num('tread'), x = i * g + g / 2, zz = (i + 1) * r - t / 2;
      b.el(`T${tk[i]!}`, 'tread', `PL${g}x${t}`, v3(x, -ty, zz), v3(x, ty, zz));
    }
    b.axes([0, xE], [], [0, Hh]);
  },
};
