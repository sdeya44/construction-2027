import {derive} from './connect/engine';
import {computeFabrication,type Fabrication} from './fab/marks';
import {auditParts} from './fab/coverage';
import type {DerivedModel} from './model/types';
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
  if (!k) { const { approval: _a, dismissed: _d, checks: _k, forces, external, ...rest } = p, docs = external.map(({ file: { data: _x, ...f }, ...e }) => [e, f]); const { at: _t, ...f } = forces ?? { at: '' }; k = `c2-${hash53(JSON.stringify([rest, f, ...(docs.length ? [docs] : [])]))}`; memo.set(p, k); }
  return k;
}
// A change detector for approved steel output, not proof of identity.
export const FAB_POLICY='one-15.0-d1';
export function fabricationKey(m:DerivedModel,f:Fabrication):string {
 const payload=JSON.stringify([m.members,m.connections.map(c=>[c.id,c.members,c.parts,c.bolts,c.welds,c.slots,c.holes,c.vents]),f.parts,f.assemblies]);
 return FAB_POLICY+'/'+hash53(payload);
}
function expectedKey(p:Project):string {
 const m=derive(p),f=computeFabrication(p,m);
 const errors=auditParts(f,m);
 if(errors.length)throw Error(errors.slice(0,4).join(' • '));
 return fabricationKey(m,f);
}
// Only memoize the immutable project view. Check the actual release separately.
const calculated=new WeakMap<Project,string>();
export function approvalOf(p:Project):Approval|null{
 const a=p.approval;
 if(!a||a.rev!==p.revision.current||a.key!==contentKey(p)||typeof a.fabricationKey!=='string'||!a.fabricationKey.startsWith(FAB_POLICY+'/'))return null;
 let key=calculated.get(p);
 if(!key){try{key=expectedKey(p);calculated.set(p,key)}catch{return null}}
 return key===a.fabricationKey?a:null;
}
export function makeApproval(p: Project, who: { by: string; license: string; ref: string }, checks: CheckItem[]): Approval {
  const by = who.by.trim(), ref = who.ref.trim(); if (!by || !ref) throw new Error('חסר שם המתכנן או אסמכתא');
  return { rev: p.revision.current, key: contentKey(p), fabricationKey: expectedKey(p), by, license: who.license.trim(), ref, at: new Date().toISOString(), open: checks.filter((c) => c.state !== 'pass' && c.state !== 'na').map((c) => ({ id: c.id, name: c.name, state: c.state })) };
}
