/** One common pose-vector across independently referenced plates. Unlike the
 * legacy directed solver, a datum can be on a plate on either side of a cycle.
 * The original declared plate contours, dimensions, host faces and variables
 * stay immutable. All result relations are measured again on built geometry. */
import type {ConnChoice,GeometryRef,GeometryConstraint} from '../model/types';
import type {JointBuilder,PlateSpec} from './builder';
import type {Surf} from './comps';
import {datumCatalog,eligibleComponent,geometricResidual,isAssemblyMotion,measureRelation,plateDatum,refKey,refOwner,relationSymbol,validGeometryRelation,type Datum} from './geometry-relations';
import {frame,moved,solveSystem,type RigidFrame,type PoseFreedom,type SystemEvidence} from './pose-solver';
import {evalExpr,type Vars} from '../core/expr';
import {len,sub,v3} from '../core/vec';

export type AssemblySeed={spec:PlateSpec;host:Surf};
export type AssemblyEvidence={
 status:'solved'|'blocked';rules:string[];message:string;solve?:SystemEvidence;
 bodies:{id:string;mode:string;dof:number;shift:number;angle:number}[];
};
const coords=[v3(1,0,0),v3(0,1,0),v3(0,0,1)];
export function assemblyRules(c:ConnChoice){return (c.constraints??[]).filter(r=>isAssemblyMotion(r.relation?.motion))}
export function closeAssembly(b:JointBuilder,c:ConnChoice,ss:Surf[],seeds:Map<string,AssemblySeed>,scope:Vars):Map<string,PlateSpec>{
 const rules=assemblyRules(c),out=new Map<string,PlateSpec>();
 if(!rules.length)return out;
 b.assemblyEvidence={status:'blocked',rules:rules.map(r=>r.id),bodies:[],message:'טרם חושב'};
 try{
  if(rules.length>60||new Set(rules.map(r=>r.id)).size!==rules.length)throw Error('עד 60 אילוצים ייחודיים בפתרון משותף');
  const ids=[...new Set(rules.map(r=>r.relation!.drive!))].sort(),vars:{id:string;base:RigidFrame;freedom:PoseFreedom;from:number;n:number;mode:string}[]=[];
  let n=0;
  for(const id of ids){
   const q=c.comps?.find(q=>q.id===id),seed=seeds.get(id),own=(c.constraints??[]).filter(r=>r.relation?.drive===id),mode=own[0]?.relation?.motion;
   if(!q||!seed||!isAssemblyMotion(mode)||!eligibleComponent(c,q,mode)||own.some(r=>r.relation?.motion!==mode))throw Error('רכיב אינו מתאים לפתרון משותף או מצבי תנועה מעורבים: '+id);
   const freedom:PoseFreedom=mode==='assemblyFree'?{translate:coords,rotate:coords}:{translate:[seed.host.x,seed.host.y],rotate:[seed.host.n]},dof=freedom.translate.length+freedom.rotate.length;
   vars.push({id,mode:mode!,base:frame(seed.spec.o,seed.spec.x,seed.spec.y),freedom,from:n,n:dof});n+=dof;
  }
  if(n>24||n===0)throw Error('עד 24 דרגות חופש בהרכבה אחת (למשל 8 פלטות צמודות או 4 חופשיות)');
  const staticDs=datumCatalog(b,ss);
  for(const rule of rules){const r=rule.relation!;
   if(r.offsetExpr!==undefined){const value=evalExpr(r.offsetExpr,scope);if(!Number.isFinite(value)||Math.abs(value)>6000)throw Error('היסט מחושב מחוץ לתחום: '+rule.label);b.assemblyOffsets[rule.id]=value;}
   if(r.angleExpr!==undefined){const value=evalExpr(r.angleExpr,scope);if(!Number.isFinite(value)||value<0||value>90)throw Error('זווית מחושבת מחוץ לתחום 0–90: '+rule.label);b.assemblyAngles[rule.id]=value;}
  }
  function lookup(r:GeometryRef,fs:Map<string,RigidFrame>):Datum{
   const key=refOwner(r),seed=seeds.get(key);
   if(seed){
    const s=seed.spec,f=fs.get(key)??frame(s.o,s.x,s.y);
    const d=plateDatum({...s,...f,id:b.site.id+'#'+s.key},r);
    // Another solver/feature must never secretly move a nominally fixed seed.
    if(!fs.has(key)&&(c.constraints??[]).some(q=>q.relation?.drive===key))throw Error('ייחוס B נשלט על ידי פותר אחר: '+key);
    if(!d)throw Error('ייחוס פלטה אינו תואם למתאר: '+refKey(r));
    return d;
   }
   const d=staticDs.filter(q=>refKey(q.ref)===refKey(r));
   if(d.length!==1)throw Error('ייחוס לא קיים / משפחת חתך השתנתה / אינו חלק עצמאי: '+r.key);
   return d[0]!;
  }
  const frames=(q:number[])=>new Map(vars.map(v=>[v.id,moved(v.base,v.freedom,q.slice(v.from,v.from+v.n))]));
  function datums(rule:GeometryConstraint,fs:Map<string,RigidFrame>){
   const raw=rule.relation!,r={...raw,...raw.offsetExpr===undefined?{}:{offset:b.assemblyOffsets[rule.id]!},...raw.angleExpr===undefined?{}:{angleTarget:b.assemblyAngles[rule.id]!}};
   const a=lookup(r.a,fs),z=lookup(r.b,fs);return {r,a,z};
  }
  for(const rule of rules){
   const r=rule.relation!;
   if(!validGeometryRelation(r)||rule.expr!==relationSymbol(rule.id,r.motion)||refOwner(r.a)!==r.drive||refOwner(r.b)===r.drive)throw Error('בעלות/הגדרת אילוץ לא תקינה: '+rule.label);
   const t=datums(rule,frames(Array(n).fill(0)));if(t.a.part===t.z.part)throw Error('שני ייחוסים מאותו חלק: '+rule.label);
   // Residual support check, before numerical iteration.
   geometricResidual(t.r,t.a,t.z);
  }
  const fn=(q:number[])=>{const fs=frames(q);return rules.flatMap(rule=>{const {r,a,z}=datums(rule,fs);return geometricResidual(r,a,z)})};
  const valid=(q:number[])=>{const fs=frames(q);return rules.flatMap(rule=>{const {r,a,z}=datums(rule,fs),m=measureRelation(r,a,z);return m.ok?[]:[rule.label+' ('+m.detail+')']})};
  const bounded=(q:number[])=>q.every(Number.isFinite)&&vars.every(v=>Math.hypot(...q.slice(v.from,v.from+v.freedom.translate.length))<=60&&Math.hypot(...q.slice(v.from+v.freedom.translate.length,v.from+v.n))<=Math.PI*1.01);
  const extra:number[][]=[];
  // Local alternate orientation seed (deterministic, sign-specific).
  for(const s of [.65,-.65]){const a=Array(n).fill(0) as number[];for(const v of vars)for(let i=v.from+v.freedom.translate.length;i<v.from+v.n;i++)a[i]=s;extra.push(a)}
  const result=solveSystem(n,fn,valid,bounded,extra),fs=frames(result.q);
  for(const v of vars){const s=seeds.get(v.id)!.spec,f=fs.get(v.id)!;out.set(v.id,{...s,o:f.o,x:f.x,y:f.y})}
  b.assemblyEvidence={status:'solved',rules:rules.map(q=>q.id),solve:result.evidence,message:result.evidence.free?'פתרון מקומי; דרגות חופש נותרו. נקודת הבסיס נשמרת ככל האפשר.':'כל הקשרים נפתרו; דרגה מקומית מלאה.',bodies:vars.map(v=>({id:v.id,mode:v.mode,dof:v.n,shift:len(sub(fs.get(v.id)!.o,v.base.o)),angle:Math.hypot(...result.q.slice(v.from+v.freedom.translate.length,v.from+v.n))*180/Math.PI}))};
  return out;
 }catch(e){b.assemblyEvidence.message=(e as Error).message;throw e}
}
