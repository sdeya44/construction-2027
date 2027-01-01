import { add, cross, dot, norm, scale, sub } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import { faceJoint, throat, type ConnType } from '../conntype';
import { endPoint, view, type Site } from '../site';

/** קו ריתוך מלבני סביב צינור, או סביב כל פרופיל של מיתר כפול */
const boxed = (s: Site) => { const S = view(s.sec).s; return !!s.sec.twin || (S.hollow && !S.round); };
/** מודול החתך של קו הריתוך לכפיפה מחוץ למישור, מ"מ² לכל מ"מ גרון */
const lineW = (s: Site) => { const S = view(s.sec).s, I = S.b ** 3 / 6 + (S.h * S.b * S.b) / 2, g = s.sec.twin?.gap; return g === undefined ? (2 * I) / S.b : (2 * (I + 2 * (S.h + S.b) * ((g + S.b) / 2) ** 2)) / (g / 2 + S.b); };
/** ריתוך ישיר: הקצה נחתך לפי פאת הנושא (מישור, או אוכף בין צינורות עגולים) */
export const weld: ConnType = {
  key: 'weld', carries: 'VTC', takes: (s) => (s.family === 'beamColumn' && s.sec.role === 'chord' && boxed(s) ? ['Vy', 'Mx', 'Mz'] : s.family === 'web' && s.main?.role === 'chord' ? ['Vy'] : []), name: 'ריתוך ישיר', desc: 'הקצה נחתך לפי צורת הנושא ומרותך סביב. מסבכים, מעקות, מדרגות ועמודונים.',
  families: ['web', 'cap', 'beamColumn', 'beamBeam', 'brace'], params: [throat],
  defaults: (s) => ({ a: Math.max(3, Math.min(8, Math.ceil(0.7 * Math.min(view(s.sec).s.tw, 10)))) }),
  fits(s) {
    const j = faceJoint(s);
    if (j.cos < 0.3) return 'הזווית חדה מדי לריתוך סביב';
    if (j.s.s.p.family === 'PL') return null;
    if (j.face.kind === 'web' && !j.enters) return 'האלמנט גבוה מהמרווח בין אגפי הנושא';
    if (j.face.kind === 'round' && !j.s.s.round && j.s.s.b > 0.95 * j.m.s.h) return 'האלמנט רחב מהצינור הנושא';
    return null;
  },
  build(b, p) {
    const j = faceJoint(b.site), S = j.s.s, tube = j.face.kind === 'round';
    // קצה שטוח על צינור עגול: החיתוך נכנס עד שהפאה נוגעת בצינור בשפות
    const depth = tube && !S.round ? j.m.s.h / 2 - Math.sqrt(Math.max(0, (j.m.s.h / 2) ** 2 - (Math.min(S.b, j.m.s.h * 0.9) / 2) ** 2)) : 0;
    const pt = add(j.O, scale(j.face.N, -depth));
    if (b.site.sec2) {
      const e0 = endPoint(j.s.m, b.site.end), h = Math.max(S.h, S.b) / 2;
      const s = Math.max(...[b.site.main!, b.site.sec2].map((main) => { const q = faceJoint({ ...b.site, main }); return dot(sub(q.O, e0), j.dir) + h * Math.tan(Math.acos(Math.min(1, q.cos))); }));
      b.cut(j.s.m, b.site.end, add(e0, scale(j.dir, s)), j.dir);
    } else b.cut(j.s.m, b.site.end, pt, j.face.N, tube && S.round ? { p: b.site.p, axis: j.m.f.ex, r: j.m.s.h / 2 } : undefined);
    const h = S.h / 2 / Math.max(0.3, j.cos), per = (j.s.m.twin ? 2 : 1) * (S.round ? Math.PI * S.h : S.p.family === 'PL' ? 2 * S.b : 2 * (S.h + S.b));
    const side = norm(cross(j.dir, Math.abs(dot(j.dir, j.m.f.ex)) < 0.95 ? cross(j.dir, j.m.f.ex) : j.ax.Y));
    b.weld(j.s.m.id, j.m.m.id, p.n('a'), add(j.O, scale(sub(side, scale(j.face.N, dot(side, j.face.N))), -h)), add(j.O, scale(sub(side, scale(j.face.N, dot(side, j.face.N))), h)), per);
    if (S.hollow) b.notes.push('בצינור סגור: קדח ניקוז ואוורור לפני גלוון');
  },
  check({ site, p, loads, steel }) {
    const r = new Report(), j = faceJoint(site), S = j.s.s, V = loads.V, N = Math.max(loads.T ?? 0, loads.C ?? 0);
    if (loads.V === undefined && loads.T === undefined && loads.C === undefined) return r.need('כוח באלמנט (T או C, ו-V)').done();
    const per = (j.s.m.twin ? 2 : 1) * (S.round ? Math.PI * S.h : S.p.family === 'PL' ? 2 * S.b : 2 * (S.h + S.b));
    r.add('ריתוך היקפי', Math.hypot(V ?? 0, N) * 1e3, per * p.n('a') * C.fvw(C.steel(steel, S.tw)), 'EN 1993-1-8 4.5.3.3');
    if (loads.Mz || loads.Vy || loads.Mx) {
      // פיתול: בצינור זרם גזירה סביב ההיקף, ובמיתר כפול זוג כוחות בין שני הפרופילים
      const g = site.sec.twin?.gap, tw = ((loads.Mx ?? 0) * 1e6) / (g === undefined ? 2 * S.h * S.b : 2 * (S.h + S.b) * (g + S.b)), f = Math.hypot((N * 1e3) / per + ((loads.Mz ?? 0) * 1e6) / lineW(site), Math.hypot(V ?? 0, loads.Vy ?? 0) * 1e3 / per + tw);
      r.add('ריתוך היקפי עם מומנט מחוץ למישור ופיתול', f, p.n('a') * C.fvw(C.steel(steel, S.tw)), 'EN 1993-1-8 4.5.3.3', '', 'N/mm לאורך התפר');
    }
    if (j.m.s.hollow) r.open('כשל פני הנושא החלול ופיצול הצומת (EN 1993-1-8 פרק 7)'); else r.open('כיפוף מקומי בדופן הנושא');
    r.open('חפיפה או אקסצנטריות בין אלכסונים סמוכים בצומת');
    if (loads.M) r.open('מומנט בריתוך לא נבדק');
    return r.done();
  },
};
