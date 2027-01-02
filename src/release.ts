import {auditParts} from './fab/one';
import { approvalOf, fabricationKey } from './approval';
import { coverage, isDesign } from './checks/coverage';
import { openChecks } from './external';
import type { Model } from './connect/engine';
import { sourceOf } from './core/source';
import type { Envelope } from './envelope';
import { computeFabrication, type Fabrication } from './fab/marks';
import type { Project } from './model/types';

/**
 * שער השחרור. כל קובץ שיוצא מהתוכנה נכתב מאישור הפקה (Release), ואישור נוצר רק כאן.
 * האישור מבטיח שהמודל, המעטפת והסימון חושבו כולם מאותו קלט, ושאין בעיה חוסמת.
 * draft: שרטוטים, רשימות ו-IFC לעבודה מול המתכנן. קובצי חיתוך אינם נכתבים ממנו.
 * production: כל הקבצים. נדרש אישור הנדסי תקף למהדורה, אין בעיה חוסמת, וכל בדיקה שהתוכנה לא השלימה נסגרה בחישוב חיצוני מצורף ובתוקף.
 * הכותבים עצמם בודקים את האישור, ולכן גם קריאה ישירה לפונקציה בלי אישור נדחית.
 */
export type ReleaseCode = 'INVALID_MODEL' | 'STALE_MODEL' | 'RELEASE_BLOCKED' | 'OPEN_CHECKS' | 'NOT_APPROVED';
export type ReleaseKind = 'draft' | 'production';
export interface Refusal { code: ReleaseCode; message: string }
export class ReleaseError extends Error {
  readonly code: ReleaseCode;
  constructor(readonly reasons: Refusal[]) { super(reasons.map((r) => r.message).join('. ')); this.name = 'ReleaseError'; this.code = reasons[0]!.code; }
}

export interface Release { readonly kind: ReleaseKind; readonly p: Project; readonly m: Model; readonly env: Envelope; readonly fab: Fabrication }
export interface ReleaseInput {
  kind: ReleaseKind;
  p: Project; m: Model; env: Envelope;
  /** הקלט הפעיל ברגע הבדיקה. נבדק שוב לפני מסירת הקובץ, כדי לתפוס עריכה בזמן ההפקה. */
  current: () => Project;
  /** הודעת הכשל של החישוב האחרון, אם נכשל */
  failed?: string | null;
  fab?: Fabrication;
}

const issued = new WeakMap<object, () => Project>();

/** למה אי אפשר להפיק עכשיו. רשימה ריקה: אפשר. */
export function refusals({ kind, p, m, env, current, failed, fab }: ReleaseInput): Refusal[] {
  if (failed) return [{ code: 'INVALID_MODEL', message: `החישוב לא הושלם: ${failed}` }];
  if (current() !== p || sourceOf(m) !== p || sourceOf(env) !== p || (fab && sourceOf(fab) !== p)) return [{ code: 'STALE_MODEL', message: 'המודל המחושב אינו תואם לקלט הנוכחי' }];
  if(Object.values(p.joints).some(c=>c.coreCuts?.length))return [{code:'OPEN_CHECKS',message:'הפקת ייצור רגילה חסומה: פעולות הליבה זמינות בתיק גאומטריה נמדד, ללא אישור חוזק, קובצי מכונה או שרטוטי ייצור מלאים'}];
  if(kind==='production'&&m.issues.some(i=>i.code==='SHED_REVIEW'))return [{code:'OPEN_CHECKS',message:'תצורת סככה מורחבת דורשת אימות מסלול עומסים, חיבורים ותכן לפני שחרור לייצור'}];
  const n = [...m.issues, ...env.issues].filter((i) => i.severity === 'error' && !(kind === 'draft' && isDesign(i))).length, what = kind === 'draft' ? 'טיוטה' : 'הוצאה לייצור';
  if (n) return [{ code: 'RELEASE_BLOCKED', message: n === 1 ? `בעיה אחת חוסמת ${what}` : `${n} בעיות חוסמות ${what}` }];
  const open = kind === 'production' ? openChecks(p, m, coverage(m, env)) : [];
  if (open.length) return [{ code: 'OPEN_CHECKS', message: `${open.length === 1 ? 'בדיקה אחת לא הושלמה, ואין לה' : `${open.length} בדיקות לא הושלמו, ואין להן`} חישוב חיצוני בתוקף: ${open.map((c) => c.name).join(', ')}` }];
  if (kind === 'production' && !approvalOf(p)) return [{ code: 'NOT_APPROVED', message: p.approval ? `התוכן השתנה אחרי האישור של ${p.approval.by}. נדרש אישור חדש למהדורה` : 'למהדורה הזו אין אישור הנדסי' }];
  return [];
}

/** הדרך היחידה ליצור אישור הפקה */
export function openRelease(s: ReleaseInput): Release {
  const why = refusals(s); if (why.length) throw new ReleaseError(why);
  const r: Release = Object.freeze({ kind: s.kind, p: s.p, m: s.m, env: s.env, fab: s.fab ?? computeFabrication(s.p, s.m) });
  verifyOutput(r);
  issued.set(r, s.current); return r;
}

/** נקרא בכל כותב קבצים, ושוב לפני המסירה למשתמש. items: מה שנכתב לקובץ, וחייב להגיע מאותו קלט. */
export function assertRelease(r: Release, ...items: object[]): void {
  const current = r && typeof r === 'object' ? issued.get(r) : undefined;
  if (!current) throw new ReleaseError([{ code: 'RELEASE_BLOCKED', message: 'אין אישור הפקה לקובץ הזה' }]);
  if (current() !== r.p) throw new ReleaseError([{ code: 'STALE_MODEL', message: 'המודל השתנה בזמן ההפקה. הקובץ לא נמסר' }]);
  if (items.some((x) => sourceOf(x) !== r.p)) throw new ReleaseError([{ code: 'STALE_MODEL', message: 'התוכן לקובץ חושב מקלט אחר' }]);
}
/** קובצי חיתוך: רק מאישור לייצור */
export function assertProduction(r: Release, ...items: object[]): void {
  assertRelease(r, ...items);
  if (r.kind !== 'production') throw new ReleaseError([{ code: 'NOT_APPROVED', message: 'קובצי חיתוך נכתבים רק אחרי אישור הנדסי למהדורה' }]);
}

/** Validate the concrete output again before delivery, including asynchronous exports. */
export function verifyOutput(r: Release):void{
 if(r.kind!=='production')return;
 const problems=auditParts(r.fab,r.m);
 if(problems.length)throw new ReleaseError([{code:'RELEASE_BLOCKED',message:problems.slice(0,6).join(' • ')}]);
 const approval=approvalOf(r.p);
 if(!approval||approval.fabricationKey!==fabricationKey(r.m,r.fab))
  throw new ReleaseError([{code:'NOT_APPROVED',message:'תוצרי הייצור שונים מהמהדורה שאושרה. יש לבדוק את השינויים ולאשר מחדש.'}]);
}
