import { assertRelease, openRelease, type Release } from '../release';
import { download } from './files';
import { fabrication, get } from './store';

/** אישור הפקה למצב הנוכחי של התוכנה. נזרקת שגיאה כשאי אפשר להפיק. */
export function currentRelease(): Release {
  const s = get();
  return openRelease({ p: s.p, m: s.m, env: s.env, failed: s.failed, current: () => get().p, ...(s.failed ? {} : { fab: fabrication() }) });
}
/** מסלול ההורדה היחיד של קובצי ייצור: אישור, כתיבה, בדיקה חוזרת ומסירה */
export async function deliver(name: (r: Release) => string, type: string, write: (r: Release) => Uint8Array | string | Promise<Uint8Array | string>): Promise<void> {
  const r = currentRelease(), data = await write(r);
  assertRelease(r); download(name(r), data, type);
}
