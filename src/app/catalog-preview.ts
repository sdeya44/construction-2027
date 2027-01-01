import {RELATIONS,sample,type Relation} from '../connect/arrange';
import {derive} from '../connect/engine';
import type {Site} from '../connect/site';
import type {ConnChoice,Project} from '../model/types';
import type {CatalogEntry} from './connection-catalog';

export interface CatalogContext {local:Project;id:string;site:Site}
export type CatalogPicture={kind:'geometry';context:CatalogContext;choice:ConnChoice;example:boolean}|{kind:'snapshot';url:string}|{kind:'unavailable'};
const examples=new Map<string,CatalogContext|null>();
function example(r:Relation,a:string,b:string):CatalogContext|null{
 const k=[r.key,a,b].join('|');
 if(examples.has(k))return examples.get(k)!;
 let out:CatalogContext|null=null;
 try{const s=sample(r,a,b);if(s.id){const site=derive(s.local,true).sites.get(s.id);if(site)out={local:s.local,id:s.id,site}}}catch{}
 examples.set(k,out);return out;
}
const variants:Record<string,[string,string][]>={base:[['HEB300','']],beamColF:[['IPE300','SHS160x6'],['RHS120x80x5','HEB240'],['IPE300','HEB300']],beamColW:[['IPE300','HEB300']],braceCol:[['SHS80x4','HEB240'],['CHS88.9x4','HEB240']],braceCorner:[['L70x7','HEB240'],['SHS80x4','HEB240']],braceBeam:[['SHS80x4','IPE300']],purlinBeam:[['HEB200','HEB300'],['RHS100x50x4','IPE300'],['SHS80x4','IPE300']],web:[['SHS80x4','UPE160'],['L70x7','SHS120x5']]};
/** Exact current connection where possible. Otherwise an independently generated, labeled sample; never use it to authorize loading. */
export function catalogPicture(entry:CatalogEntry,current?:CatalogContext):CatalogPicture{
 if(entry.image)return {kind:'snapshot',url:entry.image};
 if(entry.provider!=='local')return {kind:'unavailable'};
 const c=current&&entry.choiceAt(current.site);
 if(c&&current)return {kind:'geometry',context:current,choice:c,example:false};
 for(const r of RELATIONS.filter(r=>r.family&&entry.families.includes(r.family))){
  for(const [a,b] of [[r.pa,r.pb],...variants[r.key]??[]]){
   const context=example(r,a!,b!);if(!context)continue;
   const c=entry.choiceAt(context.site);if(c)return {kind:'geometry',context,choice:c,example:true};
  }
 }
 return {kind:'unavailable'};
}
