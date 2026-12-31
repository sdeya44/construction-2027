import { verifyOutput, assertRelease, openRelease, type Release, type ReleaseKind } from '../release';
import { assertCoreReview, type CoreReview, type PartReview } from '../fab/core-review';
import { coreReviewZip, coreReviewPdf, reviewFlatDxf } from '../fab/core-review-output';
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
  assertRelease(r); verifyOutput(r); download(r.kind === 'draft' ? `טיוטה - ${name(r)}` : name(r), data, type);
}

/** Review-only exports are deliberately separate from production release, but
 * use the same UI delivery boundary and validate identity immediately before download. */
export async function deliverCoreReview(r: CoreReview, q: PartReview, kind: 'zip'|'pdf'|'dxf'): Promise<void> {
  assertCoreReview(r);
  if (!r.parts.includes(q)) throw Error('חלק אינו שייך לתיק המאומת');
  const bytes = kind === 'zip' ? await coreReviewZip(r) : kind === 'pdf' ? await coreReviewPdf(r) : reviewFlatDxf(r,q);
  assertCoreReview(r);
  download('KAYAN-'+(kind==='dxf'?q.id.replace(/[^A-Za-z0-9-_.]/g,'_'):'REV-'+r.revision)+'-REVIEW-ONLY.'+kind,bytes,kind==='zip'?'application/zip':kind==='pdf'?'application/pdf':'application/dxf');
}
