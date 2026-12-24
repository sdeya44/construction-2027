import { assertRelease, openRelease, type Release, type ReleaseKind } from '../release';
import { download } from './files';
import { fabrication, get, releaseRefusals } from './store';

/** אישור הפקה למצב הנוכחי של התוכנה. נזרקת שגיאה כשאי אפשר להפיק. */
export function currentRelease(kind: ReleaseKind): Release {
  const s = get();
  return openRelease({ kind, p: s.p, m: s.m, env: s.env, failed: s.failed, current: () => get().p, ...(s.failed ? {} : { fab: fabrication() }) });
}
/** מסלול ההורדה היחיד: אישור, כתיבה, בדיקה חוזרת ומסירה. best: לייצור כשיש אישור הנדסי תקף, ואחרת טיוטה ששמה אומר זאת. */
export async function deliver(kind: ReleaseKind | 'best', name: (r: Release) => string, type: string, write: (r: Release) => Uint8Array | string | Promise<Uint8Array | string>): Promise<void> {
  const r = currentRelease(kind === 'best' ? (releaseRefusals(get(), 'production').length ? 'draft' : 'production') : kind), data = await write(r);
  assertRelease(r); download(r.kind === 'draft' ? `טיוטה - ${name(r)}` : name(r), data, type);
}
