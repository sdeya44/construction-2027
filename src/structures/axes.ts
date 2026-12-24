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
