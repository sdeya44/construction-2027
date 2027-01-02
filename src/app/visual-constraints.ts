/** Visual relationship authoring. A trial never mutates the active project or
 * its draft. The normal Architect build gate is used before accepting a rule. */
import type {ConnChoice,GeometryConstraint,Project} from '../model/types';
import type {Model,JointState} from '../connect/engine';
import {derive} from '../connect/engine';
import {compatibleRelation,validGeometryRelation,relationResult,type Datum} from '../connect/geometry-relations';
import {surfaces} from '../connect/comps';
import {sub,dot,norm,len} from '../core/vec';
import type {SurfaceHit} from './architect-placement';
import {runArchitect} from './architect';
export type RelationTrial={ok:boolean;reason:string[];model?:Model;j?:JointState;measurement?:string};
export function upsertRelation(c:ConnChoice,q:GeometryConstraint):ConnChoice{
 if(!q.relation||!validGeometryRelation(q.relation))throw Error('הקשר אינו תקין');
 const exists=c.constraints?.find(r=>r.id===q.id);
 if(exists&&!exists.relation)throw Error('שם קשר כבר בשימוש');
 const other=c.constraints?.filter(r=>r.id!==q.id)??[];
 if(other.some(r=>r.relation&&JSON.stringify(r.relation)===JSON.stringify(q.relation)))throw Error('קשר זהה כבר קיים');
 const constraints=exists?c.constraints!.map(r=>r.id===q.id?q:r):[...other,q];
 return {...structuredClone(c),constraints};
}
/** A hit can only resolve to an actual supported plane (not a guessed datum
 * from the nearest bounding box). Coplanar ambiguity requires explicit pick. */
export function surfaceDatumAt(ds:Datum[],hit:SurfaceHit):Datum|undefined{
 if(len(hit.normal)<.9)return;
 const normal=norm(hit.normal);
 const found=ds.filter(d=>d.part===hit.part&&d.kind==='plane'&&['surface','plateEdge','cutPlane'].includes(d.ref.kind)&&Math.abs(dot(d.dir,normal))>.9999&&Math.abs(dot(sub(hit.point,d.o),d.dir))<.2);
 return found.length===1?found[0]:undefined;
}
export async function testRelation(p:Project,m:Model,id:string,c:ConnChoice,q:GeometryConstraint,signal?:AbortSignal):Promise<RelationTrial>{
 try{
  const next=upsertRelation(c,q),r=await runArchitect(p,m,{id,targets:[id],goals:[],scenarios:[]},[{id:'relation_trial',label:q.label,source:'draft',choice:next}],undefined,signal);
  if(signal?.aborted)return {ok:false,reason:['בדיקה בוטלה']};
  const row=r.rows[0];
  if(!row?.ok||!row.plan){const reason=[...new Set([row?.reason,...row?.trials.flatMap(t=>t.problems)??[],r.reason].filter((x):x is string=>!!x))];return {ok:false,reason:reason.length?reason:['הטיוטה המוצעת לא עברה שער בנייה']};}
  const model=derive(row.plan.next),j=model.joints.get(id);
  if(!j?.b||j.tuned)return {ok:false,reason:['הגאומטריה לא נבנתה בדיוק לפי ההגדרה']};
  const measured=relationResult(j.b,surfaces(j.b),q);
  if(!measured.ok)return {ok:false,reason:[measured.detail]};
  return {ok:true,reason:[],model,j,measurement:measured.detail};
 }catch(e){return {ok:false,reason:[(e as Error).message]}}
}
export function relationChoices(a?:Datum,b?:Datum){
 const all=['offset','coincident','parallel','perpendicular','angle'] as const;
 return a&&b?all.filter(t=>compatibleRelation(t,a,b)):all;
}
