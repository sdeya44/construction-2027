import type { JointState } from '../../connect/engine';
import { add, dot, len, scale, sub, type Vec3 } from '../../core/vec';
import { faceJoint, P } from '../../connect/conntype';
import { localFrame } from '../../geometry/frame';
import type { BucklingInput, ForceSet, Member } from '../../model/types';
import { sec } from '../../profiles/sec';
import { fvw, steel } from '../ec3';
import { chiLT, crossSection, flangeW, sectionClass, stability, type Gamma, type Station } from './ec3-member';
import { battenRd, modules, pairSection, pairStability } from './builtup';
import { angleStrut, braceForce, flyCos } from './fly';
import { belowKnee, eased, haunchRows, type Haunch } from './haunch';
import { kneeEnd, ridgeLength, type KneeEnd } from './inplane';
import { straightBars } from './lines';
import { c1Of, E, shapeOf } from './lib';
import { flyStiffness, softness } from './spring';
import { torsionTerm, twisted } from './torsion';

/*
 * תכן אלמנטים לפי EN 1993-1-1, מתוך כוחות האנליזה מסדר שני. כל צירוף נבדק לבדו.
 *
 * אורכי הקריסה נגזרים מהחלקים שבאמת קיימים במודל:
 * - קורה או עמוד שמתחברים לאלמנט תומכים בכיוון שלהם. אלכסון קשירה אינו נחשב תמיכה.
 * - פטה תומכת רק באגף שהיא יושבת עליו. כשהאגף הנגדי לחוץ היא אינה עוזרת.
 * - מוט תמיכה שמחובר בשני קצותיו, מול פטה שיושבת על האגף השני באותו מקום: שני האגפים מוחזקים, ולכן זו תמיכה של החתך כולו. רק שם.
 *   הקשיחות שלה מחושבת: כפיפת הפטה והתקצרות המוט. תמיכה רכה מאריכה את אורך הקריסה, ומוט שנכשל בכוח התמיכה אינו נספר כלל.
 * - רכס וחיבור המשך אינם תמיכה: האלמנט נמשך דרכם.
 * - במישור המסגרת, קורת גג עם רכס אחד בין שני עמודים וברכיים קשיחות: מהעמוד לרכס, או יותר כשהקצוות רכים. ראו inplane.ts.
 * המתכנן יכול לקבוע אורך אחר לאלמנט, עם הצדקה.
 */
export interface MemberRow { name: string; ref: string; util: number; combo: string; detail: string }
export interface MemberReport {
  id: string; status: 'fail' | 'partial' | 'none'; util: number; rows: MemberRow[]; cls: number;
  /** אורכי קריסה, מ"מ. lt: קריסה צידית כשהאגף בלי הפטות לחוץ. lto: מרווח הפטות */ L: { y: number; z: number; lt: number; lto: number | null } | null;
  /** מה לא נבדק או הונח באלמנט הזה */ open: string[];
  /** מוט תמיכה או קשירה: הכוח לאורכו מהאגף שהוא מחזיק, N. pull: אלכסון, נושא מתיחה בלבד */ restraint?: { N: number; combo: string; pull?: boolean };
  /** פטה: קשיחות הגזירה של החיפוי והנדרש, N. own: הקשיחות נמסרה, ולא חושבה מהפח */ sheet?: { S: number; need: number; own: boolean };
}
/** המשך של אותו אלמנט דרך רכס או חיבור המשך */
interface Link { q: Member; at: number; dir: 1 | -1; flip: 1 | -1 }
interface Chain { /** מקומות הרכס לאורך הרצף */ ridge: number[]; links: Link[]; T: number; ys: number[]; zs: number[]; flange: { s: number; side: 1 | -1 }[]; free: [boolean, boolean]; /** מוטות תמיכה פעילים */ fly: { s: number; side: 1 | -1; id: string; k: number }[] }
/** בליטה קצרה מהתמיכה האחרונה שייכת לקטע שלידה */
export const TIP = 500;
const NAME = { N: 'חתך: כוח צירי וכפיפה', V: 'גזירה', T: 'פיתול', y: 'קריסה בציר החזק עם כפיפה', z: 'קריסה בציר החלש עם כפיפה', LT: 'קריסה צידית-פיתולית', tie: 'מתיחה', fly: 'לחיצה עם אקסצנטריות', hold: 'כוח התמיכה באגף, 2.5%' };
/** מוט ופטה באותו מקום לאורך הנושא. ההיסט ביניהם הוא רוחב הזוויתן */
const SAME = 80;

export function memberReports(...a: [Member[], Map<string, JointState>, ForceSet['members'], Gamma, string, Map<string, BucklingInput>]): Map<string, MemberReport> {
  const first = reports(...a, new Set()), weak = new Set([...first.values()].filter((r) => r.restraint && r.status === 'fail').map((r) => r.id)); if (!weak.size) return first;
  // מוט שנכשל אינו תומך: הנושא נבדק שוב בלעדיו. הדוח של המוט עצמו נשאר, עם הכשל
  const next = reports(...a, weak); for (const id of weak) next.set(id, first.get(id)!); return next;
}
function reports(members: Member[], joints: Map<string, JointState>, f: ForceSet['members'], g: Gamma, defSteel: string, own: Map<string, BucklingInput>, weak: Set<string>): Map<string, MemberReport> {
  const out = new Map<string, MemberReport>(), mem = members.filter((q) => q.role && f?.[q.id] && !sec(q.profile).cold), F = new Map(mem.map((q) => [q.id, localFrame(q)] as const)), byId = new Map(mem.map((q) => [q.id, q]));
  const at = new Map<string, { t: number; other: Member | null; fam: JointState['family']; end: boolean }[]>(mem.map((q) => [q.id, []])), next = new Map<string, { id: string; end: 'a' | 'b' }>(), peaks = new Set<string>(), heads = new Map<string, JointState>();
  const legs = new Map<string, JointState[]>(), upright = straightBars(joints);
  /** כיוון של אלמנט שאינו נבדק כאן */ const F0 = (q: Member) => localFrame(q).ex;
  const pos = (q: Member, x: Vec3) => dot(sub(x, q.start), F.get(q.id)!.ex);
  for (const J of joints.values()) {
    const s = J.site; if (!J.type || J.family === 'cross' || J.family === 'hang') continue; if (J.family === 'fly') { if (!J.error) (legs.get(s.sec.id) ?? legs.set(s.sec.id, []).get(s.sec.id)!).push(J); continue; }
    if ((J.family === 'apex' || J.family === 'splice') && s.main && s.mainEnd) { if (J.family === 'apex' && !J.error && J.fixity && J.fixity !== 'pinned') { peaks.add(`${s.sec.id}:${s.end}`); peaks.add(`${s.main.id}:${s.mainEnd}`); } next.set(`${s.sec.id}:${s.end}`, { id: s.main.id, end: s.mainEnd }); next.set(`${s.main.id}:${s.mainEnd}`, { id: s.sec.id, end: s.end }); continue; }
    if (J.family === 'beamColumn' && s.main?.role === 'column' && s.sec.role === 'rafter') heads.set(`${s.sec.id}:${s.end}`, J);
    if (byId.has(s.sec.id)) at.get(s.sec.id)!.push({ t: s.end === 'a' ? 0 : F.get(s.sec.id)!.length, other: s.main ?? null, fam: J.family, end: true });
    if (s.main && byId.has(s.main.id)) for (const o of [s.sec, s.sec2]) if (o) at.get(s.main.id)!.push({ t: pos(s.main, s.p), other: o, fam: J.family, end: false });
  }

  /** מוטות התמיכה שמחוברים בשני הקצוות, לפי הנושא. הפטה חייבת לשבת על אותו נושא באותו מקום, באגף השני */
  const props = new Map<string, { t: number; side: 1 | -1; id: string; k: number }[]>(), dropped = new Map<string, number>();
  for (const [id, l] of legs) {
    const P = l.find((j) => ['purlin', 'girt'].includes(j.site.main!.role!)), R = l.find((j) => j !== P), m = R?.site.main; if (!P || !R || !m || !byId.has(m.id)) continue;
    const e = R.site.end === 'a' ? R.site.sec.start : R.site.sec.end, side = dot(sub(e, m.start), F.get(m.id)!.v) >= 0 ? 1 : -1, pur = P.site.main!;
    const seat = [...joints.values()].find((j) => j.family === 'seat' && j.type && !j.error && j.site.main!.id === m.id && Math.abs(j.site.t - R.site.t) < SAME && (j.site.sec.id === pur.id || j.site.sec2?.id === pur.id)); if (!seat || dot(sub(add(pur.start, scale(sub(pur.end, pur.start), 0.5)), m.start), F.get(m.id)!.v) * side >= 0) continue;
    if (weak.has(id)) { dropped.set(m.id, (dropped.get(m.id) ?? 0) + 1); continue; }
    // הקשיחות: הפטה מהתושבת הזו לסמך הבא שלה בצד של המוט
    const fl = R.site.sec, Ls = localFrame(fl).length, px = F0(pur), c = Ls * flyCos(F0(fl), px), Lp = localFrame(pur).length, along = (x: Vec3) => dot(sub(x, pur.start), px), here = along(seat.site.p), way = Math.sign(along(P.site.p) - here) || 1, others = [0, Lp, ...[...joints.values()].filter((j) => j.family === 'seat' && j.type && (j.site.sec.id === pur.id || j.site.sec2?.id === pur.id)).map((j) => along(j.site.p))].map((x) => (x - here) * way).filter((x) => x > c + 1);
    const k = others.length ? flyStiffness({ I: sec(pur.profile).p.props.Iy, L: Math.min(...others), c, H: Math.sqrt(Math.max(0, Ls * Ls - c * c)), A: sec(fl.profile).p.props.area, Ls }) : 0;
    (props.get(m.id) ?? props.set(m.id, []).get(m.id)!).push({ t: seat.site.t, side, id, k });
  }
  /** הברכיים של כל קורה */
  const knees = new Map<string, { end: 'a' | 'b'; q: Haunch }[]>(); for (const J of joints.values()) { const h = J.type?.haunch && !J.error && byId.has(J.site.sec.id) ? J.type.haunch(J.site, new P(J.params)) : null; if (h) (knees.get(J.site.sec.id) ?? knees.set(J.site.sec.id, []).get(J.site.sec.id)!).push({ end: J.site.end, q: h }); }
  const seen = new Map<string, Chain>();
  const chainOf = (q: Member): Chain => {
    const hit = seen.get(q.id); if (hit) return hit;
    // הולכים לקצה אחד של הרצף, ואז אוספים אותו מתחילתו
    let cur = q, dir: 1 | -1 = 1; const back = new Set([q.id]);
    for (;;) { const n = next.get(`${cur.id}:${dir === 1 ? 'a' : 'b'}`), m = n && byId.get(n.id); if (!m || back.has(m.id)) break; back.add(m.id); cur = m; dir = n!.end === 'b' ? 1 : -1; }
    const C: Chain = { ridge: [], links: [], T: 0, ys: [], zs: [], flange: [], free: [false, false], fly: [] }, v0 = F.get(cur.id)!.v, ids = new Set<string>();
    for (let m: Member | undefined = cur; m && !ids.has(m.id);) {
      const fr = F.get(m.id)!, l: Link = { q: m, at: C.T, dir, flip: dot(fr.v, v0) >= 0 ? 1 : -1 }; ids.add(m.id); C.links.push(l);
      for (const a of at.get(m.id)!) {
        const t = Math.max(0, Math.min(fr.length, a.t)), s = C.T + (dir === 1 ? t : fr.length - t);
        if (a.fam === 'seat' && !a.end) { const o = a.other!, mid = sub(scale(add(o.start, o.end), 0.5), m.start), h = dot(mid, fr.v); C.flange.push({ s, side: ((h >= 0 ? 1 : -1) * l.flip) as 1 | -1 }); continue; }
        if (a.fam === 'brace' || a.fam === 'web') {
          if (a.end) { C.ys.push(s); C.zs.push(s); }
          // BB.1.1: מוט מסבך מחזיק את המיתר בצומת, במישור המסבך בלבד
          else if (a.fam === 'web' && m.role === 'chord' && a.other?.role === 'web' && byId.has(a.other.id) && Math.abs(dot(F0(a.other), fr.v)) > 0.3) C.ys.push(s);
          continue;
        }
        // קצה של האלמנט עצמו על נושא או על יסוד: נתמך בשני הכיוונים. עמוד מתחת לקורה: כנ"ל
        if (a.end || !a.other || a.other.role === 'column') { C.ys.push(s); C.zs.push(s); continue; }
        const d = ((w: Vec3) => scale(w, 1 / len(w)))(sub(a.other.end, a.other.start)); if (Math.abs(dot(d, fr.v)) > 0.7) C.ys.push(s); if (Math.abs(dot(d, fr.u)) > 0.7) C.zs.push(s);
      }
      for (const a of props.get(m.id) ?? []) { const s = C.T + (dir === 1 ? a.t : fr.length - a.t); C.zs.push(s); C.fly.push({ s, side: (a.side * l.flip) as 1 | -1, id: a.id, k: a.k }); }
      C.T += fr.length; if (peaks.has(`${m.id}:${dir === 1 ? 'b' : 'a'}`)) C.ridge.push(C.T); const n = next.get(`${m.id}:${dir === 1 ? 'b' : 'a'}`); m = n && byId.get(n.id); if (n) dir = n.end === 'a' ? 1 : -1;
    }
    C.free = [Math.min(...C.zs, Infinity) > TIP, Math.max(...C.zs, -Infinity) < C.T - TIP]; for (const l of C.links) seen.set(l.q.id, C); return C;
  };
  /** קטעים בין תמיכות. k: קצה חופשי מכפיל את האורך */
  const cut = (T: number, l: number[]): { a: number; b: number; free: boolean }[] => {
    const p = [...new Set(l)].sort((x, y) => x - y); if (!p.length) return [{ a: 0, b: T, free: true }];
    const u: number[] = []; for (const x of p) if (!u.length || x - u[u.length - 1]! > TIP) u.push(x);
    const o = u.slice(1).map((b, i) => ({ a: u[i]!, b, free: false })); if (u[0]! > TIP || !o.length) o.unshift({ a: 0, b: u[0]!, free: true }); else o[0]!.a = 0;
    const last = u[u.length - 1]!; if (T - last > TIP) o.push({ a: last, b: T, free: true }); else o[o.length - 1]!.b = T; return o.filter((q) => q.b - q.a > 1);
  };

  const alongChain = (C: Chain, c: string, read: (id: string, c: string) => Station[]) => C.links.flatMap((l) => read(l.q.id, c).map((x) => ({ ...x, My: x.My * l.flip, x: l.at + (l.dir === 1 ? x.x : F.get(l.q.id)!.length - x.x) }))).sort((a, b) => a.x - b.x);
  const read = (id: string, c: string): Station[] => { const r = f![id]!, a = r.f[c]; /* צירוף של לחץ מקומי אינו קיים בשלד */ if (!a) return []; return r.x.map((x, i) => ({ x, N: a[6 * i]! * 1e3, Vy: a[6 * i + 1]! * 1e3, Vz: a[6 * i + 2]! * 1e3, Mx: a[6 * i + 3]! * 1e6, My: a[6 * i + 4]! * 1e6, Mz: a[6 * i + 5]! * 1e6 })); };
  /** הקשיחות בקצה קורת גג, והלחיצה בעמוד שלה. null: לא עמוד, פרק, או מחבר שאין לו קשיחות ידועה */
  const spring = (id: string, end: 'a' | 'b', combo: string): KneeEnd | null => {
    const J = heads.get(`${id}:${end}`), c = J?.site.main; if (!J || !c || J.error || !J.fixity || J.fixity === 'pinned') return null; const S = shapeOf(c.profile); if (!S || S.kind !== 'I' && S.kind !== 'RHS' && S.kind !== 'CHS') return null;
    const I = faceJoint(J.site).face.kind === 'web' ? S.Iz : S.Iy, near = [...heads.values()].filter((j) => j.site.main!.id === c.id && Math.abs(pos(c, j.site.p) - pos(c, J.site.p)) < 1000).length; return kneeEnd(J.fixity === 'rigid' ? Infinity : J.fixity.sj * 1e6, E * I, len(sub(c.end, c.start)), near, f![c.id] ? Math.max(0, ...read(c.id, combo).map((x) => -x.N)) : 0);
  };
  /** אורך הקריסה במישור של קטע בין שני עמודים שיש בו רכס אחד */
  const ridged = (C: Chain, y: { a: number; b: number; free: boolean }, I: number, combo: string): { L: number; K: number } | null => {
    const r = C.ridge.filter((x) => x > y.a + 1 && x < y.b - 1); if (r.length !== 1 || y.free || C.links.some((l) => l.q.role !== 'rafter' || l.q.profile !== C.links[0]!.q.profile)) return null;
    const end = (s: number, first: boolean) => { for (const l of C.links) { const L = F.get(l.q.id)!.length, mine = Math.abs((first ? l.at : l.at + L) - s) < 1; if (mine) return spring(l.q.id, (l.dir === 1) === first ? 'a' : 'b', combo); } return null; }, a = end(y.a, true), b = end(y.b, false);
    return a === null || b === null ? null : ridgeLength([r[0]! - y.a, y.b - r[0]!], E * I, [a, b], Math.max(0, ...alongChain(C, combo, read).filter((x) => x.x > y.a && x.x < y.b).map((x) => -x.N)));
  };
  /** לכל עמוד: מתחתית הברך ועד ציר הקורה, לאורך העמוד */
  const under = new Map<string, [number, number][]>(); for (const [id, kn] of knees) for (const h of kn) {
    const J = heads.get(`${id}:${h.end}`), c = J?.site.main; if (!J || !c || !byId.has(c.id) || !J.fixity || J.fixity === 'pinned' || faceJoint(J.site).face.kind === 'web') continue;
    const r = byId.get(id)!, fr = F.get(id)!, S = sec(r.profile), x = h.end === 'a' ? h.q.x0 : fr.length - h.q.x0, low = pos(c, add(add(r.start, scale(fr.ex, x)), scale(fr.v, h.q.side * (S.h / 2 + h.q.h))));
    (under.get(c.id) ?? under.set(c.id, []).get(c.id)!).push([low, pos(c, J.site.p)]);
  }
  /** הכוחות לבדיקת האלמנט: מומנט שקול בקטע הברך של הקורה (eased), מומנט בתחתית הברך לעמוד (belowKnee), והמומנט באגפים מפיתול (twisted) */
  const ease = new Map<string, Station[]>(), beam = (id: string, c: string): Station[] => {
    const key = `${id}|${c}`, hit = ease.get(key); if (hit) return hit; const kn = knees.get(id), m = byId.get(id)!, s = shapeOf(m.profile), L = F.get(id)!.length, turn = (l: Station[]) => l.map((x) => ({ ...x, x: L - x.x })).reverse(); let st = read(id, c);
    if (s && (s.kind === 'I' || s.kind === 'U') && st.length) try {
      const fy = steel(m.material || defSteel, Math.max(s.tf, s.tw)).fy; st = twisted(s, fy, st); for (const [low, axis] of under.get(id) ?? []) st = belowKnee(st, low, axis);
      if (kn) { const k = sectionClass(s, fy, Math.max(0, ...st.map((x) => -x.N))), W = k >= 3 ? s.Wely : s.Wply; for (const h of kn) { const fyh = steel(m.material || defSteel, Math.max(h.q.tf, h.q.tw)).fy; st = h.end === 'a' ? eased(s, h.q, st, W, fy, fyh) : turn(eased(s, h.q, turn(st), W, fy, fyh)); } }
    } catch { /* פלדה לא מוכרת: נרשם בבדיקת האלמנט עצמו */ }
    ease.set(key, st); return st;
  };
  for (const q of mem) {
    const S = sec(q.profile), src = f![q.id]!, name = `${q.profile}`, none = (why: string) => out.set(q.id, { id: q.id, status: 'none', util: 0, rows: [], cls: 0, L: null, open: [why] }), rows = new Map<string, MemberRow>(), open = new Set<string>();
    const put = (k: string, n: string, ref: string, util: number, combo: string, detail: () => string) => { const o = rows.get(k); if (!o || util > o.util) rows.set(k, { name: n, ref, util, combo, detail: detail() }); };
    let fy: number; try { fy = steel(q.material || defSteel, Math.max(S.tf, S.tw)).fy; } catch (e) { none((e as Error).message); continue; }
    const combos = Object.keys(src.f);
    if (q.role === 'fly') {
      const l = legs.get(q.id) ?? [], R = l.find((j) => !['purlin', 'girt'].includes(j.site.main!.role!)), on = R?.site.main && props.get(R.site.main.id)?.some((x) => x.id === q.id) ? R.site.main : null, tp = Number(R?.params.t ?? 8), L = F.get(q.id)!.length, fr = F.get(q.id)!;
      const strut = (N: number) => (S.angle ? angleStrut(q.profile, fy, g, L, N, tp) : null), T = (N: number, r: { X: number; s: number }) => () => `N=${(N / 1e3).toFixed(1)} kN, L=${(L / 1e3).toFixed(2)} m, χ=${r.X.toFixed(2)}, כיפוף ${r.s.toFixed(0)} MPa`;
      if (!strut(1)) { none(`${name}: לא זוויתן, או חתך מחלקה 4`); continue; }
      for (const c of combos) { const st = read(q.id, c), N = Math.max(0, ...st.map((s) => -s.N)), t = Math.max(0, ...st.map((s) => s.N)); const r = strut(N)!; put('fly', NAME.fly, 'EN 1993-1-1 BB.1.2(2), 6.3.3', r.util, c, T(N, r)); put('tie', NAME.tie, 'EN 1993-1-1 6.2.3', t / ((S.p.props.area * fy) / g.M0), c, () => `N=${(t / 1e3).toFixed(1)} kN`); }
      if (!on) { open.add('המוט אינו מחובר בשני קצותיו מול פטה, ולכן אינו נספר כתמיכה'); finish(); continue; }
      const H = sec(on.profile), C = chainOf(on), me = C.fly.find((x) => x.id === q.id)!, z = [...new Set(C.zs)].sort((a, b) => a - b), a = Math.max(0, ...z.filter((x) => x < me.s - 1)), b = Math.min(C.T, ...z.filter((x) => x > me.s + 1)), cos = flyCos(fr.ex, F0(l.find((j) => j !== R)!.site.main!)); let top = { N: 0, combo: '' };
      for (const c of combos) for (const x of alongChain(C, c, read)) if (x.x > a - 1 && x.x < b + 1) { const N = braceForce(Math.max(0, -me.side * x.My) / (H.h - H.tf) + Math.max(0, -x.N) / 2, cos); if (N > top.N) top = { N, combo: c }; }
      const r = strut(top.N)!; put('hold', NAME.hold, 'EN 1993-1-1 6.3.5.2(3)B', r.util, top.combo, T(top.N, r));
      open.add('כוח התמיכה, 2.5% מכוח האגף, נכתב בתקן לפרק פלסטי ומוחל כאן בהשאלה'); open.add(`קשיחות התמיכה באגף: ${(me.k / 1e3).toFixed(2)} kN/mm`); open.add('האנליזה אינה כוללת החלקה בקדחים, ולכן הכוח שעובר מהפטה למוט הוא לצד הבטוח'); finish(); out.get(q.id)!.restraint = top; continue;
    }
    if (q.role === 'hang') {
      const L = F.get(q.id)!.length, up = upright.has(q.id); if (!S.angle || !angleStrut(q.profile, fy, g, L, 1, 2)) { none(`${name}: לא זוויתן, או חתך מחלקה 4`); continue; }
      for (const c of combos) { const st = read(q.id, c), N = Math.max(0, ...st.map((s) => -s.N)), t = Math.max(0, ...st.map((s) => s.N)); if (up) { const r = angleStrut(q.profile, fy, g, L, N, 2)!; put('fly', NAME.fly, 'EN 1993-1-1 BB.1.2(2), 6.3.3', r.util, c, () => `N=${(N / 1e3).toFixed(1)} kN, L=${(L / 1e3).toFixed(2)} m, χ=${r.X.toFixed(2)}`); } put('tie', NAME.tie, 'EN 1993-1-1 6.2.3', t / ((S.p.props.area * fy) / g.M0), c, () => `N=${(t / 1e3).toFixed(1)} kN`); }
      open.add('החתך הנטו בקדח שייך לבדיקת המחבר'); if (!up) open.add('האלכסון נושא מתיחה בלבד: בלחיצה הוא מתרופף'); finish(); continue;
    }
    if (q.role === 'brace' && (S.angle || S.p.family === 'RD')) {
      const A = S.p.props.area; for (const c of combos) { const N = Math.max(0, ...read(q.id, c).map((s) => s.N)); put('tie', NAME.tie, 'EN 1993-1-1 6.2.3', N / ((A * fy) / g.M0), c, () => `N=${(N / 1e3).toFixed(1)} kN, A=${(A / 100).toFixed(1)} cm²`); }
      open.add('החתך הנטו בקדחים והאקסצנטריות של הזוויתן שייכים לבדיקת המחבר'); finish(); continue;
    }
    const s = shapeOf(q.profile); if (!s) { none(`${name}: צורת החתך עדיין אינה נכללת בבדיקה`); continue; }
    const C = chainOf(q), me = C.links.find((l) => l.q.id === q.id)!, L0 = F.get(q.id)!.length, inMe = (z: { a: number; b: number }) => Math.min(z.b, me.at + L0) - Math.max(z.a, me.at) > 1;
    const set = own.get(q.id), truss = q.role === 'brace', whole = [{ a: 0, b: C.T, free: false }], Y = (truss ? whole : cut(C.T, C.ys)).filter(inMe), Z = (truss ? whole : cut(C.T, C.zs)).filter(inMe), lens = { y: 0, z: 0, lt: 0, lto: null as number | null }; let cls = 1, stuck = ''; if (under.has(q.id)) open.add('העמוד נבדק במומנט שבתחתית הברך. בגובה הברך הוא נבדק כחלק מהמחבר');
    // בין שתי תמיכות מלאות: כמה התמיכות הרכות מאריכות את אורך הקריסה. האגף הלחוץ: חצי מהאינרציה של החתך בציר החלש
    const firm = [0, ...C.zs.filter((x) => !C.fly.some((y) => Math.abs(y.s - x) < 1)), C.T].sort((a, b) => a - b), soft = (z: { a: number; b: number }) => { const a = Math.max(...firm.filter((x) => x <= z.a + 1)), b = Math.min(...firm.filter((x) => x >= z.b - 1)), l = C.fly.filter((x) => x.s > a + 1 && x.s < b - 1); return l.length ? softness((E * s.Iz) / 2, b - a, l.map((x) => ({ s: x.s - a, k: x.k }))) : 1; }, kz = new Map(Z.map((z) => [z, soft(z)])), most = Math.max(1, ...kz.values());
    if (q.twin && s.u) {
      const t = q.twin, n = modules(L0, t.a), a = L0 / n, fw = fvw(steel(q.material || defSteel, Math.max(S.tw, t.t))), max = (l: number[]) => Math.max(0, ...l); let throat = 0;
      for (const c of combos) {
        const mine = read(q.id, c), k = sectionClass(s, fy, max(mine.map((x) => -x.N)) / 2); cls = Math.max(cls, k); if (k === 4) { stuck = `${name}: חתך מחלקה 4 בצירוף ${c}. רוחב אפקטיבי עדיין אינו מחושב`; break; }
        for (const x of mine) { const r = pairSection(s, t, fy, g, x, a, k); put('N', NAME.N, 'EN 1993-1-1 6.2.1(7)', r.bend, c, () => `x=${(x.x / 1e3).toFixed(2)} m, N=${(x.N / 1e3).toFixed(1)} kN, My=${(x.My / 1e6).toFixed(1)}, Mz=${(x.Mz / 1e6).toFixed(1)} kNm, לשני הפרופילים`); put('V', NAME.V, 'EN 1993-1-1 6.2.6', r.shear, c, () => `x=${(x.x / 1e3).toFixed(2)} m, Vz=${(x.Vz / 1e3).toFixed(1)}, Vy=${(x.Vy / 1e3).toFixed(1)} kN`); put('T', NAME.T, 'EN 1993-1-1 6.2.7', r.tors, c, () => `Mx=${(x.Mx / 1e6).toFixed(2)} kNm`); }
        const all = alongChain(C, c, read), within = (z: { a: number; b: number }) => all.filter((x) => x.x > z.a - 1 && x.x < z.b + 1);
        for (const z of Z) {
          const on = Y.filter((y) => Math.min(y.b, z.b) - Math.max(y.a, z.a) > 1), st = within(z), Ly = set?.y ?? Math.max(...on.map((y) => (y.b - y.a) * (y.free ? 2 : 1))), Lz = set?.z ?? (z.b - z.a) * (z.free ? 2 : 1), LT = set?.lt ?? Lz;
          if (z.free && set?.z === undefined) { stuck = `${name} כפול: קצה חופשי. קובעים אורך קריסה עם הצדקה`; break; }
          if (Lz / a < 2.99) { stuck = `${name} כפול: נדרשים לפחות 3 שדות בין תמיכות, EN 1993-1-1 6.4.1. המרווח בין הפסים צריך להיות עד ${Math.floor(Lz / 3)} מ"מ`; break; }
          const i = { N: max([...st, ...on.flatMap(within)].map((x) => -x.N)), My: max(st.map((x) => Math.abs(x.My))), Mz: max(st.map((x) => Math.abs(x.Mz))), Vy: max(st.map((x) => Math.abs(x.Vy))), Ly, Lz, LT, C1: 1, a }, r = pairStability(s, t, fy, g, i, k, fw), num = (v: number) => (v / 1e3).toFixed(1);
          lens.y = Math.max(lens.y, Ly); lens.z = Math.max(lens.z, Lz); lens.lt = Math.max(lens.lt, LT); throat = Math.max(throat, r.throat);
          put('y', NAME.y, 'EN 1993-1-1 6.3.3, (6.61)', r.y, c, () => `N=${num(i.N)} kN, My=${(i.My / 1e6).toFixed(1)} kNm, L=${(Ly / 1e3).toFixed(2)} m, χ=${r.Xy.toFixed(2)}, לשני הפרופילים`);
          put('z', 'מיתר כפול: פרופיל אחד בין הפסים', 'EN 1993-1-1 6.4.1, 6.4.3', r.z, c, () => `Nch=${num(r.b.Nch)} kN, Mch=${(r.b.Mch / 1e6).toFixed(2)} kNm, L=${(Lz / 1e3).toFixed(2)} m, a=${(a / 1e3).toFixed(2)} m, χ=${r.Xch.toFixed(2)}`);
          put('LT', NAME.LT, 'EN 1993-1-1 6.3.2.2', r.LT, c, () => `My=${(i.My / 1e6).toFixed(1)} kNm, L=${(LT / 1e3).toFixed(2)} m, לשני הפרופילים`);
          put('bat', 'פס קישור', 'EN 1993-1-1 6.4.3', r.batten, c, () => `V=${num(r.b.Vb)} kN, M=${(r.b.Mb / 1e6).toFixed(2)} kNm. יכולת ${num(battenRd(t, fy, g.M0).V)} kN ו-${(battenRd(t, fy, g.M0).M / 1e6).toFixed(2)} kNm`);
        }
        if (stuck) break;
      }
      if (stuck) { none(stuck); continue; }
      open.add(`מיתר כפול: ${n} שדות של ${(a / 1e3).toFixed(2)} מ'. ריתוך הפס לגוף, משני צדיו, דורש גרון של ${Math.max(3, throat).toFixed(1)} מ"מ לפחות`); open.add('מיתר כפול: פטה אינה נספרת כתמיכה לצד. אם היא מחזיקה את המיתר, קובעים את אורך הקריסה בציר החלש עם הצדקה'); if (set) open.add(`אורכי קריסה לפי המתכנן: ${set.why}`);
      finish(lens, cls); continue;
    }
    let ridge: { L: number; K: number } | null = null;
    for (const c of combos) {
      const mine = beam(q.id, c), comp = Math.max(0, ...mine.map((x) => -x.N)), k = sectionClass(s, fy, comp); cls = Math.max(cls, k); if (k === 4) { stuck = `${name}: חתך מחלקה 4 בצירוף ${c}. רוחב אפקטיבי עדיין אינו מחושב`; break; }
      const ridges = new Map(Y.map((y) => [y, set?.y === undefined && !truss ? ridged(C, y, s.Iy, c) : null])), lenY = (y: (typeof Y)[0]) => ridges.get(y)?.L ?? (y.b - y.a) * (y.free ? 2 : 1); for (const r of ridges.values()) if (r && (!ridge || r.L > ridge.L)) ridge = r;
      for (const x of mine) { const r = crossSection(s, fy, g, x, k), T = () => `x=${(x.x / 1e3).toFixed(2)} m, N=${(x.N / 1e3).toFixed(1)} kN, My=${(x.My / 1e6).toFixed(1)}, Mz=${(x.Mz / 1e6).toFixed(1)} kNm`; put('N', NAME.N, 'EN 1993-1-1 6.2.1(7)', r.bend, c, T); put('V', NAME.V, 'EN 1993-1-1 6.2.6', r.shear, c, () => `x=${(x.x / 1e3).toFixed(2)} m, Vz=${(x.Vz / 1e3).toFixed(1)}, Vy=${(x.Vy / 1e3).toFixed(1)} kN`); put('T', NAME.T, 'EN 1993-1-1 6.2.7', r.tors, c, () => `Mx=${(x.Mx / 1e6).toFixed(2)} kNm`); if (x.Mw && x.Mw > 0.02 * flangeW(s, 1) * fy) open.add('פיתול: המומנט באגפים מהעיוות המלוכד נכלל בבדיקת החתך ובקריסה (EN 1993-6 נספח A), בהנחה שקצות האלמנט חופשיים לעיוות'); }
      const all = alongChain(C, c, beam), within = (z: { a: number; b: number }) => all.filter((x) => x.x > z.a - 1 && x.x < z.b + 1), max = (l: number[]) => Math.max(0, ...l);
      for (const z of Z) {
        const st = within(z), ly = Math.max(...Y.filter((y) => Math.min(y.b, z.b) - Math.max(y.a, z.a) > 1).map(lenY)), Ly = set?.y ?? ly, Lz = set?.z ?? (z.b - z.a) * (z.free ? 2 : 1) * kz.get(z)!, N = max([...st, ...Y.filter((y) => Math.min(y.b, z.b) - Math.max(y.a, z.a) > 1).flatMap(within)].map((x) => -x.N)), Mz = max(st.map((x) => Math.abs(x.Mz)));
        // הצד שהפטות יושבות עליו. My שלילי: לחיצה בצד +v
        const fl = C.flange.filter((x) => x.s > z.a + 1 && x.s < z.b - 1), side = fl.length && fl.every((x) => x.side === fl[0]!.side) ? fl[0]!.side : 0, held = side ? max(st.map((x) => -side * x.My)) : 0, bare = side ? max(st.map((x) => side * x.My)) : max(st.map((x) => Math.abs(x.My)));
        const LT = set?.lt ?? (z.b - z.a) * kz.get(z)!, gap = side ? Math.max(...[z.a, ...fl.map((x) => x.s).sort((a, b) => a - b), z.b].map((x, i, l) => (i ? x - l[i - 1]! : 0))) : null, Lo = gap === null ? null : Math.min(gap, LT);
        if (z.free && set?.lt === undefined && (s.kind === 'I' || s.kind === 'U')) { stuck = `${name}: קצה חופשי. אורך הקריסה הצידית נקבע על ידי המתכנן`; break; }
        const a = chiLT(s, fy, k, LT, set?.lt === undefined && bare > 0 ? c1Of(st) : 1), o = Lo === null ? null : chiLT(s, fy, k, Lo, 1), mb = bare / a.X, mo = o ? held / o.X : 0, MyLT = Math.max(mb, mo), r = stability(s, fy, g, { N, My: Math.max(held, bare), Mz, MyLT, Ly, Lz, Lt: LT }, k), W = (k === 3 ? s.Wely : s.Wply) * fy / g.M1, Wz = (k === 3 ? s.Welz : s.Wplz) * fy, lean = mb >= mo ? [bare, a.Mcr] : [held, o!.Mcr], tw = torsionTerm(max(st.map((x) => x.Mw ?? 0)), (s.u ? flangeW(s, k) * fy : Wz / 2) / g.M0, Mz, Wz / g.M0, lean[0]!, lean[1]!);
        lens.y = Math.max(lens.y, Ly); lens.z = Math.max(lens.z, Lz); lens.lt = Math.max(lens.lt, LT); if (Lo !== null) lens.lto = Math.max(lens.lto ?? 0, Lo);
        const T = (X: number, l: number) => () => `N=${(N / 1e3).toFixed(1)} kN, My=${(Math.max(held, bare) / 1e6).toFixed(1)}, Mz=${(Mz / 1e6).toFixed(1)} kNm, L=${(l / 1e3).toFixed(2)} m, χ=${X.toFixed(2)}, χLT=${(mb >= mo ? a.X : o!.X).toFixed(2)}${tw > 0.005 ? `, פיתול ${tw.toFixed(2)}` : ''}`;
        put('y', NAME.y, 'EN 1993-1-1 6.3.3, (6.61)', r.e61 + tw, c, T(r.Xy, Ly)); put('z', NAME.z, 'EN 1993-1-1 6.3.3, (6.62)', r.e62 + tw, c, T(r.Xz, Lz));
        if (s.kind !== 'CHS') put('LT', NAME.LT, 'EN 1993-1-1 6.3.2.2', MyLT / W, c, () => `My=${((mb >= mo ? bare : held) / 1e6).toFixed(1)} kNm, L=${((mb >= mo ? LT : Lo!) / 1e3).toFixed(2)} m, χLT=${(mb >= mo ? a.X : o!.X).toFixed(2)}. ${mb >= mo && side ? 'לחוץ האגף שהפטות אינן תומכות בו' : side ? 'בין פטות' : 'בין תמיכות'}`);
      }
      if (stuck) break;
      for (const h of knees.get(q.id) ?? []) {
        const raw = read(q.id, c), near = h.end === 'a' ? raw : raw.map((x) => ({ ...x, x: L0 - x.x })).reverse(), mid = (h.q.x0 + h.q.x1) / 2, own = h.end === 'a' ? mid : L0 - mid, s0 = me.at + (me.dir === 1 ? own : L0 - own), z = Z.find((x) => s0 >= x.a && s0 <= x.b) ?? Z[0]!;
        for (const r of haunchRows(s, h.q, near, set?.lt ?? (z.b - z.a) * (z.free ? 2 : 1) * kz.get(z)!, q.material || defSteel, g)) put(r.key, r.name, r.ref, r.util, c, () => r.detail);
      }
    }
    if (s.u) { open.add(`פרופיל U: הכוחות מהאנליזה פועלים בציר השרטוט, ${s.u.ea.toFixed(0)} מ"מ ממרכז הגזירה. הפיתול מהמרחק הזה נכלל, גם כשרצפה או מדרך מונעים אותו בפועל`); open.add('פרופיל U: נוסחאות השילוב 6.3.3 נכתבו בתקן לחתך סימטרי, ומוחלות כאן כמקובל. קריסה בכיפוף עם פיתול, 6.3.1.4, נכללת'); }
    if (knees.has(q.id)) open.add('ריתוך קצה הברך: הזווית קהה מ-120°, ולפי EN 1993-1-8 4.3.2.1(3) חוזק הריתוך נקבע בניסוי. חושב כריתוך פינה שהניצב שלו הוא עובי האגף, כמקובל');
    if (stuck) { none(stuck); continue; }
    const n = C.fly.filter((x) => x.s > me.at - 1 && x.s < me.at + L0 + 1).length; if (n && set?.lt === undefined) open.add(`${n} מוטות תמיכה לאגף הפנימי נספרו כתמיכה לצד ולפיתול, לפי הקשיחות של הפטה והמוט${most > 1.005 ? `. התמיכה רכה, ואורך הקריסה הוארך ב-${((most - 1) * 100).toFixed(0)}%` : ''}. החלקה בקדחים לא נכללה`);
    if (ridge) open.add(`אורך הקריסה במישור המסגרת: עד ${(ridge.L / 1e3).toFixed(2)} מ'. לא פחות מהמרחק מהעמוד לרכס (SCI P397 7.4.4), ולא פחות מהאורך שמחושב מקשיחות הברך והעמוד (מקדם ${ridge.K.toFixed(2)} מכל הקורה). הסטייה לצד נכללת באנליזה מסדר שני`);
    if (dropped.has(q.id)) open.add(`${dropped.get(q.id)} מוטות תמיכה נכשלו בכוח התמיכה, ולכן לא נספרו`);
    if (set) open.add(`אורכי קריסה לפי המתכנן: ${set.why}`); if (knees.has(q.id)) open.add('בקטע הברך הקורה נבדקת במומנט שקול לפי המאמץ האלסטי בחתך המורכב, ומקצה הברך במומנט המלא'); if (C.links.length > 1 || me.q.role === 'rafter') open.add(knees.has(q.id) ? 'חיזוק הרכס לא נוצל' : 'חיזוק הברך והרכס לא נוצל');
    finish(lens, cls);
    function finish(L: MemberReport['L'] = null, k = 1) { const r = [...rows.values()].filter((x) => x.util > 0.0005).sort((a, b) => b.util - a.util), util = r[0]?.util ?? 0; out.set(q.id, { id: q.id, status: !Number.isFinite(util) || util > 1 + 1e-9 ? 'fail' : 'partial', util, rows: r, cls: k, L, open: [...open] }); }
  }
  return out;
}
