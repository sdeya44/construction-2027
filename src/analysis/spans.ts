import type { JointState } from '../connect/engine';
import type { Member } from '../model/types';
import type { AnalysisModel } from './model';

/*
 * המפתחים שבהם נמדדת שקיעה: קורות גג, קורות ופטות, בין תמיכה לתמיכה. עמודים, גם בחזית: מהבסיס עד הראש, בלי תמיכות ביניים.
 * תמיכה: הקצה שבו האלמנט יושב על נושא, מסגרת מתחת לפטה רציפה, ועמוד מתחת לקורה. פטה או אלכסון אינם תומכים בקורה.
 * רכס וחיבור המשך אינם תמיכה: האלמנט נמשך דרכם, ולכן קורת גג נמדדת מעמוד לעמוד.
 */
export interface Span { id: string; role: string; members: string[]; /** הרכיבים לפי הסדר. dir 1-: הרכיב הפוך לכיוון המפתח */ els: { id: string; dir: 1 | -1 }[]; /** מ"מ, בין שני הקצוות */ L: number; /** איזה קצה חופשי */ tip: 'a' | 'b' | null }
const ROLES = ['rafter', 'beam', 'purlin', 'girt', 'column'];
/** אלמנטים שנדרשת להם שקיעה ולא זוהתה להם אף תמיכה. אינם נמדדים, ולכן הם נספרים כחסרים */
export const unspanned = (M: Pick<AnalysisModel, 'elements' | 'spans'>): string[] => { const seen = new Set(M.spans.flatMap((s) => s.members)); return [...new Set(M.elements.filter((e) => ROLES.includes(e.role) && !seen.has(e.member)).map((e) => e.member))]; };

/** held: תמיכות לאורך כל אלמנט, מ"מ מתחילתו */
export function spansOf(mem: Member[], joints: Iterable<JointState>, els: Map<string, AnalysisModel['elements']>, held: Map<string, number[]>, at: (q: Member, t: number) => { x: number; y: number; z: number }): Span[] {
  const byId = new Map(mem.map((q) => [q.id, q])), next = new Map<string, { id: string; end: 'a' | 'b' }>(), done = new Set<string>(), out: Span[] = [];
  for (const J of joints) { const s = J.site; if (J.type && (J.family === 'apex' || J.family === 'splice') && s.main && s.mainEnd) { next.set(`${s.sec.id}:${s.end}`, { id: s.main.id, end: s.mainEnd }); next.set(`${s.main.id}:${s.mainEnd}`, { id: s.sec.id, end: s.end }); } }
  for (const q of mem) {
    if (done.has(q.id) || !ROLES.includes(q.role!) || !els.get(q.id)?.length) continue;
    // לקצה אחד של הרצף, ואז לאורכו
    let cur = q, dir: 1 | -1 = 1; const back = new Set([q.id]);
    for (;;) { const n = next.get(`${cur.id}:${dir === 1 ? 'a' : 'b'}`), m = n && byId.get(n.id); if (!m || back.has(m.id) || !els.get(m.id)) break; back.add(m.id); cur = m; dir = n!.end === 'b' ? 1 : -1; }
    const run: { m: Member; id: string; dir: 1 | -1; t0: number; t1: number }[] = [];
    for (let m: Member | undefined = cur; m && !done.has(m.id) && els.get(m.id);) { const l = els.get(m.id)!; done.add(m.id); for (const e of dir === 1 ? l : [...l].reverse()) run.push({ m, id: e.id, dir, t0: dir === 1 ? e.x0 : e.x1, t1: dir === 1 ? e.x1 : e.x0 }); const n = next.get(`${m.id}:${dir === 1 ? 'b' : 'a'}`); m = n && byId.get(n.id); if (n) dir = n.end === 'a' ? 1 : -1; }
    const post = q.role === 'column', on = (m: Member, t: number) => (held.get(m.id) ?? []).some((x) => Math.abs(x - t) < 1), cut = [post || on(run[0]!.m, run[0]!.t0), ...run.map((r, i) => (post ? i === run.length - 1 : on(r.m, r.t1)))]; if (!cut.includes(true)) continue;
    for (let i = 0, k = 0; i < run.length;) {
      let j = i + 1; while (j < run.length && !cut[j]) j++;
      const part = run.slice(i, j), a = at(part[0]!.m, part[0]!.t0), z = part[part.length - 1]!, b = at(z.m, z.t1), L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      out.push({ id: `${cur.id}@${k++}`, role: q.role!, members: [...new Set(part.map((r) => r.m.id))], els: part.map((r) => ({ id: r.id, dir: r.dir })), L, tip: !cut[i] ? 'a' : !cut[j] ? 'b' : null }); i = j;
    }
  }
  return out;
}
