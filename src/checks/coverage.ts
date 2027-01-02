import { itemOf, type Gap, type GapKind } from '../basis';
import { sec } from '../profiles/sec';
import { exceeded, KINDS, LIMIT_ID, over as past, PART_NAME, perL, ratio, SAG_NAME, sagOf, sideways, worst } from './service';
import type { Model } from '../connect/engine';
import type { Envelope } from '../envelope';
import type { ValidationIssue } from '../model/types';

/*
 * מצב כל קבוצת בדיקות. בדיקה שלא רצה, חסרה או נדחתה לעולם אינה נספרת כבדיקה שעברה.
 */
export type CheckId = 'basis' | 'geometry' | 'analysis' | 'stability' | 'members' | 'thin' | 'connections' | 'deflection' | 'fabrication';
/** pass: הושלם. partial: רץ, ונשאר מה שלא נבדק. stale: חושב לקלט אחר. not-run: טרם בוצע. deferred: המשתמש דחה, עם סיבה. unavailable: אין בתוכנה. na: אין במודל מה לבדוק. */
export type CheckState = 'pass' | 'partial' | 'fail' | 'stale' | 'not-run' | 'deferred' | 'unavailable' | 'na';
export interface CheckItem { id: CheckId; name: string; state: CheckState; why: string[] }
export const STATE_NAME: Record<CheckState, string> = { pass: 'הושלם', partial: 'חלקי', fail: 'נכשל', stale: 'לא עדכני', 'not-run': 'טרם נבדק', deferred: 'נדחה', unavailable: 'אין בתוכנה', na: 'לא חל' };

/** בעיות חוזק ואנליזה. אינן מונעות טיוטה למתכנן, ומונעות ייצור. */
const DESIGN = new Set(['STRENGTH', 'STALE_FORCES', 'FORCES_PARTIAL', 'SERVICE', 'MEMBER', 'THIN', 'BRACING', 'STIFFNESS']);
export const isDesign = (i: ValidationIssue) => DESIGN.has(i.code);
const by = (x: number) => (x > 1e-5 ? `H/${Math.round(1 / x)}` : '0');

export function coverage(m: Model, env: Envelope): CheckItem[] {
  if (!m.elems.length) return [];
  const out: CheckItem[] = [], put = (id: CheckId, name: string, state: CheckState, ...why: string[]) => out.push({ id, name, state, why }), f = m.forces, done = f.state === 'complete';
  const bad0 = m.issues.filter((i) => i.code === 'BASIS').length, g = (k: GapKind) => m.gaps.filter((x) => x.kind === k), name = (l: Gap[]) => l.map((x) => itemOf(x.id)!.label).join(', '), say = (k: GapKind, t: string) => (g(k).length ? [`${t}: ${name(g(k))}`] : []);
  put('basis', 'הגדרות הנדסיות', bad0 ? 'fail' : m.gaps.length ? 'partial' : 'pass', ...(bad0 ? [`${bad0} ערכים לא תקינים או בלי מקור`] : []), ...say('site', 'ערכי התחלה שלא נקבעו לפרויקט'), ...say('value', 'חסר ערך'), ...say('decide', 'לא הוחלט אם חל'), ...say('reason', 'סומן כלא חל, בלי נימוק'), ...say('uncovered', 'חל, ואינו מחושב בתוכנה'));
  const errs = [...m.issues, ...env.issues].filter((i) => i.severity === 'error' && !isDesign(i) && i.code !== 'BASIS').length;
  put('geometry', 'גאומטריה והתנגשויות', errs ? 'fail' : 'pass', ...(errs ? [`${errs} בעיות`] : []), `כל חלקי השלד והמחברים נבדקו זה מול זה. חדירה עד ${m.design.clash} מ"מ נחשבת סבולת. חיפוי ומזחלות אינם נכללים`);
  const ran: CheckState = f.state === 'none' ? 'not-run' : f.state === 'stale' || f.state === 'invalid' ? 'stale' : 'partial';
  put('analysis', 'אנליזה, סדר ראשון ושני', done ? 'pass' : ran, ...(done ? [`${f.rows} רשומות כוח, כולן התקבלו`, 'שני המנועים משתמשים באותו מודל, ולכן הנחות המודל עצמן לא אומתו'] : f.reasons));
  const slack = m.issues.filter((i) => i.code === 'BRACING');
  put('stability', 'יציבות המבנה', slack.length ? 'fail' : ran, ...slack.map((i) => i.message), ...(done ? ['הכוח שהאגפים הלחוצים מפעילים על הפטות והקשירה נכלל, לפי EN 1993-1-1 5.3.3', 'סדר שני ומצב הקריסה נבדקו בכל צירוף הרס. יציבות של אלמנט בודד נבדקת בנפרד, בחוזק ויציבות אלמנטים'] : []));
  const cold = m.elems.filter((e) => sec(e.profile).cold).length, all = [...m.memberReports.values()], thin = all.filter((r) => sec(m.byId.get(r.id)!.profile).cold), ms = all.filter((r) => !thin.includes(r)), over = ms.filter((r) => r.status === 'fail').length, blind = ms.filter((r) => r.status === 'none'), broke = m.issues.some((i) => i.code === 'MEMBER');
  put('members', 'חוזק ויציבות אלמנטים', !(m.elems.length - cold) ? 'na' : broke ? 'fail' : !ms.length ? 'not-run' : 'partial', ...(ms.length ? [`${ms.length - over - blind.length} מתוך ${ms.length} עומדים במה שנבדק`] : f.state === 'none' ? [] : ['אין כוחות לאורך האלמנטים']), ...(over ? [`${over} לא עומדים`] : []), ...(blind.length ? [`${blind.length} בלי מסקנה: ${[...new Set(blind.flatMap((r) => r.open))].slice(0, 3).join('. ')}`] : []), ...(ms.length ? ['לפי EN 1993-1-1. לא נבדקו עיוות מלוכד, קריסה פיתולית של חתך פתוח והחלשת החתך בקדחים'] : []));
  if (cold) {
    const bad = thin.filter((r) => r.status === 'fail').length, dim = thin.filter((r) => r.status === 'none'), hold = thin.length - bad - dim.length;
    put('thin', 'פטות דקות דופן, EN 1993-1-3', m.issues.some((i) => i.code === 'THIN') ? 'fail' : !thin.length ? 'not-run' : 'partial', ...(thin.length ? [`${hold} מתוך ${thin.length} עומדות במה שנבדק`] : f.state === 'none' ? [] : ['אין כוחות לאורך הפטות']), ...(bad ? [`${bad} לא עומדות`] : []), ...(dim.length ? [`${dim.length} בלי מסקנה: ${dim[0]!.open[0]}`] : []), ...(thin.length ? ['לפי EN 1993-1-3. קשיחות החיפוי באה מהיצרן, ובלעדיו מחושבת מהפח שבהגדרות. לא נבדקו ההברגה, מסירת הכוח מהחיפוי ושקיעות'] : []));
  }
  const js = [...m.joints.values()].filter((j) => j.type), cross = js.filter((j) => j.family === 'cross').length, l = js.filter((j) => j.family !== 'cross'), n = (s: string | null) => l.filter((j) => (j.report?.status ?? null) === s).length, outside = new Set(m.issues.filter((i) => i.code === 'EXTERNAL' && i.jointId).map((i) => i.jointId!)), soft = m.issues.filter((i) => i.code === 'STIFFNESS').length, bad = l.filter((j) => j.report?.status === 'fail' && !outside.has(j.id)).length, ok = n('partial'), open = n('none'), no = n(null);
  put('connections', 'מחברים', !l.length ? m.sites.size ? 'not-run' : 'na' : bad || soft ? 'fail' : no === l.length ? 'not-run' : 'partial', ...(ok ? [`${ok} מתוך ${l.length} עומדים במה שנבדק`] : []), ...(bad ? [`${bad} לא עומדים`] : []), ...(outside.size ? [`${outside.size} נסגרו בחישוב חיצוני`] : []), ...(soft ? [`ב-${soft} המומנט גבוה מתחום התוקף של הקשיחות`] : []), ...(open ? [`${open} בלי מסקנה`] : []), ...(no ? [`${no} בלי כוחות תכן`] : []), ...((k) => (k ? [`${k} בסיסים בלי מידות יסוד: העיגון בבטון לא הוכח`] : []))(l.filter((j) => j.family === 'base' && !((j.params.fL || m.design.foot.L) && (j.params.fW || m.design.foot.W) && (j.params.fH || m.design.foot.H))).length), ...(cross ? [`${cross} הצטלבויות של אלכסונים אינן מחוברות במודל, ולכן אין בהן כוח לבדיקה`] : []));
  const dr = m.drift, L = m.design.limits, w = worst(m), sag = f.sag, lost = !m.defl || !sag ? null : sag.lost, bads = exceeded(m).length, side = sideways(m).length, full = Object.values(m.defl ?? {}).some((s) => { const e = m.byId.get(s.members[0]!); return e && sec(e.profile).cold; });
  const seen = KINDS.flatMap((k) => { const s = w[k]; if (!s) return []; const [x, c] = sagOf(s, L.part); return [`${SAG_NAME[k]}: ${perL(ratio(s, L.part))}, ${Math.abs(x).toFixed(0)} מ"מ (${c}). הגבול: L/${L[k]}`]; });
  const start = g('site').filter((x) => x.id === LIMIT_ID.drift || KINDS.some((k) => w[k] && x.id === LIMIT_ID[k]));
  // בדיקה שעומדת בכל הגבולות נשארת חלקית: יש תמיד מה שלא נבדק
  const rest = [...(lost === null ? ['השקיעות לא נמדדו בהרצה הזו. הרצה חוזרת של האנליזה תמדוד אותן'] : lost ? [`חסרה שקיעה ב-${lost} מתוך ${sag!.of} מפתחים`] : []), ...(start.length ? [`גבולות שהם ערכי התחלה ועוד לא אושרו לפרויקט: ${name(start)}`] : []), ...(side ? [`ב-${side} קורות השקול עם התזוזה האופקית עובר את L/${L.beam}. הגבול חל על האנכי בלבד, ולאופקי לא נקבע גבול`] : []),
    ...(full ? ['פטות דקות דופן חושבו לפי החתך המלא, בלי חתך יעיל (EN 1993-1-3 7.1) ובלי מכפלת האינרציה של Z'] : []), ...(m.design.actions.snow && m.design.actions.wind ? ['שלג יחד עם רוח לא נבדק במצב שירות'] : [])];
  put('deflection', 'שקיעות והיסטים', done && dr !== null && (past(dr, L.drift) || bads) ? 'fail' : ran, ...(done && dr !== null ? [`היסט מרבי של ראש עמוד: ${by(dr)}. הגבול: H/${L.drift}`, ...seen, ...(bads ? [`${bads} אלמנטים חורגים מגבול השקיעה`] : []), ...rest, `${PART_NAME[L.part]}, צירוף אופייני, סדר ראשון. לא נבדקו גמישות המחברים והיסודות, הפרש היסט בין מסגרות סמוכות ורעידות`] : []));
  const long = m.issues.filter((i) => i.code === 'LENGTH').length; put('fabrication', 'התאמה לייצור', 'partial', ...(long ? [`${long} אלמנטים ארוכים ממוט הגלם`] : []), 'לא נבדקו גישה להידוק ולריתוך, וקובצי החיתוך מול מכונה');
  return out;
}
