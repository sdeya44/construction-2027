import type { DimensionDrive, ConnParams, ConnChoice, StudioIntent } from '../model/types';
import type { Vars } from '../core/expr';
import { requireGraph } from '../core/equations';
import { sec as section } from '../profiles/sec';
import { faceJoint, type ConnType } from './conntype';
import type { Site } from './site';
import { dot, scale } from '../core/vec';
import { view } from './site';

/** Stable, unambiguous references irrespective of names in template recipes. mm/degrees. */
export function profileScope(s:Site):Vars{
 const v:Vars={};
 for(const [k,m]of [['sec',s.sec],['main',s.main]] as const)if(m){const q=section(m.profile);for(const dim of ['h','b','tw','tf','r'] as const)v[k+'.'+dim]=q[dim];}
 // Pair directions are measured away from the working point. Otherwise slope to host face.
 let angle=0;
 if(s.main){
  if(s.family==='splice'||s.family==='apex'){const other=scale(view(s.main).f.ex,s.mainEnd==='b'?-1:1);angle=Math.acos(Math.max(-1,Math.min(1,dot(s.dir,other))))*180/Math.PI;}
  else if(s.family!=='cross'&&s.family!=='seat')angle=faceJoint(s).slope;
 }
 v['joint.angle']=angle;return v;
}
export function parameterScope(s:Site,p:ConnParams):Vars{
 const v=profileScope(s);
 for(const[k,x]of Object.entries(p))if(typeof x==='number'&&Number.isFinite(x)){v['p.'+k]=x;v['base.'+k]=x;}
 return v;
}
export const driveNodes=(d?:Record<string,DimensionDrive>)=>Object.fromEntries(Object.entries(d??{}).map(([k,v])=>['p.'+k,v]));
export function solveDimensions(s:Site,params:ConnParams,drives:Record<string,DimensionDrive>):ConnParams{
 const v=requireGraph(parameterScope(s,params),driveNodes(drives)), result={...params};
 for(const k of Object.keys(drives))result[k]=v['p.'+k]!;
 return result;
}
const LEGACY_SCOPE:Record<string,string>={'$h':'sec.h','$b':'sec.b','$tw':'sec.tw','$tf':'sec.tf','$mh':'main.h','$mb':'main.b','$mtw':'main.tw','$mtf':'main.tf','$d0':'(p.d+if(p.d<=14,1,if(p.d<=24,2,3)))'};
export function combinedDrives(t:ConnType,c?:ConnChoice):Record<string,DimensionDrive>{
 const out:Record<string,DimensionDrive>={};
 for(const[k,l]of Object.entries(c?.links??{})){const d=t.params.find(q=>q.key===k&&q.kind==='mm');if(!d)continue;
  const ref=LEGACY_SCOPE[l.s]??'p.'+l.s,raw='('+l.f+'*'+ref+'+('+l.c+'))';out[k]={expr:l.r5?'r5('+raw+')':d.step!==undefined&&d.step<1?'round('+raw+'/'+d.step+')*'+d.step:'round('+raw+')'};
 }
 for(const k of c?.locked??[])if(typeof c?.params?.[k]==='number')out[k]={expr:c.params[k] as number,locked:true};
 return {...out,...c?.drives};
}
export function nativeDimensions(t:ConnType,s:Site,p:ConnParams,c?:ConnChoice):ConnParams{
 if(!c?.drives||!Object.keys(c.drives).length)return p;
 for(const k of Object.keys(c.drives)){
  if(!t.params.some(d=>d.key===k&&['mm','int','bolt'].includes(d.kind)))throw new Error('מידה לא קיימת או לא מספרית: '+k);
  if(c.links?.[k]||c.locked?.includes(k))throw new Error('קיימת הגדרת קשר או נעילה נוספת: '+k);
 }
 return solveDimensions(s,p,combinedDrives(t,c));
}
/** CAD default parameters are NOT captured from another node. Only explicitly assigned numeric inputs
 * are available as p.key, in addition to the actual member section references. */
export function resolveIntent(s:Site,i:StudioIntent): {intent:StudioIntent; driven?:string[]}{
 if(!i.drives||!Object.keys(i.drives).length)return {intent:i};
 const {drives,...rest}=i;
 const explicit={...i.params};
 // For personal editable models, numeric literal parameters are explicitly authored.
 const model=i.model as {params?:Record<string,{v?:unknown}>}|undefined;
 if(model?.params)for(const[k,q]of Object.entries(model.params))if(typeof q.v==='number')explicit[k]=q.v;
 // An unresolved CAD default is deliberately not guessed.
 const solved=solveDimensions(s,explicit,drives), driven=Object.keys(drives);
 return {intent:{...rest,params:{...i.params,...Object.fromEntries(driven.map(k=>[k,solved[k]]))}},driven};
}
