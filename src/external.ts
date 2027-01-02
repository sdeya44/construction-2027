import { hash53 } from './core/hash';
import type { CheckId, CheckItem } from './checks/coverage';
import type { DerivedModel, ExternalCalc, Project, ValidationIssue } from './model/types';

/*
 * חישוב חיצוני: מסמך של מתכנן שסוגר בדיקה שהתוכנה לא השלימה, או אלמנט ומחבר שהיא פסלה.
 * הרישום מצביע על קובץ מצורף, סעיף, מהדורה וצירוף, וחתום על הקלט שעליו הוא נעשה. כל שינוי רלוונטי מבטל אותו.
 * התוכנה אינה בודקת את תוכן המסמך, ואינה מציגה את הפריט כעומד: הוא מסומן "חישוב חיצוני".
 */
/** בדיקה שנכשלה בכללותה אינה נסגרת במסמך כללי. סוגרים את הפריטים שנכשלו, אחד אחד */
export const CLOSABLE = new Set(['partial', 'not-run', 'unavailable', 'deferred']);
/** כשל של פריט בודד שמסמך יכול לסגור */
const ITEM = new Set(['STRENGTH', 'MEMBER', 'THIN', 'STIFFNESS']);
export const itemOfIssue = (i: ValidationIssue): string | null => (i.severity === 'error' && ITEM.has(i.code) ? i.jointId ?? i.elementId ?? null : null);

const body = new WeakMap<Project, string>();
/** כל תוכן הפרויקט, בלי האישור, הרישומים החיצוניים ומצב התצוגה */
export function projectKey(p: Project): string {
  let k = body.get(p); if (!k) { const { approval: _a, dismissed: _d, checks: _c, external: _e, forces, ...rest } = p, { at: _t, ...f } = forces ?? { at: '' }; k = `p1-${hash53(JSON.stringify([rest, f]))}`; body.set(p, k); } return k;
}
type M = Pick<DerivedModel, 'byId'> & { joints: Map<string, { site: { sec: { id: string }; main?: { id: string }; sec2?: { id: string }; mate?: { id: string } }; type: { key: string; corner?: boolean } | null; params: object; choice: unknown }> };
/** חתימת פריט: הפרט או האלמנט, החתכים והחומר שלו, הכוחות שלו בכל צירוף ובסיס התכן. null: הפריט אינו במודל */
export function itemKey(p: Project, m: M, id: string): string | null {
  const el = (x: string) => { const q = m.byId.get(x); return q ? [x, q.profile, q.material ?? p.settings.steel, q.start, q.end] : x; }, j = m.joints.get(id), base = [p.basis.set, p.settings.steel, p.settings.boltGrade];
  if (j) return `i1-${hash53(JSON.stringify([base, id, j.type?.key, j.params, j.choice, [j.site.sec, j.site.main, j.site.sec2, ...(j.site.mate && j.type?.corner ? [j.site.mate] : [])].map((x) => (x ? el(x.id) : 0)), p.loads[id] ?? 0, p.forces?.joints[id] ?? 0]))}`;
  return m.byId.get(id)?.role ? `i1-${hash53(JSON.stringify([base, el(id), p.overrides[id] ?? 0, p.elements.find((e) => e.id === id) ?? 0, p.forces?.members?.[id] ?? 0]))}` : null;
}
export type ExternalState = 'valid' | 'changed' | 'gone' | 'revision';
export const STATE_TEXT: Record<ExternalState, string> = { valid: 'בתוקף', changed: 'בוטל: הקלט השתנה מאז החישוב', gone: 'בוטל: הפריט אינו במודל', revision: 'בוטל: שייך למהדורה אחרת' };
export function externalState(p: Project, m: M, x: ExternalCalc): ExternalState {
  if (x.rev !== p.revision.current) return 'revision'; if (x.group) return x.key === projectKey(p) ? 'valid' : 'changed';
  const k = x.items.map((i) => itemKey(p, m, i)); return k.includes(null) ? 'gone' : x.key === k.join('|') ? 'valid' : 'changed';
}
export type NewExternal = Omit<ExternalCalc, 'id' | 'key' | 'at' | 'rev'>;
export function makeExternal(p: Project, m: M, x: NewExternal): ExternalCalc {
  const miss: string[] = ([['by', 'שם המתכנן'], ['clause', 'סעיף'], ['edition', 'תקן ומהדורה'], ['combos', 'צירוף'], ['ref', 'אסמכתא']] as const).filter(([k]) => !x[k].trim()).map(([, n]) => n); if (!x.file?.sha256 || !x.file.size) miss.push('קובץ מצורף');
  if (!x.group === !x.items.length) miss.push('מה החישוב סוגר'); if (miss.length) throw new Error(`חסר: ${miss.join(', ')}`);
  const k = x.group ? projectKey(p) : x.items.map((i) => { const q = itemKey(p, m, i); if (!q) throw new Error(`הפריט ${i} אינו במודל`); return q; }).join('|');
  return { ...x, by: x.by.trim(), clause: x.clause.trim(), edition: x.edition.trim(), combos: x.combos.trim(), ref: x.ref.trim(), id: `X${Math.max(0, ...p.external.map((e) => Number(e.id.slice(1)) || 0)) + 1}`, rev: p.revision.current, key: k, at: new Date().toISOString() };
}
/** הפריטים שמסמך בתוקף סוגר */
export const closedItems = (p: Project, m: M): Map<string, ExternalCalc> => new Map(p.external.filter((x) => !x.group && externalState(p, m, x) === 'valid').flatMap((x) => x.items.map((i) => [i, x] as const)));
/** כשל שנסגר בחישוב חיצוני הופך לאזהרה שאומרת זאת. הניצול שהתוכנה חישבה נשאר מוצג */
export function applyExternal(p: Project, m: M, issues: ValidationIssue[]): ValidationIssue[] {
  if (!p.external.length) return issues; const by = closedItems(p, m);
  return issues.map((i) => { const id = itemOfIssue(i), x = id ? by.get(id) : undefined; if (!x) return i; const { fix: _f, ...q } = i; return { ...q, code: 'EXTERNAL', severity: 'warning', message: `${i.message}. נסגר בחישוב חיצוני ${x.id}: ${x.ref}, ${x.by}` }; });
}
/** הבדיקות שעדיין אין מי שסוגר אותן: לא הושלמו בתוכנה, ואין להן מסמך בתוקף */
export function openChecks(p: Project, m: M, items: CheckItem[]): CheckItem[] {
  const ok = new Set(p.external.filter((x) => x.group && externalState(p, m, x) === 'valid').flatMap((x) => x.checks as CheckId[])); return items.filter((c) => c.state !== 'pass' && c.state !== 'na' && !(CLOSABLE.has(c.state) && ok.has(c.id)));
}
export function parseExternal(x: unknown): ExternalCalc[] {
  const s = (v: unknown): v is string => typeof v === 'string' && !!v, l = (v: unknown): string[] => (Array.isArray(v) ? v.filter(s) : []);
  return (Array.isArray(x) ? x : []).flatMap((q: Partial<ExternalCalc> | null) => (q && [q.id, q.key, q.rev, q.by, q.clause, q.edition, q.combos, q.ref, q.file?.name, q.file?.sha256].every(s) && Number(q.file!.size) > 0 && (q.group ? l(q.checks).length : l(q.items).length) ? [{ ...(q as ExternalCalc), group: !!q.group, items: l(q.items), checks: l(q.checks), license: String(q.license ?? ''), at: String(q.at ?? '') }] : []));
}
