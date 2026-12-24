import type { Model } from './connect/engine';
import { sourceOf } from './core/source';
import type { Envelope } from './envelope';
import { computeFabrication, type Fabrication } from './fab/marks';
import type { Project } from './model/types';

/**
 * שער השחרור. כל קובץ שיוצא מהתוכנה למפעל נכתב מאישור הפקה (Release), ואישור נוצר רק כאן.
 * האישור מבטיח שהמודל, המעטפת והסימון חושבו כולם מאותו קלט, ושאין בעיה חוסמת.
 * הכותבים עצמם בודקים את האישור, ולכן גם קריאה ישירה לפונקציה בלי אישור נדחית.
 */
export type ReleaseCode = 'INVALID_MODEL' | 'STALE_MODEL' | 'RELEASE_BLOCKED';
export interface Refusal { code: ReleaseCode; message: string }
export class ReleaseError extends Error {
  readonly code: ReleaseCode;
  constructor(readonly reasons: Refusal[]) { super(reasons.map((r) => r.message).join('. ')); this.name = 'ReleaseError'; this.code = reasons[0]!.code; }
}

export interface Release { readonly p: Project; readonly m: Model; readonly env: Envelope; readonly fab: Fabrication }
export interface ReleaseInput {
  p: Project; m: Model; env: Envelope;
  /** הקלט הפעיל ברגע הבדיקה. נבדק שוב לפני מסירת הקובץ, כדי לתפוס עריכה בזמן ההפקה. */
  current: () => Project;
  /** הודעת הכשל של החישוב האחרון, אם נכשל */
  failed?: string | null;
  fab?: Fabrication;
}

const issued = new WeakMap<object, () => Project>();

/** למה אי אפשר להפיק עכשיו. רשימה ריקה: אפשר. */
export function refusals({ p, m, env, current, failed, fab }: ReleaseInput): Refusal[] {
  if (failed) return [{ code: 'INVALID_MODEL', message: `החישוב לא הושלם: ${failed}` }];
  if (current() !== p || sourceOf(m) !== p || sourceOf(env) !== p || (fab && sourceOf(fab) !== p)) return [{ code: 'STALE_MODEL', message: 'המודל המחושב אינו תואם לקלט הנוכחי' }];
  const n = [...m.issues, ...env.issues].filter((i) => i.severity === 'error').length;
  return n ? [{ code: 'RELEASE_BLOCKED', message: n === 1 ? 'בעיה אחת חוסמת הוצאה לייצור' : `${n} בעיות חוסמות הוצאה לייצור` }] : [];
}

/** הדרך היחידה ליצור אישור הפקה */
export function openRelease(s: ReleaseInput): Release {
  const why = refusals(s); if (why.length) throw new ReleaseError(why);
  const r: Release = Object.freeze({ p: s.p, m: s.m, env: s.env, fab: s.fab ?? computeFabrication(s.p, s.m) });
  issued.set(r, s.current); return r;
}

/** נקרא בכל כותב קבצים, ושוב לפני המסירה למשתמש. items: מה שנכתב לקובץ, וחייב להגיע מאותו קלט. */
export function assertRelease(r: Release, ...items: object[]): void {
  const current = r && typeof r === 'object' ? issued.get(r) : undefined;
  if (!current) throw new ReleaseError([{ code: 'RELEASE_BLOCKED', message: 'אין אישור הפקה לקובץ הזה' }]);
  if (current() !== r.p) throw new ReleaseError([{ code: 'STALE_MODEL', message: 'המודל השתנה בזמן ההפקה. הקובץ לא נמסר' }]);
  if (items.some((x) => sourceOf(x) !== r.p)) throw new ReleaseError([{ code: 'STALE_MODEL', message: 'התוכן לקובץ חושב מקלט אחר' }]);
}
