import type { JointState } from '../../connect/engine';
import { dot, sub } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import type { ForceSet, Member } from '../../model/types';
import { sec } from '../../profiles/sec';
import { steel } from '../ec3';
import type { Gamma } from './ec3-member';
import { flyCos } from './fly';
import type { MemberReport, MemberRow } from './members';
import { modes, thinGeo, thinSection } from './thin';

/*
 * פטות C ו-Z לפי EN 1993-1-3: חוזק חתך בלבד. היציבות אינה מחושבת, ונאמר במפורש היכן האגף החופשי לחוץ.
 * נבדקים שני גבולות: החיפוי מונע תזוזה לצד, או אין ריסון. כשל בראשון הוא כשל. עמידה רק בראשון היא "אין מסקנה", כי ריסון החיפוי אינו במודל.
 * האנליזה מזניחה את מכפלת האינרציה של Z. בקורה פשוטה המומנט אינו תלוי בה, והמאמץ בגבול השני מחושב איתה.
 */
const NAME = { held: 'חתך אפקטיבי, עם ריסון צידי מהחיפוי', free: 'חתך אפקטיבי, בלי ריסון צידי', V: 'גזירת הגוף', prop: 'כוח התמיכה מהמוט לאגף הקורה' };
const p0 = (x: number) => `${(x * 100).toFixed(0)}%`;
export function purlinReports(members: Member[], joints: Map<string, JointState>, f: NonNullable<ForceSet['members']>, g: Gamma, defSteel: string, main: Map<string, MemberReport>): Map<string, MemberReport> {
  const out = new Map<string, MemberReport>(), seats = new Map<string, { t: number; cleat: boolean }[]>(), legs: { id: string; pur: Member; t: number }[] = [];
  for (const J of joints.values()) {
    const s = J.site; if (!J.type) continue;
    if (J.family === 'seat') for (const q of [s.sec, s.sec2]) if (q) (seats.get(q.id) ?? seats.set(q.id, []).get(q.id)!).push({ t: dot(sub(s.p, q.start), localFrame(q).ex), cleat: ['cleatPlate', 'cleatAngle'].includes(J.type.key) && Number(J.params.rows) >= 2 });
    if (J.family === 'fly' && s.main && ['purlin', 'girt'].includes(s.main.role!)) legs.push({ id: s.sec.id, pur: s.main, t: s.t });
  }
  for (const q of members) {
    const F = f[q.id]; if (!q.role || !F || !sec(q.profile).cold) continue;
    const S = sec(q.profile), geo = thinGeo(q.profile), rows = new Map<string, MemberRow>(), open: string[] = [], put = (k: keyof typeof NAME, ref: string, util: number, combo: string, detail: string) => { const o = rows.get(k); if (!o || util > o.util) rows.set(k, { name: NAME[k], ref, util, combo, detail }); };
    const end = (status: MemberReport['status'], util = 0) => out.set(q.id, { id: q.id, status, util, rows: status === 'none' && !rows.size ? [] : [...rows.values()].sort((a, b) => b.util - a.util), cls: 4, L: null, open });
    if (typeof geo === 'string') { open.push(`${q.profile}: ${geo}`); end('none'); continue; }
    let fy: number; try { fy = steel(q.material || defSteel, S.tw).fy; } catch (e) { open.push((e as Error).message); end('none'); continue; }
    const tip = { M: 0, combo: '' }, push = { N: 0, combo: '' }; let free = { u: 0, combo: '', text: '' };
    for (const [c, a] of Object.entries(F.f)) F.x.forEach((x, i) => {
      const [N, Vy, Vz, Mx, My, Mz] = [0, 1, 2, 3, 4, 5].map((k) => a[6 * i + k]! * (k > 2 ? 1e6 : 1e3)) as [number, number, number, number, number, number], r = thinSection(q.profile, geo, fy, g, { x, N, Vy, Vz, Mx, My, Mz }), T = () => `x=${(x / 1e3).toFixed(2)} m, N=${(N / 1e3).toFixed(1)} kN, My=${(My / 1e6).toFixed(2)}, Mz=${(Mz / 1e6).toFixed(2)} kNm`;
      if (r.held > (rows.get('held')?.util ?? -1)) put('held', 'EN 1993-1-3 6.1.8, 6.1.9', r.held, c, T()); if (r.free > free.u) free = { u: r.free, combo: c, text: T() }; if (r.shear > (rows.get('V')?.util ?? -1)) put('V', 'EN 1993-1-3 6.1.5', r.shear, c, `x=${(x / 1e3).toFixed(2)} m, Vz=${(Vz / 1e3).toFixed(1)}, Vy=${(Vy / 1e3).toFixed(1)} kN`);
      if (My > tip.M) Object.assign(tip, { M: My, combo: c }); if (-N > push.N) Object.assign(push, { N: -N, combo: c });
    });
    // הכוח שהמוט מחזיר לפטה, לבדו: רכיב לאורך הפטה ורכיב ניצב, בקורה פשוטה בין שני סמכים
    const m = modes(q.profile, geo, fy), at = (seats.get(q.id) ?? []).map((s) => s.t).sort((a, b) => a - b);
    for (const l of legs) if (l.pur.id === q.id) {
      const h = main.get(l.id)?.restraint, L = members.find((x) => x.id === l.id); if (!h?.N || !L) continue; const a = Math.max(...at.filter((t) => t <= l.t)), b = Math.min(...at.filter((t) => t > l.t)); if (!Number.isFinite(a) || !Number.isFinite(b)) { open.push('כוח התמיכה מהמוט: הפטה אינה נשענת בשני צדדיו'); continue; }
      const cos = flyCos(localFrame(L).ex, localFrame(q).ex), M = (h.N * Math.sqrt(1 - cos * cos) * (l.t - a) * (b - l.t)) / (b - a); put('prop', 'EN 1993-1-1 6.3.5.2(3)B, EN 1993-1-3 6.1.9', (M / Math.min(...m.My.Wv) + (h.N * cos) / m.N.A) / (fy / g.M0), h.combo, `N=${(h.N / 1e3).toFixed(1)} kN במוט, M=${(M / 1e6).toFixed(2)} kNm`);
    }
    const hard = Math.max(...[...rows.values()].map((r) => r.util));
    if (tip.M > 1e4) open.push(`קריסה צידית-פיתולית לא נבדקה. בצירוף ${tip.combo} נלחץ האגף שהחיפוי אינו מחזיק, ${(tip.M / 1e6).toFixed(1)} kNm. לפי EN 1993-1-3 סעיף 10.1 נדרשים נתוני החיפוי וההברגה`); else open.push('קריסה צידית-פיתולית לא נבדקה');
    if (push.N > 100) open.push(`קריסה בלחיצה לא נבדקה: ${(push.N / 1e3).toFixed(1)} kN בצירוף ${push.combo}`);
    open.push(at.length && seats.get(q.id)!.every((s) => s.cleat) ? 'מעיכת הגוף בסמך אינה נדרשת: התגובה עוברת בתושבת שמוברגת לגוף ונבדקת לכולה, 6.1.7.1(3)' : 'מעיכת הגוף בסמך לא נבדקה');
    open.push('פיתול ועיוות מלוכד מעומס שאינו עובר במרכז הגזירה לא נבדקו'); open.push(`הנחות: fy=${fy} לפי דרגת הפלדה של האלמנט, רדיוס כיפוף 1.5t, והעובי ${S.tw} מ"מ הוא של הפלדה בלי הציפוי. קדחי הברגים לא הופחתו`);
    if (!(hard <= 1 + 1e-9)) end('fail', hard);
    else if (free.u > 1) { open.unshift(`עם ריסון צידי מלא מהחיפוי הניצול ${p0(rows.get('held')!.util)}, ובלי ריסון ${p0(free.u)} (${free.combo}). הריסון אינו במודל, ולכן אין מסקנה`); end('none', hard); }
    else { put('free', 'EN 1993-1-3 6.1.8, 6.1.9', free.u, free.combo, free.text); end('partial', Math.max(hard, free.u)); }
  }
  return out;
}
