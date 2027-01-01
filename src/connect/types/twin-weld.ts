import { add, dot, scale, sub } from '../../core/vec';
import * as C from '../../checks/ec3';
import { Report } from '../../checks/report';
import { faceJoint, mm, throat, type ConnType } from '../conntype';
import { mateId } from '../twin';
import type { Site } from '../site';

/** רוחב המוט בכיוון המרווח, ואורך התפר. המוט נוגע בשני הגופים, ובכל צד שני תפרים לאורכו */
const wide = (s: Site) => { const j = faceJoint(s), u = j.m.f.u; return Math.abs(dot(j.s.f.v, u)) > 0.7 ? j.s.s.h : j.s.s.b; };
const seamOf = (s: Site, lap: number, a: number) => Math.max(0, lap / faceJoint(s).cos - 2 * a);

/** מוט מסבך שנכנס בין שני פרופילי U ומרותך לגוף של שניהם. נבדק מול צומת 1 ב-SX017a */
export const twinWeld: ConnType = {
  key: 'twinWeld', carries: 'VTC', takes: ['Vy', 'Mz'], pinned: true, name: 'ריתוך בין שני הפרופילים', desc: 'מוט המסבך נכנס למרווח של המיתר הכפול ומרותך לגוף של שני הפרופילים.',
  families: ['web'], params: [throat, mm('lap', 'עומק הכניסה למיתר', 30, 400)],
  defaults: (s) => { const m = faceJoint(s).m.s; return { a: 4, lap: Math.round(m.h * 0.5 / 5) * 5 }; },
  fits(s) {
    const g = s.main?.twin?.gap; if (!g) return 'מיועד למיתר כפול'; const j = faceJoint(s), w = wide(s);
    if (j.face.kind !== 'flange' || Math.abs(dot(s.dir, j.m.f.u)) > 0.02) return 'המוט אינו במישור המיתר'; if (j.s.s.round) return 'למוט עגול אין פאה שטוחה מול הגוף';
    if (j.cos < 0.3) return 'הזווית חדה מדי'; return w > g + 0.5 ? `המוט רחב מהמרווח: ${w} מול ${g} מ"מ` : w < g - 3 ? `המוט צר מהמרווח: ${w} מול ${g} מ"מ` : null;
  },
  build(b, p) {
    const s = b.site, j = faceJoint(s), lap = p.n('lap'), L = seamOf(s, lap, p.n('a')), g = s.main!.twin!.gap / 2; if (lap > j.m.s.h - 10) throw new Error('עומק הכניסה גדול מגובה המיתר');
    b.cut(j.s.m, s.end, add(j.O, scale(j.face.N, -lap)), j.face.N);
    for (const [id, k] of [[j.m.m.id, 1], [mateId(j.m.m.id), -1]] as const) { const o = add(j.O, scale(j.m.f.u, k * g - dot(sub(j.O, s.p), j.m.f.u))); b.weld(j.s.m.id, id, p.n('a'), o, add(o, scale(j.dir, -lap / j.cos)), 2 * L); }
  },
  check({ site, p, loads, steel }) {
    const r = new Report(), w = wide(site), N = Math.hypot(Math.max(loads.T ?? 0, loads.C ?? 0) + (2e3 * (loads.Mz ?? 0)) / w, loads.V ?? 0), a = p.n('a'), j = faceJoint(site); if (loads.T === undefined && loads.C === undefined) return r.need('כוח באלמנט (T או C)').done();
    const L = seamOf(site, p.n('lap'), a), t = Math.min(j.s.s.tf, j.m.s.tw); if (L < Math.max(30, 6 * a)) return r.add('תפר קצר מהמינימום', N * 1e3, 0, 'EN 1993-1-8 4.5.1').done();
    r.add('ריתוך לשני הגופים', N * 1e3, 4 * L * a * C.fvw(C.steel(steel, t)), 'EN 1993-1-8 4.5.3.3', 'kN', `4 תפרים של ${L.toFixed(0)} מ"מ${loads.Mz ? `. המומנט מחוץ למישור הוא זוג כוחות במרחק ${w} מ"מ, והצד העמוס קובע` : ''}`);
    r.add('גזירה בגוף המיתר לצד התפרים', N * 1e3, 4 * L * C.shearGross(j.m.s.tw, C.steel(steel, j.m.s.tw).fy), 'EN 1993-1-1 6.2.6');
    r.open('אקסצנטריות בין צירי המוטות בצומת', 'מאמץ לא אחיד בקצה המוט: רק הפאות שנוגעות בגוף מרותכות'); return r.done();
  },
};
