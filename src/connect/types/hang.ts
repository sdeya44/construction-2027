import { add, cross, dot, scale, sub } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import type { Sec } from '../../profiles/sec';
import { rect } from '../builder';
import { bolt, edge, edgeFor, holeD, HW, P, thick, throat, type ConnType } from '../conntype';
import { endPoint, view, type Site } from '../site';
import { base, boltD, boltRows, common, force, trim } from './fly';

/** תחום האגף בצד נתון של פרופיל C או Z, במערכת החתך. side: כיוון v */
export function flangeAt(S: Sec, side: 1 | -1): [number, number] { const u = S.p.outline.outer.filter((q) => Math.abs(q.v - (side * S.h) / 2) < 0.6).map((q) => q.u); return [Math.min(...u), Math.max(...u)]; }
/** הבורג ביחס לאגף הפטה: v מרחק גב הזוויתן מפני האגף, e מרחק לשפת האגף */
function onFlange(s: Site) {
  const q = common(s), r = sub(q.back, q.m.m.start), v = dot(r, q.m.f.v), side = v < 0 ? -1 : 1, [a, b] = flangeAt(q.m.s, side), u = dot(r, q.m.f.u); return { ...q, gap: Math.abs(v) - q.m.s.h / 2, e: Math.min(u - a, b - u), /** לשפה החופשית. בפרופיל Z הצד השני הוא גוף הפטה, ואין שם שפה */ free: q.m.s.p.family === 'Z' ? (Math.abs(a) > Math.abs(b) ? u - a : b - u) : Math.min(u - a, b - u), out: dot(q.n, scale(q.m.f.v, side)) };
}
/**
 * מוט תלייה: זוויתן שרגלו צמודה לאגף הפנימי של פטה, ובורג אחד. אותו פרט למוט האנכי ולאלכסון.
 */
export const hangBolt: ConnType = {
  key: 'hangBolt', carries: 'TC', name: 'בורג לאגף הפטה', desc: 'רגל הזוויתן צמודה לאגף הפנימי של הפטה, ובורג אחד דרך שניהם.', families: ['hang'], params: [bolt, edge],
  defaults: (s) => { const d = boltD(common(s).S); return { d, e: edgeFor(d) }; },
  fits(s) {
    const no = base(s); if (no) return no; const q = onFlange(s), d = boltD(q.S);
    if (!q.m.s.cold) return 'מיועד לפטה מפרופיל C או Z';
    if (q.out < 0.98) return 'רגל הזוויתן אינה מקבילה לאגף הפטה';
    if (Math.abs(q.gap) > 0.6) return `רווח של ${q.gap.toFixed(1)} מ"מ בין הזוויתן לאגף הפטה`;
    return q.e < Math.max(1.5 * holeD(d), HW[d]!.D / 2 + q.m.s.tw) ? 'אגף הפטה צר מדי לבורג' : null;
  },
  build(b, p) { const q = common(b.site), d = p.n('d'), t = q.m.s.tw; b.bolt('B1', add(q.back, scale(q.n, q.S.tw)), scale(q.n, -1), d, q.S.tw + t, [q.a.m.id, q.m.m.id]); trim(b, q, p.n('e')); },
  check(c) {
    const r = new Report(), F = force(c, r); if (!F) return r.done(); const q = onFlange(c.site);
    boltRows(r, c, q.S, F.N, F.T, { t: q.m.s.tw, fu: C.steel(q.m.m.material || c.steel, q.m.s.tw).fu, e: q.free, thin: q.m.s.tw <= 3, name: 'אגף הפטה' });
    return r.open('פיתול הפטה: המשקל של החיפוי פועל באגף החיצוני, והתלייה באגף הפנימי').done();
  },
};

/**
 * האוזן שמתחת לקורה ניצבת לציר הקורה, והרגל השנייה של הזוויתן מוברגת אליה. כך היא נמצאת מתחת לאגף גם כשפטות הקיר מחוץ לו.
 * x מציר הקורה החוצה, y מפני האגף התחתון כלפי מטה.
 */
function lug(s: Site, p: P) {
  const a = view(s.sec), m = view(s.main!), at = endPoint(s.sec, s.end), D = scale(a.f.ex, s.end === 'a' ? 1 : -1), n = scale(a.f.v, -1), back = add(at, scale(n, a.s.h / 2)), r = sub(back, m.m.start), side = dot(r, m.f.v) < 0 ? -1 : 1, Y = D, cos = Math.abs(dot(Y, m.f.v)), u = dot(r, m.f.u), X = scale(m.f.u, u < 0 ? -1 : 1);
  const y = (Math.abs(dot(r, m.f.v)) - m.s.h / 2) / Math.max(cos, 0.1), x = Math.abs(u), e = p.n('e'), w0 = m.s.tw / 2 + 5, w1 = Math.min(m.s.b / 2 - 5, x + e);
  return { a, m, at, D, n, back, S: a.s, X, Y, x, y, e, side, cos, w0, w1, W: w1 - w0, xe: x + e, H: y + e, /** פני הפלטה הצמודים לזוויתן, על ציר הקורה */ O: add(back, add(scale(Y, -y), scale(X, -x))) };
}
export const hangLug: ConnType = {
  key: 'hangLug', carries: 'TC', name: 'אוזן מתחת לקורה', desc: 'פלטה שמרותכת במפעל לאגף התחתון של קורת הגג, ניצב לציר שלה, והזוויתן מוברג אליה בבורג אחד.', families: ['hang'], params: [bolt, edge, thick('עובי האוזן'), throat],
  defaults: (s) => { const d = boltD(common(s).S); return { d, e: edgeFor(d), t: 8, a: 4 }; },
  fits(s) {
    const no = base(s); if (no) return no; const m = view(s.main!), d = boltD(common(s).S);
    if (!m.s.isI) return 'מיועד לקורה מסוג I או H'; const q = lug(s, new P({ d, e: edgeFor(d) }));
    if (Math.abs(dot(q.a.f.u, m.f.u)) < 0.98 || q.cos < 0.9396) return 'מיועד לקורה בשיפוע של עד 20 מעלות, שהפטות מקבילות לה';
    return q.y < edgeFor(d) + 10 ? 'קצה הזוויתן קרוב מדי לאגף הקורה' : q.y > 200 ? 'קצה הזוויתן רחוק מדי מהקורה' : q.x - m.s.b / 2 > 80 ? 'פטות הקיר רחוקות מדי מאגף הקורה' : q.W < 40 ? 'אין מקום לריתוך האוזן' : null;
  },
  build(b, p) {
    const q = lug(b.site, p), t = p.n('t'), d = p.n('d'), mid = add(q.O, scale(q.n, t / 2)), lift = (Math.abs(dot(sub(mid, q.m.m.start), q.m.f.v)) - q.m.s.h / 2 - Math.max(0, (t / 2) * Math.sqrt(1 - q.cos ** 2) - 0.8)) / q.cos, pts = rect(q.w0, 0, q.xe, q.H + lift), right = dot(cross(q.X, q.Y), q.n) > 0;
    const pl = b.plate({ key: 'l', desc: 'אוזן לתליית פטות', /* אמצע עובי הפלטה נוגע באגף המשופע. בשיפוע תלול היא יורדת מעט, כדי שהפינה לא תחדור לאגף */ o: add(mid, scale(q.Y, -lift)), x: q.X, y: q.Y, t, contour: right ? pts : [...pts].reverse() });
    b.weld(q.m.m.id, pl.id, p.n('a'), b.at(pl, q.w0, 0), b.at(pl, q.w1, 0), 2 * q.W);
    b.bolt('B1', add(q.back, scale(q.n, -q.S.tw)), q.n, d, q.S.tw + t, [q.a.m.id, pl.id]); b.cut(q.a.m, b.site.end, add(q.at, scale(q.D, -p.n('e'))), q.D);
  },
  check(c) {
    const r = new Report(), F = force(c, r); if (!F) return r.done(); const q = lug(c.site, c.p), t = c.p.n('t'), mp = C.steel(c.steel, t), Mi = F.N * Math.abs(q.x - (q.w0 + q.w1) / 2), Mo = (F.N * (t + q.S.tw)) / 2;
    boltRows(r, c, q.S, F.N, F.T, { t, fu: mp.fu, e: c.p.n('e'), thin: false, name: 'אוזן' });
    r.add('כיפוף האוזן בבסיס', F.N / (q.W * t * mp.fy) + (4 * Mi) / (t * q.W ** 2 * mp.fy) + (4 * Mo) / (q.W * t * t * mp.fy), 1 / C.GAMMA.M0, 'EN 1993-1-1 6.2.9.1', '', 'חיבור ליניארי של כל הרכיבים');
    r.add('ריתוך האוזן לקורה', F.N / (2 * q.W) + (3 * Mi) / q.W ** 2 + Mo / (t * q.W), c.p.n('a') * C.fvw(mp), 'EN 1993-1-8 4.5.3.3', '', 'N/mm לאורך הריתוך');
    return r.open('כיפוף מקומי של אגף הקורה מעל האוזן').done();
  },
};
