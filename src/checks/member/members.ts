import type { JointState } from '../../connect/engine';
import { add, dot, len, scale, sub, type Vec3 } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import type { BucklingInput, ForceSet, Member } from '../../model/types';
import { sec } from '../../profiles/sec';
import { steel } from '../ec3';
import { chiLT, crossSection, sectionClass, stability, type Gamma, type Station } from './ec3-member';
import { c1Of, shapeOf } from './lib';

/*
 * תכן אלמנטים לפי EN 1993-1-1, מתוך כוחות האנליזה מסדר שני. כל צירוף נבדק לבדו.
 *
 * אורכי הקריסה נגזרים מהחלקים שבאמת קיימים במודל:
 * - קורה או עמוד שמתחברים לאלמנט תומכים בכיוון שלהם. אלכסון קשירה אינו נחשב תמיכה.
 * - פטה תומכת רק באגף שהיא יושבת עליו. כשהאגף הנגדי לחוץ היא אינה עוזרת, כי אין במודל מוט תמיכה לאגף הפנימי.
 * - רכס וחיבור המשך אינם תמיכה: האלמנט נמשך דרכם.
 * המתכנן יכול לקבוע אורך אחר לאלמנט, עם הצדקה.
 */
export interface MemberRow { name: string; ref: string; util: number; combo: string; detail: string }
export interface MemberReport {
  id: string; status: 'fail' | 'partial' | 'none'; util: number; rows: MemberRow[]; cls: number;
  /** אורכי קריסה, מ"מ. lt: קריסה צידית כשהאגף בלי הפטות לחוץ. lto: מרווח הפטות */ L: { y: number; z: number; lt: number; lto: number | null } | null;
  /** מה לא נבדק או הונח באלמנט הזה */ open: string[];
}
/** המשך של אותו אלמנט דרך רכס או חיבור המשך */
interface Link { q: Member; at: number; dir: 1 | -1; flip: 1 | -1 }
interface Chain { links: Link[]; T: number; ys: number[]; zs: number[]; flange: { s: number; side: 1 | -1 }[]; free: [boolean, boolean] }
/** בליטה קצרה מהתמיכה האחרונה שייכת לקטע שלידה */
const TIP = 500;
const NAME = { N: 'חתך: כוח צירי וכפיפה', V: 'גזירה', T: 'פיתול', y: 'קריסה בציר החזק עם כפיפה', z: 'קריסה בציר החלש עם כפיפה', LT: 'קריסה צידית-פיתולית', tie: 'מתיחה' };

export function memberReports(members: Member[], joints: Map<string, JointState>, f: ForceSet['members'], g: Gamma, defSteel: string, own: Map<string, BucklingInput>): Map<string, MemberReport> {
  const out = new Map<string, MemberReport>(), mem = members.filter((q) => q.role && f?.[q.id]), F = new Map(mem.map((q) => [q.id, localFrame(q)] as const)), byId = new Map(mem.map((q) => [q.id, q]));
  const at = new Map<string, { t: number; other: Member | null; fam: JointState['family']; end: boolean }[]>(mem.map((q) => [q.id, []])), next = new Map<string, { id: string; end: 'a' | 'b' }>();
  const pos = (q: Member, x: Vec3) => dot(sub(x, q.start), F.get(q.id)!.ex);
  for (const J of joints.values()) {
    const s = J.site; if (!J.type || J.family === 'cross') continue;
    if ((J.family === 'apex' || J.family === 'splice') && s.main && s.mainEnd) { next.set(`${s.sec.id}:${s.end}`, { id: s.main.id, end: s.mainEnd }); next.set(`${s.main.id}:${s.mainEnd}`, { id: s.sec.id, end: s.end }); continue; }
    if (byId.has(s.sec.id)) at.get(s.sec.id)!.push({ t: s.end === 'a' ? 0 : F.get(s.sec.id)!.length, other: s.main ?? null, fam: J.family, end: true });
    if (s.main && byId.has(s.main.id)) for (const o of [s.sec, s.sec2]) if (o) at.get(s.main.id)!.push({ t: pos(s.main, s.p), other: o, fam: J.family, end: false });
  }

  const seen = new Map<string, Chain>();
  const chainOf = (q: Member): Chain => {
    const hit = seen.get(q.id); if (hit) return hit;
    // הולכים לקצה אחד של הרצף, ואז אוספים אותו מתחילתו
    let cur = q, dir: 1 | -1 = 1; const back = new Set([q.id]);
    for (;;) { const n = next.get(`${cur.id}:${dir === 1 ? 'a' : 'b'}`), m = n && byId.get(n.id); if (!m || back.has(m.id)) break; back.add(m.id); cur = m; dir = n!.end === 'b' ? 1 : -1; }
    const C: Chain = { links: [], T: 0, ys: [], zs: [], flange: [], free: [false, false] }, v0 = F.get(cur.id)!.v, ids = new Set<string>();
    for (let m: Member | undefined = cur; m && !ids.has(m.id);) {
      const fr = F.get(m.id)!, l: Link = { q: m, at: C.T, dir, flip: dot(fr.v, v0) >= 0 ? 1 : -1 }; ids.add(m.id); C.links.push(l);
      for (const a of at.get(m.id)!) {
        const t = Math.max(0, Math.min(fr.length, a.t)), s = C.T + (dir === 1 ? t : fr.length - t);
        if (a.fam === 'seat' && !a.end) { const o = a.other!, mid = sub(scale(add(o.start, o.end), 0.5), m.start), h = dot(mid, fr.v); C.flange.push({ s, side: ((h >= 0 ? 1 : -1) * l.flip) as 1 | -1 }); continue; }
        if (a.fam === 'brace' || a.fam === 'web') { if (a.end) { C.ys.push(s); C.zs.push(s); } continue; }
        // קצה של האלמנט עצמו על נושא או על יסוד: נתמך בשני הכיוונים. עמוד מתחת לקורה: כנ"ל
        if (a.end || !a.other || a.other.role === 'column') { C.ys.push(s); C.zs.push(s); continue; }
        const d = ((w: Vec3) => scale(w, 1 / len(w)))(sub(a.other.end, a.other.start)); if (Math.abs(dot(d, fr.v)) > 0.7) C.ys.push(s); if (Math.abs(dot(d, fr.u)) > 0.7) C.zs.push(s);
      }
      C.T += fr.length; const n = next.get(`${m.id}:${dir === 1 ? 'b' : 'a'}`); m = n && byId.get(n.id); if (n) dir = n.end === 'a' ? 1 : -1;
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

  for (const q of mem) {
    const S = sec(q.profile), src = f![q.id]!, name = `${q.profile}`, none = (why: string) => out.set(q.id, { id: q.id, status: 'none', util: 0, rows: [], cls: 0, L: null, open: [why] }), rows = new Map<string, MemberRow>(), open = new Set<string>();
    const put = (k: string, n: string, ref: string, util: number, combo: string, detail: () => string) => { const o = rows.get(k); if (!o || util > o.util) rows.set(k, { name: n, ref, util, combo, detail: detail() }); };
    let fy: number; try { fy = steel(q.material || defSteel, Math.max(S.tf, S.tw)).fy; } catch (e) { none((e as Error).message); continue; }
    const read = (id: string, c: string): Station[] => { const r = f![id]!, a = r.f[c]!; return r.x.map((x, i) => ({ x, N: a[6 * i]! * 1e3, Vy: a[6 * i + 1]! * 1e3, Vz: a[6 * i + 2]! * 1e3, Mx: a[6 * i + 3]! * 1e6, My: a[6 * i + 4]! * 1e6, Mz: a[6 * i + 5]! * 1e6 })); }, combos = Object.keys(src.f);
    if (q.role === 'brace' && (S.angle || S.p.family === 'RD')) {
      const A = S.p.props.area; for (const c of combos) { const N = Math.max(0, ...read(q.id, c).map((s) => s.N)); put('tie', NAME.tie, 'EN 1993-1-1 6.2.3', N / ((A * fy) / g.M0), c, () => `N=${(N / 1e3).toFixed(1)} kN, A=${(A / 100).toFixed(1)} cm²`); }
      open.add('החתך הנטו בקדחים והאקסצנטריות של הזוויתן שייכים לבדיקת המחבר'); finish(); continue;
    }
    const s = shapeOf(q.profile); if (!s) { none(`${name}: צורת החתך עדיין אינה נכללת בבדיקה`); continue; }
    const C = chainOf(q), me = C.links.find((l) => l.q.id === q.id)!, L0 = F.get(q.id)!.length, inMe = (z: { a: number; b: number }) => Math.min(z.b, me.at + L0) - Math.max(z.a, me.at) > 1;
    const set = own.get(q.id), truss = q.role === 'brace', whole = [{ a: 0, b: C.T, free: false }], Y = (truss ? whole : cut(C.T, C.ys)).filter(inMe), Z = (truss ? whole : cut(C.T, C.zs)).filter(inMe), lens = { y: 0, z: 0, lt: 0, lto: null as number | null }; let cls = 1, stuck = '';
    for (const c of combos) {
      const mine = read(q.id, c), comp = Math.max(0, ...mine.map((x) => -x.N)), k = sectionClass(s, fy, comp); cls = Math.max(cls, k); if (k === 4) { stuck = `${name}: חתך מחלקה 4 בצירוף ${c}. רוחב אפקטיבי עדיין אינו מחושב`; break; }
      for (const x of mine) { const r = crossSection(s, fy, g, x, k), T = () => `x=${(x.x / 1e3).toFixed(2)} m, N=${(x.N / 1e3).toFixed(1)} kN, My=${(x.My / 1e6).toFixed(1)}, Mz=${(x.Mz / 1e6).toFixed(1)} kNm`; put('N', NAME.N, 'EN 1993-1-1 6.2.1(7)', r.bend, c, T); put('V', NAME.V, 'EN 1993-1-1 6.2.6', r.shear, c, () => `x=${(x.x / 1e3).toFixed(2)} m, Vz=${(x.Vz / 1e3).toFixed(1)}, Vy=${(x.Vy / 1e3).toFixed(1)} kN`); put('T', NAME.T, 'EN 1993-1-1 6.2.7', r.tors, c, () => `Mx=${(x.Mx / 1e6).toFixed(2)} kNm`); if (s.kind === 'I' && r.tors > 0.05) open.add('פיתול שאינו זניח: מאמצי העיוות המלוכד לא חושבו'); }
      const all = C.links.flatMap((l) => read(l.q.id, c).map((x) => ({ ...x, My: x.My * l.flip, x: l.at + (l.dir === 1 ? x.x : F.get(l.q.id)!.length - x.x) }))).sort((a, b) => a.x - b.x), within = (z: { a: number; b: number }) => all.filter((x) => x.x > z.a - 1 && x.x < z.b + 1), max = (l: number[]) => Math.max(0, ...l);
      for (const z of Z) {
        const st = within(z), ly = Math.max(...Y.filter((y) => Math.min(y.b, z.b) - Math.max(y.a, z.a) > 1).map((y) => (y.b - y.a) * (y.free ? 2 : 1))), Ly = set?.y ?? ly, Lz = set?.z ?? (z.b - z.a) * (z.free ? 2 : 1), N = max([...st, ...Y.filter((y) => Math.min(y.b, z.b) - Math.max(y.a, z.a) > 1).flatMap(within)].map((x) => -x.N)), Mz = max(st.map((x) => Math.abs(x.Mz)));
        // הצד שהפטות יושבות עליו. My שלילי: לחיצה בצד +v
        const fl = C.flange.filter((x) => x.s > z.a + 1 && x.s < z.b - 1), side = fl.length && fl.every((x) => x.side === fl[0]!.side) ? fl[0]!.side : 0, held = side ? max(st.map((x) => -side * x.My)) : 0, bare = side ? max(st.map((x) => side * x.My)) : max(st.map((x) => Math.abs(x.My)));
        const LT = set?.lt ?? z.b - z.a, gap = side ? Math.max(...[z.a, ...fl.map((x) => x.s).sort((a, b) => a - b), z.b].map((x, i, l) => (i ? x - l[i - 1]! : 0))) : null, Lo = gap === null ? null : Math.min(gap, LT);
        if (z.free && set?.lt === undefined && s.kind === 'I') { stuck = `${name}: קצה חופשי. אורך הקריסה הצידית נקבע על ידי המתכנן`; break; }
        const a = chiLT(s, fy, k, LT, set?.lt === undefined && bare > 0 ? c1Of(st) : 1), o = Lo === null ? null : chiLT(s, fy, k, Lo, 1), mb = bare / a.X, mo = o ? held / o.X : 0, MyLT = Math.max(mb, mo), r = stability(s, fy, g, { N, My: Math.max(held, bare), Mz, MyLT, Ly, Lz }, k), W = (k === 3 ? s.Wely : s.Wply) * fy / g.M1;
        lens.y = Math.max(lens.y, Ly); lens.z = Math.max(lens.z, Lz); lens.lt = Math.max(lens.lt, LT); if (Lo !== null) lens.lto = Math.max(lens.lto ?? 0, Lo);
        const T = (X: number, l: number) => () => `N=${(N / 1e3).toFixed(1)} kN, My=${(Math.max(held, bare) / 1e6).toFixed(1)}, Mz=${(Mz / 1e6).toFixed(1)} kNm, L=${(l / 1e3).toFixed(2)} m, χ=${X.toFixed(2)}, χLT=${(mb >= mo ? a.X : o!.X).toFixed(2)}`;
        put('y', NAME.y, 'EN 1993-1-1 6.3.3, (6.61)', r.e61, c, T(r.Xy, Ly)); put('z', NAME.z, 'EN 1993-1-1 6.3.3, (6.62)', r.e62, c, T(r.Xz, Lz));
        if (s.kind !== 'CHS') put('LT', NAME.LT, 'EN 1993-1-1 6.3.2.2', MyLT / W, c, () => `My=${((mb >= mo ? bare : held) / 1e6).toFixed(1)} kNm, L=${((mb >= mo ? LT : Lo!) / 1e3).toFixed(2)} m, χLT=${(mb >= mo ? a.X : o!.X).toFixed(2)}. ${mb >= mo && side ? 'לחוץ האגף שהפטות אינן תומכות בו' : side ? 'בין פטות' : 'בין תמיכות'}`);
      }
      if (stuck) break;
    }
    if (stuck) { none(stuck); continue; }
    if (set) open.add(`אורכי קריסה לפי המתכנן: ${set.why}`); if (C.links.length > 1 || me.q.role === 'rafter') open.add('חיזוק הברך והרכס לא נוצל');
    finish(lens, cls);
    function finish(L: MemberReport['L'] = null, k = 1) { const r = [...rows.values()].filter((x) => x.util > 0.0005).sort((a, b) => b.util - a.util), util = r[0]?.util ?? 0; out.set(q.id, { id: q.id, status: !Number.isFinite(util) || util > 1 + 1e-9 ? 'fail' : 'partial', util, rows: r, cls: k, L, open: [...open] }); }
  }
  return out;
}
