import type { JointBuilder } from './builder';
/** Stable owner identifiers relative to a joint, with no dependency on any template generator. */
export const localOwner=(b:JointBuilder,id:string)=>id===b.site.sec.id?'sec':id===b.site.main?.id?'main':id===b.site.sec2?.id?'sec2':id.startsWith(b.site.id+'#')?id.slice(b.site.id.length+1):id;
export const weldOwner=(b:JointBuilder,w:{between:string[]})=>w.between.map(id=>localOwner(b,id)).sort().join('|');
export const cutKey=(b:JointBuilder,c:{memberId:string;end:string})=>localOwner(b,c.memberId)+'.'+c.end;
