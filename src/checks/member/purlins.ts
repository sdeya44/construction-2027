import type { Design } from '../../basis';
import type { JointState } from '../../connect/engine';
import { add, dot, scale, sub } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import type { ForceSet, Member } from '../../model/types';
import { sec } from '../../profiles/sec';
import { designProps } from '../../profiles/design';
import { steel } from '../ec3';
import type { Station } from './ec3-member';
import { angleStrut, flyCos, SHARE } from './fly';
import { holdLines, lineStiffness, type Bar, type HoldLine } from './lines';
import { rotational, shearS } from './sheeting';
import { TIP, type MemberReport, type MemberRow } from './members';
import { freeCheck, kh, modes, shearNeed, strongAxis, thinGeo, thinSection, weakAxis } from './thin';

/*
 * פטות C ו-Z לפי EN 1993-1-3: חוזק חתך, קריסה בציר החזק ויציבות האגף החופשי.
 * הריסון של החיפוי אינו מונח. S ו-CD באים מהמתכנן, ובלעדיו מהפח שבהגדרות (sheeting.ts). כש-S קטן מהנדרש התוצאה היא כשל או "אין מסקנה", ולא עמידה.
 * האגף המוחזק הוא זה שרחוק מהנושא, לפי מקום הפטה במודל.
 * האנליזה מזניחה את מכפלת האינרציה של Z. זה נכון כשהאגף מוחזק: הפטה מתכופפת בציר הגוף, והחיפוי נושא את הכוח הצידי. הכוח הזה נכנס כאן דרך kh.
 */
const NAME = { bend: 'חתך אפקטיבי: כפיפה וכוח צירי', two: 'חתך אפקטיבי: כפיפה בשני הצירים', V: 'גזירת הגוף', y: 'קריסה בציר החזק עם כפיפה', free: 'קריסת האגף החופשי', prop: 'כוח התמיכה מהמוט לאגף הקורה' }, HOLD = 'קשירת האגף החופשי: הכוח מכל הפטות בקו והמשקל';
const kN = (x: number) => (x / 1e3).toFixed(1), kNm = (x: number) => (x / 1e6).toFixed(2);

/** שלוש תחנות במרווח שווה: העומס המפוזר (סימנו כסימן העקמומיות של המומנט), והמומנט המרבי כשהוא נופל ביניהן. המנוע מוסר רק התחלה, אמצע וסוף של כל רכיב.
 * המומנט מעוגל ל-0.001 kNm, ולכן ברכיב קצר ההפרש השני הוא עיגול ולא עומס: ב-9 מ"מ יצאו 25 kN/m במקום 2.4. מתחת ל-200 מ"מ לתחנה השגיאה עולה על 0.05 kN/m, והעומס נלקח מהרכיבים הארוכים של אותו מפתח */
export function parabola(l: Station[]): { q: number; peak: Station | null } {
  const [a, b, c] = l as [Station, Station, Station], d = b.x - a.x; if (!(d >= 200) || Math.abs(c.x - b.x - d) > 1) return { q: 0, peak: null };
  const k = (a.My - 2 * b.My + c.My) / (d * d), s = k ? d - (c.My - a.My) / (2 * d * k) : -1;
  return { q: k, peak: s > 0 && s < 2 * d ? { ...b, x: a.x + s, My: a.My + (s * (4 * b.My - 3 * a.My - c.My)) / (2 * d) + (k * s * s) / 2, Vz: 0 } : null };
}

/** פריסת הפטות סביב פטה אחת: ממוצע המרווחים לשתי השכנות, ואורך החיפוי שנשען על כולן, בכיוון הגלים */
function spread(q: Member, all: Member[]): { s: number; broof: number } | null {
  const F = localFrame(q), at = all.filter((x) => x.role === q.role && x.objId === q.objId).flatMap((x) => { const G = localFrame(x), d = sub(x.start, q.start); return Math.abs(dot(G.ex, F.ex)) > 0.999 && Math.abs(dot(G.v, F.v)) > 0.999 && Math.abs(dot(d, F.v)) < 300 ? [dot(d, F.u)] : []; }), near = [1, -1].flatMap((k) => { const l = at.filter((d) => k * d > 200).map(Math.abs); return l.length ? [Math.min(...l)] : []; });
  return near.length ? { s: near.reduce((a, b) => a + b, 0) / near.length, broof: Math.max(...at) - Math.min(...at) } : null;
}

type Args = [members: Member[], joints: Map<string, JointState>, f: NonNullable<ForceSet['members']>, D: Design, defSteel: string, main: Map<string, MemberReport>, twins: Twins];
/** צירוף → הצירופים עם אותם עומסים ואותו מצב רוח */
export type Twins = Map<string, string[]>;
/**
 * הלחץ המקומי נמסר לפטות בלבד, והמוטות שלהן מקבלים כוחות בצירוף המקביל בלי הלחץ המקומי. ההתאמה לפי נוסח הצירוף בדוח המנוע.
 * צירוף שלא נמצא לו מקביל אינו ברשימה, ואז נלקח הכוח המרבי מכל הצירופים.
 */
export function twinsOf(combos: { id: string; kind: string; text: string }[] = []): Twins {
  const key = (t: string) => t.split('. ').slice(0, t.includes('. רוח') ? 2 : 1).join('. ').replace(', לחץ מקומי לפי השטח העמוס', '').replace(', לפטות בלבד', ''), by = new Map<string, string[]>(), l = combos.filter((c) => c.kind === 'uls' && c.text);
  for (const c of l) (by.get(key(c.text)) ?? by.set(key(c.text), []).get(key(c.text))!).push(c.id); return new Map(l.map((c) => [c.id, by.get(key(c.text))!]));
}
export function purlinReports(...a: Args): Map<string, MemberReport> {
  const first = reports(...a, new Set()), weak = new Set([...first.values()].filter((r) => r.restraint && r.status === 'fail').map((r) => r.id)); if (!weak.size) return first;
  // קו שמוט שלו נכשל אינו תומך: הפטות נבדקות שוב בלעדיו, והדוח של המוט נשאר עם הכשל
  const next = reports(...a, weak); for (const id of weak) next.set(id, first.get(id)!); return next;
}
/** הכוח שקו אחד מקבל מהפטות שלו בצירוף אחד. F: לאורך הקו. N: לחיצה באגפים. a: המרווח הקטן בין תמיכות */
interface Pull { F: number; N: number; a: number }
function reports(members: Member[], joints: Map<string, JointState>, f: NonNullable<ForceSet['members']>, D: Design, defSteel: string, main: Map<string, MemberReport>, twins: Twins, weak: Set<string>): Map<string, MemberReport> {
  const out = new Map<string, MemberReport>(), g = D.gamma, seats = new Map<string, { t: number; cleat: boolean; side: 1 | -1 }[]>(), legs: { id: string; pur: Member; t: number }[] = [], hung = new Set<string>(), byId = new Map(members.map((q) => [q.id, q]));
  for (const J of joints.values()) {
    const s = J.site; if (!J.type || J.error) continue;
    if (J.family === 'seat') for (const q of [s.sec, s.sec2]) if (q) { const F = localFrame(q), t = dot(sub(s.p, q.start), F.ex); (seats.get(q.id) ?? seats.set(q.id, []).get(q.id)!).push({ t, cleat: ['cleatPlate', 'cleatAngle'].includes(J.type.key) && Number(J.params.rows) >= 2, side: dot(sub(add(q.start, scale(F.ex, t)), s.p), F.v) >= 0 ? 1 : -1 }); }
    if (J.family === 'hang') hung.add(s.main!.id);
    if (J.family === 'fly' && s.main && ['purlin', 'girt'].includes(s.main.role!)) legs.push({ id: s.sec.id, pur: s.main, t: s.t });
  }
  const lines = holdLines(joints, seats, weak), pulls = new Map<HoldLine, Map<string, Pull>>(lines.map((l) => [l, new Map()])), onLine = new Map<string, { t: number; line: HoldLine }[]>(); for (const line of lines) for (const n of line.nodes) (onLine.get(n.purlin) ?? onLine.set(n.purlin, []).get(n.purlin)!).push({ t: n.t, line });
  for (const q of members) {
    const F = f[q.id]; if (!q.role || !F || !sec(q.profile).cold) continue;
    let sheet: MemberReport['sheet'];
    const S = sec(q.profile), geo = thinGeo(q.profile, D.thin.bendR), rows = new Map<string, MemberRow>(), open: string[] = [], put = (k: keyof typeof NAME, ref: string, util: number, combo: string, detail: () => string) => { const o = rows.get(k); if (!o || !(util <= o.util)) rows.set(k, { name: NAME[k], ref, util, combo, detail: detail() }); };
    const end = (sure: boolean) => { const l = [...rows.values()].filter((r) => !(r.util <= 0.0005)).sort((a, b) => b.util - a.util), util = l.length ? l[0]!.util : 0; out.set(q.id, { id: q.id, status: !(util <= 1 + 1e-9) ? 'fail' : sure ? 'partial' : 'none', util, rows: l, cls: 4, L: null, open, ...(sheet ? { sheet } : {}) }); };
    if (typeof geo === 'string') { open.push(`${q.profile}: ${geo}`); end(false); continue; }
    let fy: number; try { fy = steel(q.material || defSteel, S.tw).fy; } catch (e) { open.push((e as Error).message); end(false); continue; }
    const st = (seats.get(q.id) ?? []).sort((a, b) => a.t - b.t), T = localFrame(q).length; if (st.length < 2 || st[0]!.t > TIP || T - st[st.length - 1]!.t > TIP || st.some((s) => s.side !== st[0]!.side)) { open.push('הפטה אינה נשענת על שני סמכים לפחות באותו צד, או שיש לה זיז. מקרה כזה אינו נכלל'); end(false); continue; }
    const m = modes(q.profile, geo, fy), side = st[0]!.side, mine = legs.filter((l) => l.pur.id === q.id), wall = q.role === 'girt', own = wall ? D.thin.wall : D.thin.roof, lay = spread(q, members), C = { S: own.S ?? (lay ? shearS(D.thin.sheet, lay.broof, lay.s) : null), /** בלי ערך: אפס, כלומר בלי ריסון סיבובי. לצד הבטוח */ up: own.C ?? (lay ? rotational(D.thin.sheet, sec(q.profile).p.dims.b!, lay.s) : null) ?? 0, down: own.C ?? 0 }, spans = st.slice(1).map((s, i) => ({ a: i ? st[i]!.t : 0, b: i === st.length - 2 ? T : s.t, L: s.t - st[i]!.t }));
    const need = shearNeed(geo, m, designProps(q.profile).It ?? 0, Math.max(...spans.map((s) => s.L))), name = wall ? 'הקיר' : 'הגג', no = C.S === null ? `חסרה קשיחות הגזירה של חיפוי ${name}. נדרש S של ${kN(need)} kN לפחות. קובעים בהגדרות ההנדסיות, פטות וחיפוי` : C.S < need ? `קשיחות הגזירה של חיפוי ${name}, ${kN(C.S)} kN${own.S === null ? ' לפי הפח שבהגדרות' : ''}, קטנה מהנדרש, ${kN(need)} kN. החיפוי אינו מחזיק את הפטה לצד` : null;
    if (C.S !== null) sheet = { S: C.S, need, own: own.S !== null };
    const kept = (onLine.get(q.id) ?? []).sort((a, b) => a.t - b.t), tip = { M: 0, combo: '' };
    for (const [c, a] of Object.entries(F.f)) {
      const all: Station[] = F.x.map((x, i) => { const [N, Vy, Vz, Mx, My, Mz] = [0, 1, 2, 3, 4, 5].map((k) => a[6 * i + k]! * (k > 2 ? 1e6 : 1e3)) as [number, number, number, number, number, number]; return { x, N, Vy, Vz, Mx, My, Mz }; }), tri = all.slice(2).map((_, i) => ({ x: all[i + 1]!.x, ...parabola(all.slice(i, i + 3)) })), l = [...all, ...tri.flatMap((t) => t.peak ?? [])];
      for (const s of l) { const r = thinSection(m, geo, fy, g, s), at = `x=${(s.x / 1e3).toFixed(2)} m`;
        // המשקל נתלה במוטות ולא בחיפוי, ולכן הכיפוף בציר החלש נשאר בפטה
        if (wall && hung.has(q.id)) put('two', 'EN 1993-1-3 6.1.9', r.bend + weakAxis(m, geo, fy, g, s.Mz), c, () => `${at}, N=${kN(s.N)} kN, My=${kNm(s.My)}, Mz=${kNm(s.Mz)} kNm`); put('bend', 'EN 1993-1-3 6.1.8, 6.1.9', r.bend, c, () => `${at}, N=${kN(s.N)} kN, My=${kNm(s.My)} kNm`); put('V', 'EN 1993-1-3 6.1.5', r.shear, c, () => `${at}, Vz=${kN(s.Vz)}, Vy=${kN(s.Vy)} kN`); if (side * s.My > tip.M) Object.assign(tip, { M: side * s.My, combo: c }); }
      for (const p of spans) {
        const z = l.filter((s) => s.x > p.a - 1 && s.x < p.b + 1), N = Math.max(0, ...z.map((s) => -s.N)), M = Math.max(0, ...z.map((s) => Math.abs(s.My))); if (N > 0) { const r = strongAxis(m, fy, g, N, M, p.L); put('y', 'EN 1993-1-3 6.2.2, 6.2.5(2)', r.util, c, () => `N=${kN(-N)} kN, My=${kNm(M)} kNm, L=${(p.L / 1e3).toFixed(2)} m, χ=${r.X.toFixed(2)}`); }
        if (no) continue; const load = Math.max(0, ...tri.filter((t) => t.x > p.a && t.x < p.b).map((t) => Math.abs(t.q))), lift = !tri.some((t) => t.x > p.a && t.x < p.b && side * t.q > 1e-3), CD = lift ? C.up : C.down, ends = Math.max(...[p.a, p.b].map((x) => Math.abs(all.reduce((o, s) => (Math.abs(s.x - x) < Math.abs(o.x - x) ? s : o)).My))), mids = kept.filter((x) => x.t > p.a + 1 && x.t < p.b - 1), pts = [p.a, ...mids.map((x) => x.t), p.b], simple = spans.length === 1 && !mine.length && !mids.length && ends <= 0.02 * M, reach = (x: number) => (mids.length ? Math.max(...pts.slice(1).map((b, i) => (x > pts[i]! - 1 && x < b + 1 ? b - pts[i]! : 0))) : p.L);
        // מה שכל קו מחזיק: תגובה של קורה רציפה לכוח הצידי, ו-2.5% מהלחיצה באגף
        mids.forEach((x, i) => { const near = z.reduce((o, s) => (Math.abs(s.x - x.t) < Math.abs(o.x - x.t) ? s : o)), la = Math.max(x.t - pts[i]!, pts[i + 2]! - x.t), Nf = Math.max(0, side * near.My) / geo.hp + Math.max(0, -near.N) / 2, k = kh(geo, m, D.thin.screw * geo.bp, lift), by = pulls.get(x.line)!, o = by.get(c) ?? { F: 0, N: 0, a: Infinity }; by.set(c, { F: o.F + 1.25 * k * load * la + SHARE * Nf, N: o.N + Nf, a: Math.min(o.a, la) }); });
        // תחנה תחנה: רק היכן שהאגף החופשי באמת לחוץ
        for (const s of z) { const Mf = Math.max(0, side * s.My), Cn = Math.max(0, -s.N); if (!((side * s.My) / m.My.Wv[1] + Cn / m.N.A > 0)) continue; const r = freeCheck(geo, m, fy, g, { Mf, C: Cn, q: load, la: reach(s.x), simple, CD, a: D.thin.screw * geo.bp }); put('free', 'EN 1993-1-3 10.1.4.2, (10.7)', r.util, c, () => `My=${kNm(Mf)} kNm, N=${kN(-Cn)} kN, q=${load.toFixed(2)} kN/m, kh=${r.kh.toFixed(2)}, R=${r.R.toFixed(1)}, lfz=${(r.l / 1e3).toFixed(2)} m, χ=${r.X.toFixed(2)}, CD=${CD.toFixed(0)}, Mfz=${(r.Mfz / 1e6).toFixed(3)} kNm. לחוץ האגף שהחיפוי אינו מחזיק`); }
        if (!simple) { const x = 'פטה רציפה, עם מוט תמיכה או עם קווי קשירה: טבלאות 10.1 ו-10.2 כתובות לעומס אחיד ולמפתחים שווים. האגף החופשי נבדק לפי המקרה המחמיר, קורה על קפיצים בלחיצה אחידה'; if (!open.includes(x)) open.push(x); }
      }
    }
    // הכוח שהמוט מחזיר לפטה, לבדו: רכיב לאורך הפטה ורכיב ניצב, בקורה פשוטה בין שני סמכים
    for (const l of mine) {
      const h = main.get(l.id)?.restraint, L = byId.get(l.id); if (!h?.N || !L) continue; const a = Math.max(...st.map((s) => s.t).filter((t) => t <= l.t)), b = Math.min(...st.map((s) => s.t).filter((t) => t > l.t)); if (!Number.isFinite(a) || !Number.isFinite(b)) { open.push('כוח התמיכה מהמוט: הפטה אינה נשענת בשני צדדיו'); continue; }
      const cos = flyCos(localFrame(L).ex, localFrame(q).ex), M = (h.N * Math.sqrt(1 - cos * cos) * (l.t - a) * (b - l.t)) / (b - a); put('prop', 'EN 1993-1-1 6.3.5.2(3)B, EN 1993-1-3 6.1.9', (M / Math.min(...m.My.Wv) + (h.N * cos) / m.N.A) / (fy / Math.max(g.M0, g.M1)), h.combo, () => `M=${kNm(M)} kNm, N=${kN(h.N)} kN. הכוח לאורך המוט`);
    }
    if (no) open.unshift(`${no}${tip.M > 1e4 ? `. בצירוף ${tip.combo} נלחץ האגף החופשי, ${kNm(tip.M)} kNm` : ''}`);
    else open.push(`החיפוי מחזיק את הפטה לצד${own.S === null || own.C === null ? ' לפי פח שעוד לא אושר מול היצרן' : ' לפי נתוני המתכנן'}: S=${kN(C.S!)} kN מול ${kN(need)} נדרש, CD=${C.up.toFixed(0)} Nm/m כשהרוח מושכת ו-${C.down.toFixed(0)} כשהעומס לוחץ את החיפוי אל הפטה, בורג ב-${D.thin.screw} מרוחב האגף`);
    if (hung.has(q.id)) open.push(...(wall ? ['המוטות נושאים את המשקל של הקיר'] : []), kept.length ? `${kept.length} קווי קשירה מחזיקים את האגף החופשי. החלקה בקדחים לא נכללה` : 'המוטות אינם מעוגנים לשני הכיוונים או שאינם מספיקים, ולכן אינם נחשבים תמיכה לאגף החופשי', 'פיתול הפטה מההיסט בין החיפוי למוט התלייה לא נבדק');
    open.push(st.every((s) => s.cleat) ? 'מעיכת הגוף בסמך אינה נדרשת: התגובה עוברת בתושבת שמוברגת לגוף ונבדקת לכולה, 6.1.7.1(3)' : 'מעיכת הגוף בסמך לא נבדקה', 'לא נבדקו: ההברגה של החיפוי, מסירת הכוח במישור החיפוי לסמכים, שקיעת הפטה, החלשה בקדחים', `הנחות: fy=${fy} לפי דרגת הפלדה של האלמנט, רדיוס כיפוף ${D.thin.bendR}t, והעובי ${S.tw} מ"מ הוא של הפלדה בלי הציפוי`);
    end(!no);
  }
  for (const [line, by] of pulls) hold(line, by, out, main, byId, f, twins, D, defSteel); return out;
}
/** בדיקת המוטות של קו אחד. כל מוט נבדק לכוח המצטבר של הקו כולו, לצד הבטוח */
function hold(line: HoldLine, by: Map<string, Pull>, out: Map<string, MemberReport>, main: Map<string, MemberReport>, byId: Map<string, Member>, f: NonNullable<ForceSet['members']>, twins: Twins, D: Design, defSteel: string): void {
  if (![...by.values()].some((x) => x.F > 0)) return;
  /** הכוח מהאנליזה במוט, N, באותו צירוף. כשאין לו תוצאה: בצירופים המקבילים, ובלעדיהם המרבי מכולם */
  const ownOf = (id: string): ((c: string) => number) => { const at = new Map(Object.entries(f[id]?.f ?? {}).map(([c, a]) => [c, 1e3 * Math.max(0, ...a.filter((_, i) => i % 6 === 0).map(Math.abs))])), all = Math.max(0, ...at.values()); return (c) => { const o = at.get(c), l = (twins.get(c) ?? []).flatMap((k) => at.get(k) ?? []); return o ?? (l.length ? Math.max(...l) : all); }; };
  // קשיחות: 4N/a מחזיקה שורת תמיכות אידיאלית (סטטיקה, Winter). נדרש פי שניים
  const need = Math.max(...[...by.values()].map((x) => (8 * x.N) / x.a)), k = lineStiffness(line), bars = new Map<string, Bar>(line.bars.map((b) => [b.id, b]));
  for (const b of bars.values()) {
    const q = byId.get(b.id), r: MemberReport = main.get(b.id) ?? { id: b.id, status: 'partial', util: 0, rows: [], cls: 1, L: null, open: [] }; if (!q) continue; const S = sec(b.profile), fy = steel(q.material || defSteel, S.tw).fy, own = ownOf(b.id); let combo = '', N = 0; for (const [c, x] of by) { const n = x.F > 0 ? x.F / b.sin + own(c) : 0; if (n > N) { N = n; combo = c; } } const u = b.straight ? angleStrut(b.profile, fy, D.gamma, b.L, N, 2)?.util ?? Infinity : N / ((b.area * fy) / D.gamma.M0), soft = need / k, util = Math.max(u, soft);
    const row: MemberRow = { name: soft > u ? 'קשיחות קו הקשירה' : HOLD, ref: soft > u ? 'סטטיקה: פי שניים מהקשיחות האידיאלית' : b.straight ? 'EN 1993-1-3 10.1.4.1, EN 1993-1-1 BB.1.2(2)' : 'EN 1993-1-3 10.1.4.1, EN 1993-1-1 6.2.3', util, combo, detail: `N=${kN(N)} kN, L=${(b.L / 1e3).toFixed(2)} m, ${line.nodes.length} פטות. קשיחות הקו ${(k / 1e3).toFixed(1)} מול ${(need / 1e3).toFixed(1)} kN/mm` };
    out.set(b.id, { ...r, rows: [...r.rows, row].sort((x, y) => y.util - x.util), util: Math.max(r.util, util), status: util > 1 + 1e-9 ? 'fail' : r.status, open: [...new Set([...r.open, 'כל מוט בקו נבדק לכוח של כל הפטות יחד, ומצורף אליו הכוח מהאנליזה באותו צירוף'])], restraint: { N, combo, ...(b.straight ? {} : { pull: true }) } });
  }
}
