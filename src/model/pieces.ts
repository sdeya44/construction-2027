/**
 * קטעים של אלמנט שיש בו חיבורי המשך, והגדרות הצמתים שתלויות בהם.
 * קטע נקרא לפי מספרו (E~1, E~2), ולכן כל חיתוך משנה את שמות הקטעים שאחריו.
 * כאן כל הגדרה עוברת לפי המקום הפיזי שלה באלמנט. הגדרה שהמקום שלה נעלם נמחקת, ולעולם אינה עוברת למחבר אחר.
 */
import type { Project } from './types';

type Mm = number;

/** קטע לאורך האלמנט, במ"מ מתחילתו */
export interface Piece { id: string; s0: Mm; s1: Mm }
/** קצה קרוב מזה אינו מקבל חיבור המשך */
export const MIN_PIECE = 100;
export const rootOf = (id: string): string => id.replace(/~\d+$/, '');
export function piecesOf(root: string, L: Mm, cuts: readonly Mm[] = []): Piece[] {
  const s = [0, ...cuts.filter((t) => t > MIN_PIECE && t < L - MIN_PIECE).sort((a, b) => a - b), L];
  return s.slice(1).map((s1, i) => ({ id: s.length > 2 ? `${root}~${i + 1}` : root, s0: s[i]!, s1 }));
}

type End = 'a' | 'b';
/** הפניה לאלמנט בתוך מזהה צומת: אלמנט או קטע, ואם יש, הקצה שלו */
export interface Ref { id: string; end?: End }
const REF = /([^~@*:]+(?:~\d+(?=[:~@*]|$))?)(?::([ab]))?/g;
const text = (r: Ref) => r.id + (r.end ? `:${r.end}` : '');
/** מחליף הפניות במזהה צומת. null: הצומת נעלם. flip: שני הצדדים של הצומת התחלפו, כי המזהה ממוין. */
export function renameKey(key: string, f: (r: Ref) => Ref | null): { key: string; flip: boolean } | null {
  const refs: Ref[] = [], seps: string[] = []; let at = 0;
  for (const m of key.matchAll(REF)) { if (refs.length) seps.push(key.slice(at, m.index)); refs.push({ id: m[1]!, ...(m[2] ? { end: m[2] as End } : {}) }); at = m.index + m[0].length; }
  const now: string[] = []; for (const r of refs) { const x = f(r); if (!x) return null; now.push(text(x)); }
  const flip = now.length === 2 && (seps[0] === '~' || seps[0] === '*') && now[0]! > now[1]!;
  if (flip) now.reverse();
  return { key: now.map((t, i) => (i ? seps[i - 1]! : '') + t).join(''), flip };
}

/** מעביר את כל הספרים שהמפתח שלהם הוא צומת. lost: הגדרות של צמתים שאינם קיימים עוד. */
export function renameJoints(p: Project, f: (r: Ref, key: string) => Ref | null): { p: Project; lost: string[] } {
  const lost = new Set<string>();
  const book = <T,>(b: Record<string, T>, user = true, sided = false): Record<string, T> => {
    const o: Record<string, T> = {}; let same = true;
    for (const [k, x] of Object.entries(b)) {
      const r = renameKey(k, (q) => f(q, k)); if (!r) { if (user) lost.add(k); same = false; continue; }
      // פרט שנערך ביד קשור לצד מסוים. אם הצדדים התחלפו הוא היה מתהפך, ולכן הוא נשאר בלי צומת ומדווח ברשימת הבעיות
      const to = r.flip && sided ? k : r.key; if (to !== k) same = false; o[to] = x;
    }
    return same ? b : o;
  };
  const joints = book(p.joints, true, true), loads = book(p.loads), fixity = book(p.fixity), policy = p.autoConnectionPolicy, existing = policy && book(policy.existing, false);
  if (joints === p.joints && loads === p.loads && fixity === p.fixity && existing === policy?.existing) return { p, lost: [] };
  return { p: { ...p, joints, loads, fixity, ...(policy && existing ? { autoConnectionPolicy: { ...policy, existing } } : {}) }, lost: [...lost] };
}

/**
 * מעביר הגדרות מהקטעים הישנים לחדשים. שתי הרשימות באותה מערכת מרחקים.
 * at: מקום הצומת לאורך האלמנט, למזהים בלי קצה (פטה על נושא, הצטלבות).
 */
export function rekeyPieces(p: Project, was: readonly Piece[], now: readonly Piece[], at: (key: string) => Mm | null): { p: Project; lost: string[] } {
  const old = new Map(was.map((x, i) => [x.id, i])), next = new Set(now.map((x) => x.id)), root = rootOf(was[0]!.id);
  return renameJoints(p, (r, key) => {
    if (rootOf(r.id) !== root) return r;
    const i = old.get(r.id);
    // הגדרה יתומה מקודם: נשארת יתומה, אבל אסור שתתעורר על קטע חדש
    if (i === undefined) return next.has(r.id) ? null : r;
    const o = was[i]!;
    if (r.end) {
      const outer = r.end === 'a' ? i === 0 : i === was.length - 1, s = r.end === 'a' ? o.s0 : o.s1;
      const x = outer ? (r.end === 'a' ? now[0] : now[now.length - 1]) : now.find((q, k) => (r.end === 'a' ? k > 0 : k < now.length - 1) && Math.abs((r.end === 'a' ? q.s0 : q.s1) - s) < 1);
      return x ? { id: x.id, end: r.end } : null;
    }
    const s = at(key); if (s === null) return now.length === 1 ? { id: now[0]!.id } : null;
    // מעל חיתוך הצומת שייך לקטע הראשון, כמו בזיהוי הצמתים
    const x = now.find((q) => s >= q.s0 - 60 && s <= q.s1 + 60); return x ? { id: x.id } : null;
  });
}
