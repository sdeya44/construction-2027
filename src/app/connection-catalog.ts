/** One searchable index, preserving provider definitions instead of silently translating geometry. */
import { CONN_TYPES, FAMILY_NAME } from '../connect/registry';
import { TEMPLATES } from '../connect/templates';
import { isStudio, newIntent } from '../connect/studio';
import type { Site } from '../connect/site';
import type { ConnChoice, Family, LibraryItem } from '../model/types';
import { catalog } from './catalogSnapshot';

export type CatalogSource='builtin'|'recipe'|'company'|'cad';
export type CatalogEntry={
 key:string;name:string;description:string;source:CatalogSource;families:Family[];
 provider:'local'|'cad';cadId?:string;image?:string;imageReference?:boolean;search:string;
 /** A reference without a registered provider stays browsable but cannot be applied. */
 choiceAt:(site:Site)=>ConnChoice|null; reasonAt:(site:Site)=>string|null;
};
export const sourceLabel:Record<CatalogSource,string>={builtin:'מובנים',recipe:'תבניות מורכבות',company:'פרטי חברה',cad:'קטלוג CAD'};
export function mergeCompany(project:LibraryItem[],shared:LibraryItem[]):LibraryItem[]{
 return [...project,...shared.filter(x=>!project.some(y=>y.id===x.id))];
}
/** The general CAD families have source-library default examples, but remain distinct
 * definitions; attach the existing source images without changing identity or apply routes. */
const sourceThumb:Record<string,string>={'s.knee':'k-knee','s.fin':'k-fincol','s.beam':'k-beam','s.ridge':'k-ridge','s.splice':'k-splice','s.base':'k-base','s.diagonal':'k-diagonal','s.bframe':'k-bframe','s.purlin':'k-purlin','s.purlinrhs':'k-purlinrhs'};
export function connectionCatalog(company:LibraryItem[]):CatalogEntry[]{
 const snapshot=new Map(catalog.items.map(x=>['s.lib.'+x.id,x] as const));
 const seen=new Set<string>();
 const byId=new Map(catalog.items.map(x=>[x.id,x] as const)),reference=(type:string)=>byId.get(sourceThumb[type]??'')?.image;
 const out:CatalogEntry[]=CONN_TYPES.filter(t=>t.key!=='custom').map(t=>{
  const q=snapshot.get(t.key),cad=isStudio(t.key);if(q)seen.add(q.id);
  const reasonAt=(s:Site)=>t.families.includes(s.family)?t.fits(s):'סוג המפגש שונה';
  return {key:'type:'+t.key,name:q?.name.he??t.name,description:q?.description??t.desc,source:cad?'cad':'builtin',provider:cad?'cad':'local',families:t.families,cadId:q?.id,image:q?.image??reference(t.key),imageReference:!q&&!!reference(t.key),search:[q?.name.en,t.key,q?.profiles.join(' '),q?.tags.join(' '),...t.families.map(f=>FAMILY_NAME[f])].join(' '),reasonAt,choiceAt:s=>reasonAt(s)?null:cad?{type:t.key,studio:newIntent(t.key)}:{type:t.key}};
 });
 for(const t of TEMPLATES){const reasonAt=(s:Site)=>t.families.includes(s.family)?t.fits(s):'סוג המפגש שונה';out.push({key:'tpl:'+t.key,name:t.name,description:t.desc,source:'recipe',provider:'local',families:t.families,search:t.key+' '+t.families.map(f=>FAMILY_NAME[f]).join(' '),reasonAt,choiceAt:s=>reasonAt(s)?null:t.make(s)});}
 for(const x of company){const {id,name,family,...c}=x,t=CONN_TYPES.find(q=>q.key===c.type),reasonAt=(s:Site)=>s.family!==family?'סוג המפגש שונה':t?t.fits(s):'סוג המחבר אינו קיים';out.push({key:'lib:'+id,name,description:'פרט של החברה',source:'company',provider:isStudio(c.type)?'cad':'local',families:[family],image:isStudio(c.type)?snapshot.get(c.type)?.image??reference(c.type):undefined,imageReference:isStudio(c.type),search:c.type+' '+FAMILY_NAME[family],reasonAt,choiceAt:s=>reasonAt(s)?null:{...structuredClone(c),label:name}})}
 for(const x of catalog.items.filter(q=>!seen.has(q.id))){out.push({key:'cad:'+x.id,name:x.name.he,description:x.description,source:'cad',provider:'cad',families:[],cadId:x.id,image:x.image,search:[x.name.en,x.id,...x.profiles,...x.tags].join(' '),choiceAt:()=>null,reasonAt:()=> 'תבנית עצמאית; אין מסלול שילוב במודל'});}
 return out;
}
export function matchesCatalog(e:CatalogEntry,query:string,source:'all'|CatalogSource):boolean{
 return (source==='all'||e.source===source)&&query.toLowerCase().trim().split(/\s+/).every(q=>(e.name+' '+e.description+' '+e.search).toLowerCase().includes(q));
}
