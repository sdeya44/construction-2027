/**
 * Inverse, bounded parametric search on the real connection assembly.
 * No implicit changes to the active project. Each discrete candidate preserves
 * the same definition across all selected scenarios. Not a structural design solver.
 */
import type { ConnChoice, GeometryConstraint, Project, FeatureDrive, Val } from '../model/types';
import type { JointState, Model } from '../connect/engine';
import { derive } from '../connect/engine';
import { aroundJoint, PLACE } from '../connect/design';
import { isStudio } from '../connect/studio';
import { featureId, featureMetrics, recipeScope, plateSize } from '../connect/recipe';
import { measurePlate } from '../connect/plate-metrics';
import { evalExpr, lex, type Vars } from '../core/expr';
import { tryProfile } from '../profiles/library';
import { sourceOf } from '../core/source';
import { planUnifiedBatch, type StudioResolver, type BatchPlan } from './batch';

export type Target = {kind:'parameter'|'cad'|'var';key:string} | {kind:'feature';key:string;field:'width'|'height'};
export interface Adjustment {target:Target; pattern:string; min:number;max:number;step:number}
export interface Goal {id:string;label:string;left:string;relation:'>='|'<='|'=';right:string;tolerance:number}
export interface Scenario {sec:string;main:string}
export interface SearchSpec {adjustments:Adjustment[];goals:Goal[];scenarios:Scenario[];objective:'sum'|'max'}
export interface Measure {id:string;label:string;ok:boolean;actual?:number;required?:number;relation?:Goal['relation'];margin?:number;detail?:string}
export interface PlateView {key:string;desc:string;t:number;contour:[number,number][];holes:{x:number;y:number;d:number}[];width:number;height:number;grossKg:number;edgeMin?:number;pitchMin?:number}
export interface Trial {scenario:Scenario;ok:boolean;problems:string[];checks:Measure[];grossKg?:number;plates:PlateView[];params:Record<string,number>;scope?:Vars}
export interface Candidate {id:number;values:number[];choice:ConnChoice;trials:Trial[];ok:boolean;score?:number;failures:number}
export interface SearchResult {base:Project;choice:ConnChoice;spec:SearchSpec;id:string;rows:Candidate[];tested:number;total:number;complete:boolean;winner?:number}
export interface Progress {done:number;total:number;candidate:number;feasible:number}
export const targetId=(t:Target)=>t.kind+':'+t.key+(t.kind==='feature'?':'+t.field:'');
const fail=(s:string):never=>{throw Error(s)};
const finite=(x:number)=>typeof x==='number'&&Number.isFinite(x);
const bounded=(x:number)=>finite(x)&&Math.abs(x)<=10000;
const scalar=(x:string)=>{if(!x.trim()||x.length>512)fail('נדרשת משוואה תקינה (עד 512 תווים)');if(lex(x).some(t=>t.k==='op'&&['<','>','<=','>=','==','!='].includes(t.v)))fail('בכל צד של דרישה נדרש ביטוי מספרי, ללא השוואה');};
export function grid(a:Adjustment):number[]{
 if(![a.min,a.max,a.step].every(bounded)||a.step<0.000001||a.max<a.min)fail('טווח חיפוש או צעד לא תקינים');
 const count=Math.floor((a.max-a.min)/a.step+1e-8)+1;
 if(count<1||count>144)fail('יותר מדי ערכים למידה; הקטן את הטווח או הגדל את הצעד');
 return Array.from({length:count},(_,i)=>Number((a.min+i*a.step).toFixed(8)));
}
export function goalRule(g:Goal):GeometryConstraint{
 if(!g.id||!g.label.trim()||!['>=','<=','='].includes(g.relation)||!finite(g.tolerance)||g.tolerance<0||g.tolerance>10000)fail('דרישה לא תקינה');
 scalar(g.left);scalar(g.right);
 const expr=g.relation==='='?`abs((${g.left})-(${g.right}))<=${g.tolerance}`:`(${g.left})${g.relation}(${g.right})`;
 return {id:g.id,label:g.label.trim(),expr};
}
function setTarget(q:ConnChoice,t:Target,expr:Val){
 if(typeof expr==='string')scalar(expr);
  if(t.kind==='parameter'){
   if(isStudio(q.type)||PLACE.includes(t.key)||q.links?.[t.key]||q.locked?.includes(t.key)||q.drives?.[t.key]?.locked)fail('מידה נעולה / קשורה או נתון מקום: '+t.key);
   q.drives={...q.drives,[t.key]:{...q.drives?.[t.key],expr}};
  }else if(t.kind==='cad'){
   if(!q.studio||!isStudio(q.type)||q.studio.drives?.[t.key]?.locked)fail('מידת CAD אינה פנויה: '+t.key);
   const studio=q.studio!;q.studio={...studio,drives:{...studio.drives,[t.key]:{...studio.drives?.[t.key],expr}}};
  }else if(t.kind==='var'){
   if(!q.vars?.some(x=>x.name===t.key))fail('משתנה לא נמצא: '+t.key);
   q.vars=q.vars!.map(x=>x.name===t.key?{...x,expr}:x);
  }else if(t.kind==='feature'){
   const f:FeatureDrive={kind:'plate',key:t.key,field:t.field,drive:{expr}},old=q.featureDrives?.find(x=>featureId(x)===featureId(f)),legacy=q.edits?.[t.key];
   if(old?.drive.locked||legacy&&(legacy.corners||legacy.chamfer||t.field==='width'&&legacy.addW||t.field==='height'&&legacy.addH))fail('הפלטה נעולה או בעלת עריכה סותרת: '+t.key);
   q.featureDrives=[...(q.featureDrives??[]).filter(x=>featureId(x)!==featureId(f)),{...f,drive:{...old?.drive,expr}}];
  }
}
export function withTargetExpression(c:ConnChoice,t:Target,expr:Val):ConnChoice{
 const q=structuredClone(c);setTarget(q,t,expr);return q;
}
export function defineCandidate(c:ConnChoice,adjustments:Adjustment[],values:number[]):ConnChoice{
 const q=structuredClone(c);
 for(let i=0;i<adjustments.length;i++){
  const a=adjustments[i]!,t=a.target,v=values[i]!;
  if(!bounded(v)||!a.pattern.includes('?'))fail('משוואת חיפוש חייבת לכלול ?');
  const expr:Val=a.pattern.trim()==='?'?v:a.pattern.replaceAll('?',`(${v})`);
  setTarget(q,t,expr);
 }
 return q;
}
export function searchCount(c:ConnChoice,s:SearchSpec):{candidates:number;total:number}{
 if(!s.adjustments.length||s.adjustments.length>3||new Set(s.adjustments.map(a=>targetId(a.target))).size!==s.adjustments.length)fail('בחר 1–3 מידות שונות לחיפוש');
 if(!s.goals.length||s.goals.length>8||(c.constraints?.length??0)+s.goals.length>100||new Set(s.goals.map(g=>g.id)).size!==s.goals.length||s.goals.some(g=>c.constraints?.some(r=>r.id===g.id)))fail('יש להגדיר 1–8 דרישות עם מזהים ייחודיים');
 if(!['sum','max'].includes(s.objective)||!s.scenarios.length||s.scenarios.length>5||new Set(s.scenarios.map(x=>JSON.stringify(x))).size!==s.scenarios.length)fail('בחר 1–5 תרחישים שונים');
 s.goals.forEach(goalRule);
 const n=s.adjustments.reduce((x,a)=>x*grid(a).length,1),total=n*s.scenarios.length,limit=isStudio(c.type)?36:144;
 if(total>limit)fail(`נדרשות ${total} בניות; מגבלת החיפוש היא ${limit}. הגדל צעד או צמצם משתנים/תרחישים.`);
 defineCandidate(c,s.adjustments,s.adjustments.map(a=>a.min));
 return {candidates:n,total};
}
function rows(grids:number[][]):number[][]{return grids.reduce<number[][]>((r,g)=>r.flatMap(row=>g.map(x=>[...row,x])),[[]]);}
export function evaluateGoal(g:Goal,scope:Vars):Measure{
 try{const actual=evalExpr(g.left,scope),required=evalExpr(g.right,scope),margin=g.relation==='>='?actual-required:g.relation==='<='?required-actual:g.tolerance-Math.abs(actual-required);
  if(!finite(margin))fail('הפרש לא מספרי');
  // Same predicate as the one saved in the connection, no separate tolerance.
  const ok=evalExpr(goalRule(g).expr,scope)===1;
  return {id:g.id,label:g.label,ok,actual,required,relation:g.relation,margin};
 }catch(e){return {id:g.id,label:g.label,ok:false,detail:(e as Error).message};}
}
function oldRule(q:GeometryConstraint,scope:Vars):Measure{
 try{return {id:q.id,label:q.label,ok:evalExpr(q.expr,scope)===1,detail:String(q.expr)};}
 catch(e){return {id:q.id,label:q.label,ok:false,detail:(e as Error).message};}
}
export function measuredScope(j:JointState,c?:ConnChoice):Vars{
 if(!j.b)fail('אין גאומטריה למדידה');
 return {...recipeScope(j.site,j.params,c),...featureMetrics(j.b!,c)};
}
export function snapshotPlates(j:JointState):PlateView[]{
 return j.plates.map(p=>{const {grossKg,edgeMin,pitchMin}=measurePlate(p);return{key:p.key,desc:p.desc,t:p.t,contour:p.contour.map(a=>[...a]),holes:p.holes.map(h=>({x:h.x,y:h.y,d:h.d})),...plateSize(p),grossKg,edgeMin,pitchMin};});
}
export function localScenario(p:Project,m:Model,id:string,s:Scenario):{p:Project;m:Model}{
 const j=m.joints.get(id);if(!j||!tryProfile(s.sec)||j.site.main&&!tryProfile(s.main)||!j.site.main&&s.main)fail('תרחיש פרופילים לא מתאים');
 const base=aroundJoint({...p,loads:{},forces:null},j!);
 // Surrounding members stay in the local audit. Remove only loads and prior
 // selected choice so a previously failed predicate does not prevent discovery.
 const q={...base,loads:{},forces:null,joints:{...base.joints},elements:base.elements.map(e=>e.id===j!.site.sec.id?{...e,profile:s.sec}:e.id===j!.site.main?.id?{...e,profile:s.main}:e)};
 delete q.joints[id];
 const mm=derive(q),after=mm.joints.get(id);
 if(!after||after.family!==j!.family||after.site.sec.id!==j!.site.sec.id||after.site.main?.id!==j!.site.main?.id||after.site.sec.profile!==s.sec||(after.site.main?.profile??'')!==s.main)fail('לא זוהה אותו מפגש עם החתכים שנבחרו');
 return {p:q,m:mm};
}
export async function measureTrial(id:string,sc:{q:Scenario;local?:{p:Project;m:Model};error?:string},choice:ConnChoice,goals:Goal[],resolve?:StudioResolver,signal?:AbortSignal):Promise<Trial>{
 const geom={...choice,constraints:undefined};
   let t:Trial={scenario:sc.q,ok:false,problems:[],checks:[],plates:[],params:{}};
   try{
    if(!sc.local)fail(sc.error??'תרחיש לא זמין');
    const a=sc.local!,plan=await planUnifiedBatch(a.p,a.m,[id],geom,resolve,signal);
    if(plan.blockers.length) t.problems=plan.blockers;
    else{
     const after=derive(plan.next).joints.get(id);
     if(!after?.b||after.error||after.problems.length||after.tuned)fail(after?.tuned?'הבנייה שינתה מידה נוספת אוטומטית; החלופה לא אושרה':'לא התקבלה גאומטריה נקייה');
     const scope=measuredScope(after!,choice);
     t={...t,plates:snapshotPlates(after!),grossKg:scope['plate.grossKg'],scope,params:Object.fromEntries(Object.entries(after!.params).filter((x):x is [string,number]=>typeof x[1]==='number')),
      checks:[...(choice.constraints??[]).map(q=>oldRule(q,scope)),...goals.map(g=>evaluateGoal(g,scope))]};
     if(!finite(t.grossKg!)||!t.plates.length)fail('אין פלטות מדידות; יעד החומר לא ישים');
     t.ok=t.checks.every(x=>x.ok);
    }
   }catch(e){t.problems.push((e as Error).message);t.ok=false;}
 return t;
}
export async function searchConnections(p:Project,m:Model,id:string,c:ConnChoice,s0:SearchSpec,resolve?:StudioResolver,signal?:AbortSignal,progress?:(p:Progress)=>void):Promise<SearchResult>{
 if(sourceOf(m)!==p)fail('מודל לא עדכני');
 const j=m.joints.get(id);if(!j||j.type?.key!==c.type)fail('מחבר לא נמצא או סוג המחבר השתנה');
 const s=structuredClone(s0),definition=structuredClone(c),counts=searchCount(definition,s);
 if(!s.scenarios.some(q=>q.sec===j!.site.sec.profile&&q.main===(j!.site.main?.profile??'')))fail('תרחיש החתכים הנוכחי חייב להיכלל');
 if(isStudio(c.type)&&!resolve)fail('שירות CAD אינו מחובר');
 // Validate native target names before search. The CAD backend validates its editable targets.
 for(const a of s.adjustments){
  if(a.target.kind==='parameter'&&!j!.type!.params.some(d=>d.key===a.target.key&&['mm','int','bolt'].includes(d.kind)))fail('מידה לא קיימת: '+a.target.key);
  if(a.target.kind==='feature'&&!j!.plates.some(x=>x.key===a.target.key))fail('פלטה לא נמצאה: '+a.target.key);
 }
 const scenarios=s.scenarios.map(q=>{try{return {q,local:localScenario(p,m,id,q)}}catch(e){return {q,error:(e as Error).message}}});
 const candidates:Candidate[]=[];let done=0,feasible=0;
 const values=rows(s.adjustments.map(grid));
 for(const [idx,v]of values.entries()){
  if(signal?.aborted)break;
  const choice=defineCandidate(definition,s.adjustments,v),trials:Trial[]=[];
  const full={...choice,constraints:[...(choice.constraints??[]),...s.goals.map(goalRule)]};
  // Predicates are evaluated separately on measured final geometry, solely
  // to preserve diagnostic values even when a goal fails. They are not omitted
  // from the saved choice or from the full-project application transaction.
  for(const sc of scenarios){
   if(signal?.aborted)break;
   const t=await measureTrial(id,sc,choice,s.goals,resolve,signal);
   if(signal?.aborted)break;
   trials.push(t);done++;progress?.({done,total:counts.total,candidate:idx+1,feasible});
   // Yield to browser after each build; cancellation does not partially apply.
   await new Promise(r=>setTimeout(r,0));
  }
  if(trials.length!==scenarios.length)break;
  const ok=trials.every(t=>t.ok),score=ok?(s.objective==='sum'?trials.reduce((n,t)=>n+t.grossKg!,0):Math.max(...trials.map(t=>t.grossKg!))):undefined;
  if(ok)feasible++;
  candidates.push({id:idx+1,values:v,choice:full,trials,ok,score,failures:trials.reduce((n,t)=>n+(t.problems.length?1:0)+t.checks.filter(x=>!x.ok).length,0)});
  progress?.({done,total:counts.total,candidate:idx+1,feasible});
 }
 const complete=done===counts.total&&!signal?.aborted,winner=complete?candidates.filter(a=>a.ok).sort((a,b)=>a.score!-b.score!||a.id-b.id)[0]?.id:undefined;
 return {base:p,choice:definition,spec:s,id,rows:candidates,tested:done,total:counts.total,complete,winner};
}
/** All goals are re-applied on the actual, original project, with its loads,
 * neighbours, and normal transaction checks. Never commit the sandbox. */
export async function planSynthesisApply(result:SearchResult,candidate:number,p:Project,m:Model,resolve?:StudioResolver,signal?:AbortSignal):Promise<BatchPlan>{
 const c=result.rows.find(x=>x.id===candidate);
 if(!result.complete||!c?.ok||p!==result.base||sourceOf(m)!==p)fail('התוצאה אינה שלמה או שהפרויקט השתנה; הרץ חיפוש מחדש');
 const plan=await planUnifiedBatch(p,m,[result.id],c!.choice,resolve,signal);
 if(!plan.blockers.length){
  const j=derive(plan.next).joints.get(result.id);
  if(j?.tuned||!j?.b)return {...plan,next:p,blockers:['במודל המלא נדרש שינוי אוטומטי או שהפרט לא נבנה']};
  // Independently check that all explicit goals are fulfilled at current site.
  const scope=measuredScope(j!,c!.choice),failed=result.spec.goals.map(g=>evaluateGoal(g,scope)).filter(g=>!g.ok);
  if(failed.length)return {...plan,next:p,blockers:failed.map(g=>g.label+': לא התקיימה במודל המלא')};
 }
 return plan;
}
