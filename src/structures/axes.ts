import type { AxisIds, StructObj } from '../model/types';

/*
 * זהות של צירים. מזהה אלמנט נבנה מזהות הציר ולא ממספרו הסידורי, ולכן הגדרה, מחבר וכוח נשארים על המסגרת שלהם.
 */
export const firstAxes = (spans: number): AxisIds => ({ ids: Array.from({ length: spans + 1 }, (_, i) => String(i)), next: spans + 1 });
/** הזהויות השמורות, או ברירת המחדל כשאינן מתאימות למספר המרווחים */
export function axisIds(o: Pick<StructObj, 'axes'>, key: string, spans: number): AxisIds {
  const a = o.axes?.[key];
  const ok = a && Array.isArray(a.ids) && a.ids.length === spans + 1 && a.ids.every((x) => typeof x === 'string' && /^\w+$/.test(x)) && new Set(a.ids).size === a.ids.length;
  return ok ? a : firstAxes(spans);
}
/**
 * התאמת זהויות אחרי עריכה חופשית של המרווחים, לפי רישא וסיפא משותפות.
 * כשכל המרווחים שווים אי אפשר לדעת איזו מסגרת נוספה או נמחקה, ולכן השינוי הוא בסוף. לשינוי בהתחלה יש פעולה מפורשת.
 */
export function reconcile(cur: AxisIds, old: number[], now: number[]): AxisIds {
  const n = old.length, k = now.length; let p = 0, s = 0, next = cur.next;
  while (p < Math.min(n, k) && old[p] === now[p]) p++;
  while (s < Math.min(n, k) - p && old[n - 1 - s] === now[k - 1 - s]) s++;
  const r: (string | undefined)[] = new Array(k + 1).fill(undefined), used = new Set<string>(), put = (i: number, id: string) => { if (r[i] === undefined && !used.has(id)) { r[i] = id; used.add(id); } };
  for (let i = 0; i <= p; i++) put(i, cur.ids[i]!);
  for (let i = 0; i < s; i++) put(k - i, cur.ids[n - i]!);
  if (s && n - p - s > 0 && k - p - s > 0) put(k - s, cur.ids[n - s]!);
  const rest = cur.ids.slice(p + 1, s ? n - s : n + 1).filter((x) => !used.has(x));
  return { ids: r.map((x) => x ?? rest.shift() ?? String(next++)), next };
}
/** הוספה או הסרה של הציר הראשון */
export const addFirst = (cur: AxisIds): AxisIds => ({ ids: [String(cur.next), ...cur.ids], next: cur.next + 1 });
export const dropFirst = (cur: AxisIds): AxisIds => ({ ids: cur.ids.slice(1), next: cur.next });

/*
 * זהות של קווים שמספרם נגזר ממרווח: פטות, קורות משנה, עמודי חזית, תאי מסבך, מדרכים.
 * כשהמספר משתנה, קו שומר על מזהה רק אם הוא באותו מקום. השאר מקבלים מזהה חדש, וההגדרות של מה שנעלם מדווחות ואינן עוברות.
 */
/** both: הראשון והאחרון נשארים ראשון ואחרון. sym: גם האמצע. start: רק הראשון. none: מקום בלבד, מתאים גם לקטעים לפי אמצעם. */
export type Anchor = 'both' | 'sym' | 'start' | 'none';
export interface Lines extends AxisIds { pos: number[] }
const GONE = 200;
export const firstLines = (pos: number[], base = 0): Lines => ({ ids: pos.map((_, i) => String(i + base)), next: pos.length + base, pos });
/** הזהויות השמורות של קבוצת קווים, או מספור לפי הסדר */
export function lineIds(o: Pick<StructObj, 'axes'>, key: string, pos: number[], base = 0): Lines {
  const a = o.axes?.[`~${key}`], ok = a && Array.isArray(a.ids) && a.ids.length === pos.length && Number.isInteger(a.next) && a.ids.every((x) => typeof x === 'string' && /^\d+$/.test(x)) && new Set(a.ids).size === pos.length;
  return ok ? { ...a, pos } : firstLines(pos, base);
}
export function reconcileLines(old: Lines, pos: number[], anchor: Anchor): Lines {
  const n = old.pos.length, k = pos.length, was = old.pos;
  // חלוקה שווה עם אותו מספר: הסדר הוא הזהות. מרווח קבוע מההתחלה: הקווים זזים זה ביחס לזה, ולכן גם כאן קובע המקום.
  if (n === k && (anchor !== 'start' || pos.every((x, i) => Math.abs(x - was[i]!) < 1))) return { ...old, pos };
  const r: (string | undefined)[] = new Array(k).fill(undefined), from = new Map<number, number>();
  // הסדר נשמר: קו אינו יכול לעקוף קו אחר
  const put = (i: number, j: number) => { if (r[i] !== undefined || [...from].some(([a, b]) => b === j || (a < i) !== (b < j))) return; r[i] = old.ids[j]!; from.set(i, j); };
  if (n && k && anchor !== 'none') put(0, 0);
  if (n > 1 && k > 1 && (anchor === 'both' || anchor === 'sym')) put(k - 1, n - 1);
  const gaps = [was, pos].flatMap((l) => l.slice(1).map((x, i) => x - l[i]!)).filter((x) => x > 1), tol = gaps.length ? Math.min(...gaps) / 4 : 100, A = was[n - 1] ?? 0, B = pos[k - 1] ?? 0;
  const far = (x: number, y: number) => Math.min(Math.abs(x - y), ...(anchor === 'both' || anchor === 'sym' ? [Math.abs(A - x - (B - y))] : []), ...(anchor === 'sym' ? [Math.abs(x - A / 2 - (y - B / 2))] : []));
  const near = pos.flatMap((y, i) => was.map((x, j) => ({ i, j, d: far(x, y) }))).filter((q) => q.d <= tol).sort((a, b) => a.d - b.d || a.i - b.i);
  for (const q of near) if (q.d < 1) put(q.i, q.j);
  // קו שנעלם וחזר בדיוק לאותו מקום הוא אותו קו
  const gone = (old.gone ?? []).filter(([id, x]) => { const i = pos.findIndex((y, j) => r[j] === undefined && Math.abs(x - y) < 1); if (i < 0) return true; r[i] = id; return false; });
  for (const q of near) put(q.i, q.j);
  let next = old.next; const ids = r.map((x) => x ?? String(next++)), used = new Set(ids), lost = old.ids.flatMap((id, j): [string, number][] => (used.has(id) ? [] : [[id, was[j]!]]));
  return { ids, next, pos, gone: [...gone, ...lost].slice(-GONE) };
}
/** קבוצה שנעלמה כולה, למשל כשמכבים פטות קיר. כשהיא חוזרת, רק מה שבאותו מקום מקבל את המזהה הקודם. */
export const retire = (l: Lines): AxisIds => ({ ids: [], next: l.next, gone: [...(l.gone ?? []), ...l.ids.map((id, i): [string, number] => [id, l.pos[i]!])].slice(-GONE) });
