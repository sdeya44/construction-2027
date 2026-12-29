import type { Project, ConnChoice, ConnParams, FeatureDrive, GeometryConstraint } from '../model/types';
import type { Vars } from '../core/expr';
import { evalExpr } from '../core/expr';
import { requireGraph } from '../core/equations';
import { parameterScope, resolveIntent } from './parametric';
import {relationResult,relationSymbol,eligibleComponent,isAssemblyMotion} from './geometry-relations';
import { allVars, buildComps, surfaces } from './comps';
import { measurePlate } from './plate-metrics';
import {auditTopology} from './topology-audit';
import {auditIntent} from './intent-audit';
import {applyEndFits,fitSymbol} from './end-fits';
import type { Site } from './site';
import type { JointBuilder, PlateSpec, PlateRef } from './builder';

/** One operation layer above both template suppliers. All feature edits go through
 * the same JointBuilder and the same model/production audit. */
export const featureId=(f:Pick<FeatureDrive,'kind'|'key'|'field'>)=>[f.kind,f.key,f.field].join(':');
const symbol=(k:string)=>Array.from(k).map(c=>/[A-Za-z0-9]/.test(c)?c:'_'+c.codePointAt(0)!.toString(16)+'_').join('');
export const featureSymbol=(kind:string,key:string,field:string)=>[kind,'f'+symbol(key),field].join('.');
export function plateSize(p:Pick<PlateRef,'contour'>):{width:number;height:number}{
 const x=p.contour.map(c=>c[0]),y=p.contour.map(c=>c[1]);return {width:Math.max(...x)-Math.min(...x),height:Math.max(...y)-Math.min(...y)};
}
export { localOwner, weldOwner, cutKey } from './feature-keys';

export function recipeScope(site:Site,params:ConnParams,c?:ConnChoice):Vars{
 const cad=c?.studio?resolveIntent(site,c.studio).intent.params:undefined;
 return {...allVars(site,params,c).v,...parameterScope(site,{...params,...cad})};
}
export class RecipeFeatures {
 private rows:FeatureDrive[]; readonly raw:Vars={}; private hits=new Map<string,number>();
 readonly scope:Vars;
 constructor(site:Site,params:ConnParams,c?:ConnChoice){
  this.rows=c?.featureDrives??[];this.scope=recipeScope(site,params,c);
  const ids=this.rows.map(featureId);if(new Set(ids).size!==ids.length)throw Error('פעולת רכיב כפולה');
  if(this.rows.length>200)throw Error('יותר מדי פעולות ברכיבים');
 }
 value(kind:FeatureDrive['kind'],key:string,field:FeatureDrive['field'],raw:number,owner?:string):number|undefined{
  const q=this.rows.find(r=>r.kind===kind&&r.key===key&&r.field===field);if(!q)return undefined;
  const id=featureId(q);this.raw[id]=raw;this.hits.set(id,(this.hits.get(id)??0)+1);
  if(q.owner!==undefined&&q.owner!==owner)throw Error('רכיב שינה בעלות: '+id);
  const x=requireGraph({...this.scope,raw},{result:q.drive}).result!;
  if(Math.abs(x)>10000)throw Error('ערך מחוץ לתחום: '+id);
  return x;
 }
 plate(sp:PlateSpec):{width?:number;height?:number}{
  const m=plateSize(sp),w=this.value('plate',sp.key,'width',m.width),h=this.value('plate',sp.key,'height',m.height);
  if(w!==undefined&&(w<10||w>6000)||h!==undefined&&(h<10||h>6000))throw Error('פלטה: מידה מחוץ לתחום 10–6000 מ״מ');
  return {...(w!==undefined?{width:w-m.width}:{}),...(h!==undefined?{height:h-m.height}:{})};
 }
 finish(b:JointBuilder){Object.assign(b.featureRaw,this.raw);for(const q of this.rows){const id=featureId(q);if(this.hits.get(id)!==1||q.kind==='weld'&&b.welds.find(w=>w.id===b.site.id+'#'+q.key)?.type!=='fillet')b.compErrors[id]='פעולת רכיב לא זוהתה בדיוק פעם אחת: '+id;}}
}
/** Metrics are computed from final builder features, not a thumbnail or template defaults. */
export function featureMetrics(b:JointBuilder,c?:ConnChoice):Vars{
 const v:Vars={'plate.count':b.plates.length,'bolt.count':b.bolts.length,'weld.count':b.welds.length,'cut.count':b.cuts.length};
 for(const p of b.plates){const d=plateSize(p);for(const[k,n]of Object.entries({...d,t:p.t,holes:p.holes.length,...measurePlate(p)}))v[featureSymbol('plate',p.key,k)]=n;}
 v['plate.grossKg']=b.plates.reduce((sum,p)=>sum+measurePlate(p).grossKg,0);
 for(const p of b.bolts){const key=p.id.slice(b.site.id.length+1);for(const[k,n]of Object.entries({d:p.d,grip:p.grip,length:p.length,hole:p.hole}))v[featureSymbol('bolt',key,k)]=n;}
 for(const w of b.welds){const key=w.id.slice(b.site.id.length+1);v[featureSymbol('weld',key,'throat')]=w.a;v[featureSymbol('weld',key,'length')]=w.length;}
 for(const [id,f] of Object.entries(b.fitEvidence))v[fitSymbol(id)]=+f.ok;
 for(const r of c?.constraints??[]){if(!r.relation)continue;const d=relationResult(b,surfaces(b),r),key=relationSymbol(r.id,r.relation.motion);v[key]=+d.ok;if(d.distance!==undefined)v[key.replace(/\.ok$/,'.distance')]=d.distance;if(d.angle!==undefined)v[key.replace(/\.ok$/,'.angle')]=d.angle;}
 return {...v,...b.topologyAudit?.metrics,...(c?.constraints?.some(q=>typeof q.expr==='string'&&q.expr.includes('intent.'))?auditIntent(b).metrics:{})};
}
export function constraintResults(b:JointBuilder,params:ConnParams,c?:ConnChoice):{id:string;label:string;ok:boolean;detail:string}[]{
 if(!c?.constraints?.length)return [];
 const rules:GeometryConstraint[]=c.constraints,scope={...recipeScope(b.site,params,c),...featureMetrics(b,c)};
 const seen=new Set<string>();
 return rules.map(q=>{try{if(seen.has(q.id))throw Error('מזהה אילוץ כפול');seen.add(q.id);if(q.relation){if(q.relation.drive&&!c.comps?.some(p=>p.id===q.relation?.drive&&eligibleComponent(c,p,q.relation.motion)))throw Error('רכיב מניע או מצב תנועה אינם נתמכים');if(q.relation.motion&&q.relation.drive&&!(isAssemblyMotion(q.relation.motion)?b.assemblyEvidence?.status==='solved'&&b.assemblyEvidence.rules.includes(q.id):b.poseEvidence[q.relation.drive]))throw Error('האילוץ המניע לא חושב בפועל');const r=relationResult(b,surfaces(b),q);return {id:q.id,label:q.label,ok:r.ok,detail:r.detail};}const v=evalExpr(q.expr,scope),ok=v===1;return {id:q.id,label:q.label,ok,detail:ok?'מתקיים':'האילוץ לא החזיר 1'};}catch(e){return {id:q.id,label:q.label,ok:false,detail:(e as Error).message};}});
}

import { isStudio, buildStudio } from './studio';
import { P, type ConnType } from './conntype';
export function assembleRecipe(b:JointBuilder,type:ConnType,templateParams:ConnParams,params:ConnParams,choice:ConnChoice|undefined,details:Project['details'],reach:()=>void,features?:RecipeFeatures){
  // Templates generate features; they cannot independently mutate the project, drawings or fabrication.
  if(isStudio(type.key))buildStudio(b,choice,details);else type.build(b,new P(templateParams));
  reach();
  if(choice?.endFits?.length)applyEndFits(b,choice,recipeScope(b.site,params,choice));
  if(choice?.comps?.length||choice?.vars?.length||choice?.coreDimensions!==undefined||choice?.coreCuts!==undefined)buildComps(b,params,choice);
  features?.finish(b);
  if(choice?.constraints?.some(q=>typeof q.expr==='string'&&q.expr.includes('topo.')))b.topologyAudit=auditTopology(b);
  for(const r of constraintResults(b,params,choice))if(!r.ok)b.compErrors['constraint:'+r.id]=r.label+': '+r.detail;
}
