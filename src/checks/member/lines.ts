import type { JointState } from '../../connect/engine';
import { endPoint } from '../../connect/site';
import { dot, sub, type Vec3 } from '../../core/vec';
import { localFrame } from '../../geometry/frame';
import { sec } from '../../profiles/sec';

/*
 * קווי קשירה בין פטות: זוויתנים שמוברגים לאגף החופשי, מפטה לפטה, ואלכסונים שמעגנים את הקו ליד הנושאים.
 * קו נחשב תמיכה רק כשהוא מעוגן לשני הכיוונים. אלכסון נושא מתיחה בלבד, ולכן נדרש אחד לכל כיוון. מוט שמגיע לקורת גג מעגן את שניהם.
 */
const PUR = new Set(['purlin', 'girt']);
export interface Bar { id: string; L: number; area: number; profile: string; /** ניצב לפטות, נושא גם לחיצה */ straight: boolean; /** ההיטל על כיוון הקו */ sin: number }
export interface LineNode { purlin: string; t: number }
export interface HoldLine { key: string; nodes: LineNode[]; bars: Bar[]; /** עיגון לכל כיוון */ up: Bar[]; down: Bar[] }

/** מוטות שניצבים לפטה: נושאים לחיצה ומתיחה. השאר אלכסונים */
export function straightBars(joints: Map<string, JointState>): Set<string> {
  const out = new Set<string>(); for (const J of joints.values()) if (J.family === 'hang' && PUR.has(J.site.main!.role!) && Math.abs(dot(localFrame(J.site.sec).ex, localFrame(J.site.main!).ex)) < 0.3) out.add(J.site.sec.id); return out;
}
/**
 * מוטות שקיימים רק כדי להחזיק את האגף החופשי: כל קווי הגג, ובקיר אלכסון שיורד מהקו.
 * הם אינם נספרים כקשירה של השלד, כי ההחלקה בקדחים אינה מובטחת. אבל מסגרות סמוכות זזות זו מול זו עד כ-20 מ"מ ומפעילות עליהם כוח,
 * ולכן כל צירוף נפתר גם איתם (צירופים עם k), והכוחות נמסרים למוטות האלה בלבד.
 */
export function idleBars(joints: Map<string, JointState>): Set<string> {
  const out = new Set<string>(), straight = straightBars(joints), at = new Map<string, number[]>(), ends = new Map<string, JointState[]>();
  for (const J of joints.values()) if (J.family === 'hang') { const id = J.site.sec.id, m = J.site.main!; (ends.get(id) ?? ends.set(id, []).get(id)!).push(J); if (straight.has(id)) (at.get(m.id) ?? at.set(m.id, []).get(m.id)!).push(J.site.t); }
  for (const [id, l] of ends) {
    if (l.some((J) => J.site.main!.role === 'purlin')) { out.add(id); continue; } if (straight.has(id) || l.length < 2) continue;
    const mid = l.find((J) => at.get(J.site.main!.id)?.some((t) => Math.abs(t - J.site.t) < 250)), tip = l.find((J) => J !== mid); if (mid && tip && endPoint(tip.site.sec, tip.site.end).z < endPoint(mid.site.sec, mid.site.end).z) out.add(id);
  }
  return out;
}
/** seats: מקומות הסמכים לאורך כל פטה */
export function holdLines(joints: Map<string, JointState>, seats: Map<string, { t: number }[]>, weak: Set<string>): HoldLine[] {
  const straight = straightBars(joints), ends = new Map<string, { J: JointState; end: 'a' | 'b' }[]>();
  for (const J of joints.values()) if (J.family === 'hang' && J.type && !J.error) (ends.get(J.site.sec.id) ?? ends.set(J.site.sec.id, []).get(J.site.sec.id)!).push({ J, end: J.site.end });
  const nodes: (LineNode & { up: number })[] = [], at = (purlin: string, t: number) => { let i = nodes.findIndex((n) => n.purlin === purlin && Math.abs(n.t - t) < 250); if (i < 0) { nodes.push({ purlin, t, up: 0 }); i = nodes.length - 1; nodes[i]!.up = i; } return i; }, root = (i: number): number => (nodes[i]!.up === i ? i : root(nodes[i]!.up));
  const far = (J: JointState) => Math.min(...(seats.get(J.site.main!.id) ?? []).map((s) => Math.abs(s.t - J.site.t))), tie: { node: number; bar: Bar; dir: number }[] = [], own: { node: number; bar: Bar }[] = [], axis = new Map<number, Vec3>();
  for (const [id, l] of ends) {
    if (l.length < 2 || weak.has(id)) continue; const [a, b] = l as [(typeof l)[0], (typeof l)[0]], q = a.J.site.sec, F = localFrame(q), S = sec(q.profile), pa = PUR.has(a.J.site.main!.role!), pb = PUR.has(b.J.site.main!.role!); if (!pa && !pb) continue;
    const pur = localFrame((pa ? a : b).J.site.main!), bar: Bar = { id, L: F.length, area: S.p.props.area, profile: q.profile, straight: straight.has(id), sin: Math.abs(dot(F.ex, pur.u)) };
    if (pa && pb && bar.straight) { const i = at(a.J.site.main!.id, a.J.site.t), k = at(b.J.site.main!.id, b.J.site.t); nodes[root(i)]!.up = root(k); own.push({ node: i, bar }); axis.set(i, pur.u); continue; }
    if (pa !== pb) { const e = pa ? a : b, i = at(e.J.site.main!.id, e.J.site.t); own.push({ node: i, bar }); tie.push({ node: i, bar, dir: 1 }, { node: i, bar, dir: -1 }); axis.set(i, pur.u); continue; }
    // אלכסון: הקצה הרחוק מהסמכים הוא על הקו
    const [mid, tip] = far(a.J) > far(b.J) ? [a, b] : [b, a], i = at(mid.J.site.main!.id, mid.J.site.t); own.push({ node: i, bar }); tie.push({ node: i, bar, dir: Math.sign(dot(sub(endPoint(q, tip.end), endPoint(q, mid.end)), pur.u)) }); axis.set(i, pur.u);
  }
  const by = new Map<number, HoldLine>(); nodes.forEach((n, i) => { const r = root(i), l = by.get(r) ?? by.set(r, { key: `${n.purlin}@${Math.round(n.t)}`, nodes: [], bars: [], up: [], down: [] }).get(r)!; l.nodes.push({ purlin: n.purlin, t: n.t }); });
  for (const o of own) by.get(root(o.node))!.bars.push(o.bar); for (const t of tie) (t.dir > 0 ? by.get(root(t.node))!.up : by.get(root(t.node))!.down).push(t.bar);
  return [...by.values()].filter((l) => l.up.length && l.down.length);
}
/** קשיחות הקו מול תזוזה לאורכו, N/mm: כל המוטות הישרים בטור, ואלכסון העיגון הרך */
export function lineStiffness(l: HoldLine): number {
  const E = 210000, d = (b: Bar) => b.L / (E * b.area * b.sin ** 2); return 1 / (l.bars.filter((b) => b.straight).reduce((s, b) => s + d(b), 0) + Math.max(...[l.up, l.down].map((x) => Math.min(...x.map(d)))));
}
