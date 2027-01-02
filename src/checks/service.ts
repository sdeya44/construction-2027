import type { Model } from '../connect/engine';
import type { Sag } from '../model/types';

/*
 * שקיעות. הערכים נמדדים באנליזה בצירופי השירות, וכאן רק מושווים לגבול שבהגדרות ההנדסיות.
 * קורות וקורות גג: הרכיב האנכי. פטות ועמודים: השקול בניצב למפתח, כי הם מתכופפים בשני הצירים ובקיר העומס אופקי.
 * קצה חופשי מושווה לאותו גבול ביחס לאורך הזיז, בלי הקלה.
 */
export type SagKind = 'beam' | 'purlin' | 'girt' | 'post';
export const KINDS: SagKind[] = ['beam', 'purlin', 'girt', 'post'];
export const sagKind = (s: Pick<Sag, 'role'>): SagKind => (s.role === 'purlin' || s.role === 'girt' ? s.role : s.role === 'column' ? 'post' : 'beam');
export const SAG_NAME: Record<SagKind, string> = { beam: 'קורה', purlin: 'פטת גג', girt: 'פטת קיר', post: 'כיפוף עמוד' };
export const PART_NAME = { total: 'קבוע ומשתנה', variable: 'עומס משתנה בלבד' } as const;
/** ההגדרה שקובעת כל גבול */
export const LIMIT_ID: Record<SagKind | 'drift', string> = { drift: 'driftLimit', beam: 'beamLimit', purlin: 'purlinLimit', girt: 'girtLimit', post: 'postLimit' };
type Part = keyof typeof PART_NAME;
/** הערך שמושווה לגבול */
export const sagOf = (s: Sag, part: Part) => (sagKind(s) === 'beam' ? (part === 'total' ? s.v : s.vv) : part === 'total' ? s.r : s.vr);
export const ratio = (s: Sag, part: Part) => Math.abs(sagOf(s, part)[0]) / s.L;
export const over = (r: number, limit: number) => r > 1 / limit + 1e-12;
export const perL = (r: number, L = 'L') => (r > 1e-5 ? `${L}/${Math.floor(1 / r + 1e-9)}` : '0');

type Source = Pick<Model, 'defl' | 'design'>;
const all = (m: Pick<Model, 'defl'>) => Object.values(m.defl ?? {});
/** המפתחים של אלמנט אחד, החמור ראשון */
export const memberSag = (m: Source, id: string): Sag[] => all(m).filter((s) => s.members.includes(id)).sort((a, b) => ratio(b, m.design.limits.part) - ratio(a, m.design.limits.part));
/** המפתח החמור מכל סוג */
export function worst(m: Source): Partial<Record<SagKind, Sag>> {
  const o: Partial<Record<SagKind, Sag>> = {}, p = m.design.limits.part; for (const s of all(m)) { const k = sagKind(s); if (!o[k] || ratio(s, p) > ratio(o[k]!, p)) o[k] = s; } return o;
}
/** העמוד שראשו זז הכי הרבה ביחס לגובהו */
export const head = (m: Pick<Model, 'defl'>): Sag | null => all(m).reduce<Sag | null>((a, s) => (s.top && (!a || s.top[0] / s.L > a.top![0] / a.L) ? s : a), null);
/** מפתחים שחורגים מהגבול, אחד לכל אלמנט: החמור שלו */
export function exceeded(m: Source): { id: string; s: Sag; limit: number }[] {
  const by = new Map<string, { id: string; s: Sag; limit: number }>(), { part } = m.design.limits;
  for (const s of all(m)) { const limit = m.design.limits[sagKind(s)], id = s.members[0]!, o = by.get(id); if (over(ratio(s, part), limit) && (!o || ratio(s, part) > ratio(o.s, part))) by.set(id, { id, s, limit }); }
  return [...by.values()];
}
/** קורות שעומדות בגבול האנכי, אבל התזוזה האופקית שלהן מעבירה את השקול מעליו. לזה אין גבול, ולכן אין מסקנה */
export const sideways = (m: Source): Sag[] => { const { part, beam } = m.design.limits; return all(m).filter((s) => sagKind(s) === 'beam' && !over(ratio(s, part), beam) && over((part === 'total' ? s.r : s.vr)[0] / s.L, beam)); };
