import type { JointState } from '../connect/engine';
import { dot, scale, type Vec3 } from '../core/vec';
import type { Member } from '../model/types';
import { sec } from '../profiles/sec';
import type { AnalysisModel, Axis } from './model';

/*
 * האגפים הלחוצים שהפטות והקשירה מייצבות, EN 1993-1-1 5.3.3. לכל קורת גג, מעמוד לעמוד, ולכל עמוד שיושבות עליו פטות:
 * המנוע מוסיף בכל צירוף הרס את הכוח שהסטייה המקומית של האגף מפעילה על הפטות. הוא פועל בצומת של הפטה, מעל האגף שהיא מחזיקה, ולא בציר הנושא:
 * פיתול הנושא עם אגף חופשי שייך לבדיקת הקריסה הצידית שלו. הכוח עובר דרך הפטות, התושבות והאלכסונים,
 * ולכן פטה, תושבת או קשירה חלשה נכשלות באנליזה ובבדיקת המחברים, ולא מונחות כמספיקות.
 * חגורת מסבך נלחצת כולה, ולכן הכוח נלקח מהלחיצה בה ולא מאגף אחד. חגורה שאין עליה פטות נשענת על מוטות הלחיצה שבקשירה האופקית שלה.
 */
export interface Stay {
  id: string; role: string; /** לפי הסדר מהקצה הראשון. side: האגף שהפטות יושבות עליו, בכיוון web של הרכיב */ els: { id: string; side: 1 | -1 }[];
  /** יש מוטות תמיכה לאגף השני, ולכן גם הוא נשען על הפטות */ both: boolean;
  /** הזרוע בין צירי האגפים, מ"מ */ h: number; /** בין שתי התמיכות הצידיות בקצוות, לאורך הרכיב */ L: number;
  /** הכיוון של הפטות */ dir: Axis; pts: { node: string; s: number }[]; ends: [string, string];
  /** כמה רכיבים מייצבת כל מערכת קשירה */ m: number;
}
export interface Seat { main: string; t: number; node: string; purlin: string; /** באיזה צד של הנושא, בכיוון גובה החתך */ side: 1 | -1 }

export function staysOf(mem: Member[], joints: Iterable<JointState>, els: Map<string, AnalysisModel['elements']>, seats: Seat[], struts: Seat[], frame: (id: string) => Vec3): Stay[] {
  const byId = new Map(mem.map((q) => [q.id, q])), next = new Map<string, { id: string; end: 'a' | 'b' }>(), done = new Set<string>(), out: (Stay & { obj: string })[] = [], home = new Map<string, string>(), braces = new Map<string, Set<string>>(), propped = new Set<string>();
  for (const J of joints) {
    const s = J.site; if (!J.type || !s.main) continue;
    if ((J.family === 'apex' || J.family === 'splice') && s.mainEnd) { next.set(`${s.sec.id}:${s.end}`, { id: s.main.id, end: s.mainEnd }); next.set(`${s.main.id}:${s.mainEnd}`, { id: s.sec.id, end: s.end }); }
    if (J.family === 'fly') propped.add(s.main.id);
    if (s.sec.role === 'brace') (braces.get(s.sec.id) ?? braces.set(s.sec.id, new Set()).get(s.sec.id)!).add(s.main.id);
  }
  for (const q of mem) {
    if (done.has(q.id) || (q.role !== 'rafter' && q.role !== 'column' && q.role !== 'chord') || !els.get(q.id)?.length) continue;
    let cur = q, dir: 1 | -1 = 1; const back = new Set([q.id]);
    for (;;) { const n = next.get(`${cur.id}:${dir === 1 ? 'a' : 'b'}`), m = n && byId.get(n.id); if (!m || back.has(m.id) || !els.get(m.id)) break; back.add(m.id); cur = m; dir = n!.end === 'b' ? 1 : -1; }
    const S: Stay & { obj: string } = { id: cur.id, obj: q.objId ?? '', role: q.role, els: [], both: false, h: Infinity, L: 0, dir: [0, 1, 0], pts: [], ends: ['', ''], m: 1 }; let d: Vec3 | null = null;
    for (let m: Member | undefined = cur; m && !done.has(m.id) && els.get(m.id);) {
      const l = els.get(m.id)!, a = l[0]!.x0, b = l[l.length - 1]!.x1, P = sec(m.profile), run = dir === 1 ? l : [...l].reverse(); done.add(m.id); home.set(m.id, S.id); S.h = Math.min(S.h, P.h - P.tf);
      if (!S.ends[0]) S.ends[0] = dir === 1 ? run[0]!.i : run[0]!.j; S.ends[1] = dir === 1 ? run[run.length - 1]!.j : run[run.length - 1]!.i; S.both ||= propped.has(m.id);
      const on = (l: Seat[]) => l.filter((x) => x.main === m!.id), here = q.role === 'chord' && !on(seats).length ? on(struts) : on(seats), side = (here.reduce((a, x) => a + x.side, 0) >= 0 ? 1 : -1) as 1 | -1; S.els.push(...run.map((e) => ({ id: e.id, side })));
      for (const x of here) { const u = frame(x.purlin); if (!d) d = u.x + u.y + u.z < 0 ? scale(u, -1) : u; if (Math.abs(dot(u, d)) > 0.7 && !S.pts.some((p) => Math.abs(p.s - (S.L + (dir === 1 ? x.t - a : b - x.t))) < 1)) S.pts.push({ node: x.node, s: S.L + (dir === 1 ? x.t - a : b - x.t) }); }
      S.L += b - a; const n = next.get(`${m.id}:${dir === 1 ? 'b' : 'a'}`); m = n && byId.get(n.id); if (n) dir = n.end === 'a' ? 1 : -1;
    }
    S.pts = S.pts.filter((p) => p.s > 1 && p.s < S.L - 1 && !S.ends.includes(p.node)).sort((a, b) => a.s - b.s);
    if (S.pts.length && d) out.push({ ...S, dir: [d.x, d.y, d.z] });
  }
  // קורות גג: כמה מהן מייצב כל שדה קשור. עמודים: כל עמוד לבדו, לצד הבטוח
  for (const s of out) if (s.role !== 'column') { const mine = out.filter((x) => x.role === s.role && x.obj === s.obj), ids = new Set(mine.map((x) => x.id)), bays = new Set([...braces.values()].map((b) => [...new Set([...b].map((k) => home.get(k)).filter((k): k is string => !!k && ids.has(k)))].sort()).filter((k) => k.length === 2).map((k) => k.join('|'))).size; s.m = Math.max(1, Math.floor(mine.length / Math.max(1, bays))); }
  return out.map(({ obj: _, ...s }) => s);
}
