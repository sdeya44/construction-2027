import { placedCheck } from '../checks/placed';
import type { StrengthReport } from '../checks/report';
import type { ConnChoice } from '../model/types';
import { runCheck, type CheckCtx, type ConnType } from './conntype';

const additive = (c: ConnChoice | null) => Object.values(c?.edits ?? {}).some((e) => (e.addW ?? 0) > 0 || (e.addH ?? 0) > 0);
/** האם השינוי הידני משנה את מה שהחישוב הפרמטרי מניח על הפרט */
export function handEdited(c: ConnChoice | null): boolean {
  if (!c) return false;
  if(c.featureDrives?.length||c.coreCuts?.length||c.coreDimensions)return true;
  return !!c.comps?.some((q) => q.k !== 'stiff') || Object.values(c.bolts ?? {}).some((e) => e.off || e.dx || e.dy)
    || Object.values(c.edits ?? {}).some((e) => !!e.holes?.length || !!e.chamfer || (e.addW ?? 0) < 0 || (e.addH ?? 0) < 0 || Object.values(e.corners ?? {}).some(([x, y]) => x || y));
}
/**
 * בדיקת חוזק של צומת. פרט מוכן נבדק בחישוב של הסוג שלו;
 * פרט שהמשתמש שינה נבדק מהגאומטריה שהוצבה בפועל, כי החישוב הפרמטרי אינו רואה את השינוי.
 */
export function checkJoint(t: ConnType, c: CheckCtx, ch: ConnChoice | null): StrengthReport {
  if(ch?.coreCuts?.length)return {status:'none',rows:[],rules:[],open:['חוזק החלקים לאחר חיסור בוליאני טרם נבדק'],missing:['חוזק נטו וייצור לאחר העיבוד אינם מאומתים'],maxUtil:0};
  if(ch?.featureDrives?.length)return {status:'none',rows:[],rules:[],open:['שינוי ישיר ברכיב דורש אימות עצמאי של החוזק והקשיחות'],missing:['החוזק של הגאומטריה הערוכה לא חושב'],maxUtil:0};
  const edited = handEdited(ch), noPlaced = c.site.family === 'base' || c.site.family === 'cross' || c.site.family === 'fly' || c.site.family === 'hang';
  if (t.check && (!edited || noPlaced)) {
    const r = runCheck(t, c), open = [...r.open];
    if (ch?.comps?.some((q) => q.k === 'stiff')) open.push('הצלעות שנוספו ידנית: תרומתן אינה מחושבת');
    if (additive(ch)) open.push('הגדלת פלטה ידנית: החישוב לפי המידות המקוריות');
    if (edited) return { ...r, open, status: r.status === 'fail' ? 'fail' : 'none', uncovered: [...(r.uncovered ?? []), 'השינוי הידני בפרט'] };
    return { ...r, open };
  }
  return placedCheck(c);
}
