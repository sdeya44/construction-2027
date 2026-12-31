import type {DerivedModel} from '../model/types';
import type {Fabrication, MarkedPart} from './marks';
import {getProfile} from '../profiles/library';
import {getMaterial} from '../profiles/materials';

export function traceAssembly(m:DerivedModel,f:Fabrication,id:string){
 const assembly=f.assemblies.find(a=>a.id===id);
 if(!assembly)throw Error('מכלול חסר במהדורה זו');
 const parts=assembly.parts.map(k=>f.byPart.get(k)!);
 const members=new Set(parts.map(x=>x.memberId));
 const touches=(xs:string[])=>xs.some(x=>members.has(x));
 const joints=m.connections.filter(x=>touches(x.members)||touches(x.parts)||x.welds.some(w=>touches(w.between))||x.bolts.some(b=>touches(b.holesIn)));
 const welds=joints.flatMap(c=>c.welds.filter(w=>touches(w.between)));
 const bolts=joints.flatMap(c=>c.bolts.filter(b=>touches(b.holesIn)));
 return {assembly,parts,joints,welds,bolts};
}
export {auditParts} from './coverage';
// Screen only plain rectangular blanks. Group by the entire span, not pairwise chaining.
export function compareBlanks(m:DerivedModel,f:Fabrication,limit:number){
 const buckets=new Map<string,MarkedPart[]>(),groups:{items:MarkedPart[];width:number;thickness:number;extra:number;target:number}[]=[];
 let total=0,eligible=0;
 if(!Number.isFinite(limit)||limit<0||limit>50)throw Error('טווח השוואה לא תקין');
 for(const p of f.parts){
  const pr=getProfile(p.profile);if(pr.family!=='PL')continue;
  total++;
  const b=m.byId.get(p.memberId);
  if(!b||b.contour||b.saddle||b.machining?.length||b.cope||b.snip||b.startCut||b.endCut||p.holes.length||p.slots.length||p.cutStart||p.cutEnd||p.length<=0)continue;
  eligible++;
  const key=JSON.stringify([p.material,pr.name,p.kind]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key)!.push(p);
 }
 for(const list of buckets.values()){
  list.sort((a,b)=>a.length-b.length||a.id.localeCompare(b.id));
  for(let i=0;i<list.length;){
   const start=i;while(i<list.length&&list[i].length-list[start].length<=limit)i++;
   const items=list.slice(start,i),target=items.at(-1)!.length;
   if(target-items[0].length<.1)continue;
   const {b:width,t:thickness}=getProfile(items[0].profile).dims;
   const extra=items.reduce((s,p)=>s+target-p.length,0)*width*thickness*getMaterial(items[0].material).density/1e9;
   groups.push({items,target,width,thickness,extra});
  }
 }
 return {total,eligible,groups};
}
