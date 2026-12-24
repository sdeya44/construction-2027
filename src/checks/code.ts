import { recommendedCode } from '../model/defaults';
import type { CodeData, CodeGamma } from '../model/types';

/*
 * נתוני התקן שבתוקף בזמן החישוב. כל חישוב נכנס דרך withCode, ולכן אי אפשר לערבב מקדמים של שני פרויקטים.
 * מחוץ ל-withCode פועלים הערכים המומלצים.
 */
let active: CodeData = recommendedCode();
export const gamma = (): Readonly<CodeGamma> => active.gamma;
export const activeNote = (): string => codeNote(active);
export function withCode<T>(code: CodeData, run: () => T): T {
  const prev = active; active = code;
  try { return run(); } finally { active = prev; }
}
const KEYS = ['M0', 'M1', 'M2', 'M5', 'c'] as const;
export const isRecommended = (c: CodeData): boolean => { const r = recommendedCode().gamma; return KEYS.every((k) => c.gamma[k] === r[k]); };
/** הבעיה בנתונים, או null. מקדם קטן מ-1 אינו מתקבל, ושינוי מקדם בלי מקור אינו מתקבל. */
export function codeProblem(c: CodeData): string | null {
  for (const k of KEYS) { const v = c.gamma[k]; if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 3) return `מקדם ביטחון γ${k} אינו תקין: ${String(v)}`; }
  return !isRecommended(c) && !c.annex.trim() ? 'מקדמי הביטחון שונו בלי לציין מקור (נספח לאומי או מסמך)' : null;
}
/** מה לומר בדוח על מקור הערכים */
export const codeNote = (c: CodeData): string => (isRecommended(c)
  ? `${c.edition}, ערכים מומלצים.${c.annex.trim() ? ` נרשם: ${c.annex.trim()}` : ' הנספח הלאומי של ת"י 1225 לא היה זמין'}`
  : `${c.edition}, מקדמים לפי: ${c.annex.trim()}. הערכים הוזנו ידנית ולא אומתו`);
