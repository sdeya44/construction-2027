import type { CheckItem } from './checks/coverage';
import { hash53 } from './core/hash';
import type { Approval, Project } from './model/types';

/*
 * אישור הנדסי אחד לכל מהדורה. האישור שייך לתוכן מדויק: כל שינוי שנכנס למוצר מבטל אותו.
 * התוכנה רושמת את מה שהוזן, ואינה יכולה לאמת מי המאשר.
 */
const memo = new WeakMap<Project, string>();
export function contentKey(p: Project): string {
  let k = memo.get(p);
  if (!k) { const { approval: _a, dismissed: _d, checks: _k, forces, external, ...rest } = p, docs = external.map(({ file: { data: _x, ...f }, ...e }) => [e, f]); const { at: _t, ...f } = forces ?? { at: '' }; k = `c1-${hash53(JSON.stringify([rest, f, ...(docs.length ? [docs] : [])]))}`; memo.set(p, k); }
  return k;
}
/** האישור, אם הוא תקף לתוכן הנוכחי */
export const approvalOf = (p: Project): Approval | null => (p.approval && p.approval.rev === p.revision.current && p.approval.key === contentKey(p) ? p.approval : null);
export function makeApproval(p: Project, who: { by: string; license: string; ref: string }, checks: CheckItem[]): Approval {
  const by = who.by.trim(), ref = who.ref.trim(); if (!by || !ref) throw new Error('חסר שם המתכנן או אסמכתא');
  return { rev: p.revision.current, key: contentKey(p), by, license: who.license.trim(), ref, at: new Date().toISOString(), open: checks.filter((c) => c.state !== 'pass' && c.state !== 'na').map((c) => ({ id: c.id, name: c.name, state: c.state })) };
}
