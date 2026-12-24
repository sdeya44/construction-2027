import type { Model } from '../connect/engine';
import type { Envelope } from '../envelope';
import { CLASH_TOL } from '../geometry/clash';
import type { ValidationIssue } from '../model/types';

/*
 * מצב כל קבוצת בדיקות. בדיקה שלא רצה, חסרה או נדחתה לעולם אינה נספרת כבדיקה שעברה.
 */
export type CheckId = 'geometry' | 'analysis' | 'stability' | 'members' | 'connections' | 'deflection' | 'fabrication';
/** pass: הושלם. partial: רץ, ונשאר מה שלא נבדק. stale: חושב לקלט אחר. not-run: טרם בוצע. unavailable: אין בתוכנה. */
export type CheckState = 'pass' | 'partial' | 'fail' | 'stale' | 'not-run' | 'unavailable';
export interface CheckItem { id: CheckId; name: string; state: CheckState; why: string[] }
export const STATE_NAME: Record<CheckState, string> = { pass: 'הושלם', partial: 'חלקי', fail: 'נכשל', stale: 'לא עדכני', 'not-run': 'טרם נבדק', unavailable: 'אין בתוכנה' };

/** בעיות חוזק ואנליזה. אינן מונעות טיוטה למתכנן, ומונעות ייצור. */
const DESIGN = new Set(['STRENGTH', 'STALE_FORCES', 'FORCES_PARTIAL']);
export const isDesign = (i: ValidationIssue) => DESIGN.has(i.code);
const by = (x: number) => (x > 1e-5 ? `H/${Math.round(1 / x)}` : '0');

export function coverage(m: Model, env: Envelope): CheckItem[] {
  if (!m.elems.length) return [];
  const out: CheckItem[] = [], put = (id: CheckId, name: string, state: CheckState, ...why: string[]) => out.push({ id, name, state, why }), f = m.forces, done = f.state === 'complete';
  const errs = [...m.issues, ...env.issues].filter((i) => i.severity === 'error' && !isDesign(i) && i.code !== 'CODE').length;
  put('geometry', 'גאומטריה והתנגשויות', errs ? 'fail' : 'pass', ...(errs ? [`${errs} בעיות`] : []), `כל חלקי השלד והמחברים נבדקו זה מול זה. חדירה עד ${CLASH_TOL} מ"מ נחשבת סבולת. חיפוי ומזחלות אינם נכללים`);
  const ran: CheckState = f.state === 'none' ? 'not-run' : f.state === 'stale' || f.state === 'invalid' ? 'stale' : 'partial';
  put('analysis', 'אנליזה', done ? 'pass' : ran, ...(done ? [`${f.rows} רשומות כוח, כולן התקבלו`, 'שני המנועים משתמשים באותו מודל, ולכן הנחות המודל עצמן לא אומתו'] : f.reasons));
  put('stability', 'יציבות המבנה', ran, ...(done ? ['סדר שני ומצב הקריסה נבדקו בכל צירוף הרס. יציבות של אלמנט בודד לא נבדקה'] : []));
  put('members', 'חוזק ויציבות אלמנטים', 'unavailable', `${m.elems.length} עמודים, קורות, אלכסונים ופטות`);
  const js = [...m.joints.values()].filter((j) => j.type), cross = js.filter((j) => j.family === 'cross').length, l = js.filter((j) => j.family !== 'cross'), n = (s: string | null) => l.filter((j) => (j.report?.status ?? null) === s).length, bad = n('fail'), ok = n('partial'), open = n('none'), no = n(null);
  put('connections', 'מחברים', bad ? 'fail' : no === l.length ? 'not-run' : 'partial', ...(ok ? [`${ok} מתוך ${l.length} עומדים במה שנבדק`] : []), ...(bad ? [`${bad} לא עומדים`] : []), ...(open ? [`${open} בלי מסקנה`] : []), ...(no ? [`${no} בלי כוחות תכן`] : []), ...(cross ? [`${cross} הצטלבויות של אלכסונים אינן מחוברות במודל, ולכן אין בהן כוח לבדיקה`] : []));
  const dr = m.drift; put('deflection', 'שקיעות והיסטים', ran, ...(done && dr !== null ? [`היסט מרבי של ראש עמוד ${by(dr)}. לא הוגדר גבול מותר, ושקיעות לא נבדקו`] : []));
  const long = m.issues.filter((i) => i.code === 'LENGTH').length; put('fabrication', 'התאמה לייצור', 'partial', ...(long ? [`${long} אלמנטים ארוכים ממוט הגלם`] : []), 'לא נבדקו גישה להידוק ולריתוך, וקובצי החיתוך מול מכונה');
  return out;
}
