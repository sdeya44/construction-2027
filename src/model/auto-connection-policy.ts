import type {Project} from './types';
/** Project-owned selection policy. Existing sites retain their previous candidate set.
 * Persisted in the project so derive is deterministic even on another computer. */
export interface AutoConnectionPolicy { blocked:string[]; existing:Record<string,string[]> }
const list=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'&&x.length<=250))].sort():[];
export function parseAutoPolicy(x:unknown):AutoConnectionPolicy|undefined{
 if(!x||typeof x!=='object'||Array.isArray(x))return undefined;
 const q=x as Partial<AutoConnectionPolicy>,existing=q.existing&&typeof q.existing==='object'&&!Array.isArray(q.existing)?Object.fromEntries(Object.entries(q.existing).filter(([k,v])=>k.length<=250&&Array.isArray(v)).map(([k,v])=>[k,list(v)])):{};
 return {blocked:list(q.blocked),existing};
}
export const excludedAt=(p:Project,id:string):string[]=>p.autoConnectionPolicy&&Object.hasOwn(p.autoConnectionPolicy.existing,id)?p.autoConnectionPolicy.existing[id]!:p.autoConnectionPolicy?.blocked??[];
const equal=(a:string[],b:string[])=>a.length===b.length&&a.every(x=>b.includes(x));
/** Only sites already present in the old model receive an override. No geometry, choices,
 * parameters, forces or marks are changed. A future new site uses the new blocked list. */
export function adoptAutoPolicy(p:Project,siteIds:Iterable<string>,blocked:string[]):Project{
 const b=list(blocked),old=p.autoConnectionPolicy?.blocked??[];
 if(equal(b,old))return p;
 const existing=Object.fromEntries([...siteIds].flatMap(id=>{const prev=excludedAt(p,id);return equal(prev,b)?[]:[[id,[...prev]] as [string,string[]]]}));
 return {...p,autoConnectionPolicy:{blocked:b,existing}};
}
