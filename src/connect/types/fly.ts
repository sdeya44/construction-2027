import { add, cross, dot, scale, sub } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import type { ConnParams } from '../../model/types';
import { type Sec } from '../../profiles/sec';
import { type JointBuilder } from '../builder';
import { bolt, edge, edgeFor, holeD, P, thick, throat, up5, type CheckCtx, type ConnType } from '../conntype';
import { endPoint, view, type Site } from '../site';

/**
 * מוט תמיכה לאגף הפנימי: זוויתן שרגלו צמודה לגוף הפטה ומוברגת אליו, ובקצה השני מוברגת לאוזן שמרותכת לגוף ולאגף הפנימי של הנושא.
 * הבורג נמצא בקצה הציר של האלמנט. גב הרגל, פני גוף הפטה ופני האוזן באותו מישור.
 */
export const common = (s: Site) => { const a = view(s.sec), m = view(s.main!), at = endPoint(s.sec, s.end), D = scale(a.f.ex, s.end === 'a' ? 1 : -1), back = add(at, scale(a.f.u, -a.s.b / 2)); return { a, m, at, D, /** הבורג על גב הרגל */ back, n: a.f.u, S: a.s }; };
export const base = (s: Site): string | null => (!s.main ? 'חסר אלמנט נושא' : !view(s.sec).s.angle ? 'מיועד לזוויתן' : null);
/** קצה הזוויתן: מרחק e מהבורג, ולא במקום שבו נגמר הציר */
export const trim = (b: JointBuilder, q: ReturnType<typeof common>, e: number) => b.cut(q.a.m, b.site.end, add(q.at, scale(q.D, -e)), q.D);
/** בורג יחיד: גזירה, לחץ דופן, חתך נטו לפי 3.10.3 */
export function boltRows(r: Report, c: CheckCtx, S: Sec, N: number, T: number, other: { t: number; fu: number; e: number | null; thin: boolean; name: string }): void {
  const d = c.p.n('d'), e = c.p.n('e'), d0 = holeD(d), ms = C.steel(c.steel, S.tw);
  r.add('גזירת הבורג', N, C.Fv(d, c.grade), 'EN 1993-1-8 טבלה 3.4');
  r.add('לחץ דופן בזוויתן', N, C.Fb(d, c.grade, S.tw, ms.fu, e, null, S.h / 2, null), 'EN 1993-1-8 טבלה 3.4');
  r.add(`לחץ דופן ב${other.name}`, N, other.thin ? C.FbThin(d, other.t, other.fu, other.e ?? 3 * d) : C.Fb(d, c.grade, other.t, other.fu, other.e, null, other.e, null), other.thin ? 'EN 1993-1-3 טבלה 8.4' : 'EN 1993-1-8 טבלה 3.4', 'kN', other.thin ? `לפי fu=${other.fu}; יש לאמת מול תעודת הפטה` : undefined);
  if (T) r.add('זוויתן מחובר ברגל אחת, חתך נטו', T, C.angleNet(1, 0, S.tw, d0, S.h / 2, 0, ms.fu), 'EN 1993-1-8 3.10.3');
}
export const force = (c: CheckCtx, r: Report) => { const { T, C: K } = c.loads; if (T === undefined && K === undefined) { r.need('כוח במוט: מתיחה T או לחיצה C'); return null; } return { N: Math.max(T ?? 0, K ?? 0) * 1e3, T: (T ?? 0) * 1e3 }; };
export const boltD = (S: Sec) => (S.h < 65 ? 12 : 16);

export const flyWeb: ConnType = {
  key: 'flyWeb', carries: 'TC', name: 'בורג לגוף הפטה', desc: 'רגל הזוויתן צמודה לגוף הפטה ומוברגת אליו בבורג אחד.', families: ['fly'], params: [bolt, edge],
  defaults: (s) => { const d = boltD(view(s.sec).s); return { d, e: edgeFor(d) }; },
  fits(s) {
    const no = base(s); if (no) return no; const { m, n, back } = common(s);
    if (!m.s.cold && !(m.s.open && !m.s.isI)) return 'מיועד לפטה מפרופיל C, Z או U';
    if (Math.abs(dot(n, m.f.u)) < 0.98) return 'רגל הזוויתן אינה במישור גוף הפטה';
    // פני הגוף שהרגל צמודה אליהם
    const g = webGap(s); if (Math.abs(g) > 0.6) return `רווח של ${g.toFixed(1)} מ"מ בין הזוויתן לגוף הפטה`;
    return Math.abs(dot(sub(back, m.m.start), m.f.v)) > m.s.h / 2 - m.s.tw - 1.5 * holeD(12) ? 'הבורג מחוץ לגוף הפטה' : null;
  },
  build(b, p) {
    const q = common(b.site), d = p.n('d'), t = q.m.s.tw;
    b.bolt('B1', add(q.back, scale(q.n, q.S.tw)), scale(q.n, -1), d, q.S.tw + t, [q.a.m.id, q.m.m.id]); trim(b, q, p.n('e'));
  },
  check(c) {
    const r = new Report(), F = force(c, r); if (!F) return r.done(); const q = common(c.site), m = q.m, v = m.s.h / 2 - Math.abs(dot(sub(q.back, m.m.start), m.f.v));
    boltRows(r, c, q.S, F.N, F.T, { t: m.s.tw, fu: C.steel(m.m.material || c.steel, m.s.tw).fu, e: v, thin: m.s.tw <= 3, name: 'גוף הפטה' });
    return r.open('כיפוף מקומי של גוף הפטה מחוץ למישורו, מהאקסצנטריות של רגל הזוויתן').done();
  },
};
/** הרווח בין גב הרגל לפני גוף הפטה בצד שלה */
function webGap(s: Site): number {
  const { m, n, back } = common(s), o = m.m, u = dot(n, m.f.u) > 0 ? 1 : -1, wc = webU(m.s), r = dot(sub(back, o.start), m.f.u);
  return u * (r - wc) - m.s.tw / 2;
}
const webU = (S: Sec) => { const o = S.p.outline.outer.map((q) => q.u); return S.p.family === 'Z' ? 0 : Math.min(...o) + S.tw / 2; };

/** האוזן: בין גוף הנושא לאגף הפנימי */
function lug(s: Site, p: P) {
  const q = common(s), { m } = q, r = sub(q.back, m.m.start), v = dot(r, m.f.v), u = dot(r, m.f.u), sv = v < 0 ? -1 : 1, su = u < 0 ? -1 : 1, e = Math.max(p.n('e'), 1.5 * holeD(p.n('d')));
  // x מהגוף החוצה, y מהאגף הפנימי אל אמצע הקורה
  const x = Math.abs(u) - m.s.tw / 2, y = m.s.h / 2 - m.s.tf - Math.abs(v), X = scale(m.f.u, su), Y = scale(m.f.v, -sv), W = x + e, H = Math.min(y + e, m.s.h - 2 * m.s.tf - 5), k = up5(m.s.r + 5);
  return { ...q, x, y, X, Y, W, H, k, /** פינת הגוף והאגף, על מישור גב הרגל */ O: add(q.back, add(scale(X, -x), scale(Y, -y))), flange: Math.min(W, m.s.b / 2 - m.s.tw / 2) - k, web: H - k };
}
export const flyLug: ConnType = {
  key: 'flyLug', carries: 'TC', name: 'אוזן לאגף הפנימי', desc: 'פלטה שמרותכת במפעל לגוף ולאגף הפנימי של הקורה, והזוויתן מוברג אליה בבורג אחד.', families: ['fly'], params: [bolt, edge, thick('עובי האוזן'), throat],
  defaults: (s): ConnParams => { const d = boltD(view(s.sec).s); return { d, e: edgeFor(d), t: 8, a: 4 }; },
  fits(s) {
    const no = base(s); if (no) return no; const { m, n } = common(s);
    if (!m.s.isI) return 'מיועד לקורה או לעמוד מסוג I או H'; if (Math.abs(dot(n, m.f.ex)) < 0.98) return 'רגל הזוויתן אינה ניצבת לציר הנושא';
    const d = boltD(view(s.sec).s), q = lug(s, new P({ d, e: edgeFor(d) }));
    return q.x < 0 || q.y < 0 || q.H - q.y < edgeFor(d) ? 'קצה הזוויתן אינו בין אגפי הנושא' : q.y > m.s.h / 2 - m.s.tf ? 'קצה הזוויתן אינו ליד האגף הפנימי' : q.flange < 20 || q.web < 20 ? 'אין מקום לריתוך האוזן' : null;
  },
  build(b, p) {
    const q = lug(b.site, p), t = p.n('t'), d = p.n('d'), nx = scale(q.n, -1), right = dot(cross(q.X, q.Y), nx) > 0;
    const pts = [[q.k, 0], [q.W, 0], [q.W, q.H], [0, q.H], [0, q.k]] as [number, number][];
    const pl = b.plate({ key: 'l', desc: 'אוזן לתמיכת אגף', o: add(q.O, scale(nx, t / 2)), x: q.X, y: q.Y, t, contour: right ? pts : [...pts].reverse() });
    b.weld(q.m.m.id, pl.id, p.n('a'), b.at(pl, q.k, 0), b.at(pl, q.k + q.flange, 0), 2 * q.flange); b.weld(q.m.m.id, pl.id, p.n('a'), b.at(pl, 0, q.k), b.at(pl, 0, q.H), 2 * q.web);
    b.bolt('B1', add(q.back, scale(q.n, q.S.tw)), nx, d, q.S.tw + t, [q.a.m.id, pl.id]); trim(b, q, p.n('e'));
  },
  check(c) {
    const r = new Report(), F = force(c, r); if (!F) return r.done(); const q = lug(c.site, c.p), t = c.p.n('t'), mp = C.steel(c.steel, t), e = Math.min(q.W - q.x, q.H - q.y);
    boltRows(r, c, q.S, F.N, F.T, { t, fu: mp.fu, e, thin: false, name: 'אוזן' });
    // שני קווי ריתוך בצורת L, חלוקה אלסטית סביב המרכז
    const f = [F.N * dot(q.D, q.X), F.N * dot(q.D, q.Y)] as const, ln = [[q.k, 0, q.k + q.flange, 0], [0, q.k, 0, q.H]] as const, len = ln.map((l) => Math.hypot(l[2] - l[0], l[3] - l[1])), L = len[0]! + len[1]!, cx = ln.reduce((a, l, i) => a + ((l[0] + l[2]) / 2) * len[i]!, 0) / L, cy = ln.reduce((a, l, i) => a + ((l[1] + l[3]) / 2) * len[i]!, 0) / L;
    const Ip = ln.reduce((a, l, i) => a + len[i]! ** 3 / 12 + len[i]! * (((l[0] + l[2]) / 2 - cx) ** 2 + ((l[1] + l[3]) / 2 - cy) ** 2), 0), M = (q.x - cx) * f[1] - (q.y - cy) * f[0], w = Math.max(...ln.flatMap((l) => [[l[0], l[1]], [l[2], l[3]]]).map(([x, y]) => Math.hypot(f[0] / L - (M * (y! - cy)) / Ip, f[1] / L + (M * (x! - cx)) / Ip)));
    r.add('ריתוך האוזן', w, 2 * c.p.n('a') * C.fvw(mp), 'EN 1993-1-8 4.5.3.3', '', 'N/mm, חלוקה אלסטית');
    r.add('פלטת האוזן לאורך הריתוך', Math.sqrt(3) * w, (mp.fy * t) / C.GAMMA.M0, 'EN 1993-1-1 6.2.1(5)', '', 'N/mm, כאילו כל המאמץ הוא גזירה');
    return r.open('אקסצנטריות של חצי עובי בין הזוויתן לאוזן, ניצב לאוזן').done();
  },
};
