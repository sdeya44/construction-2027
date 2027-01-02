/** Learn an auditable, rounded affine rule from the *real* measured geometry
 * in the training matrix. Holdout profiles are not passed to the fitter.
 * A failed holdout never triggers automatic refitting. */
import type {ConnChoice,GeometryConstraint,Project,Val} from '../model/types';
import type {JointState,Model} from '../connect/engine';
import {derive} from '../connect/engine';
import {sourceOf} from '../core/source';
import {evalExpr,type Vars} from '../core/expr';
import {profileScope} from '../connect/parametric';
import {isStudio} from '../connect/studio';
import {featureSymbol} from '../connect/recipe';
import {uid} from '../core/ids';
import {planUnifiedBatch,type StudioResolver,type BatchPlan} from './batch';
import {grid,goalRule,searchCount,searchConnections,withTargetExpression,localScenario,measureTrial,measuredScope,type Target,type Goal,type Scenario,type SearchResult,type Trial} from './synthesis';

export const REFERENCES=['sec.h','sec.b','sec.tw','sec.tf','main.h','main.b','main.tw','main.tf'] as const;
export type Ref=typeof REFERENCES[number];
export interface RuleSpec {target:Target;min:number;max:number;step:number;goals:Goal[];training:Scenario[];validation:Scenario[];reference:'auto'|Ref;objective:'sum'|'max'}
export interface Point {value:number;kg:number}
export interface Sample {scenario:Scenario;scope:Vars;feasible:Point[]}
export interface Program {expression:Val;explain:string;reference?:Ref;coefficient?:number;offset?:number;rounding?:'ceil'|'round'|'floor';values:number[];score:number;complexity:number}
export interface Fit {tested:number;accepted:number;best?:Program;constant?:Program;ideal?:number;alternatives:Program[]}
export interface Replay {scenario:Scenario;phase:'train'|'validation';predicted?:number;measured?:number;trial?:Trial;ok:boolean;reason?:string}
export interface RuleResult {base:Project;id:string;definition:ConnChoice;spec:RuleSpec;training?:SearchResult;samples:Sample[];fit?:Fit;replays:Replay[];choice?:ConnChoice;guards:GeometryConstraint[];complete:boolean;applicable:boolean;reason?:string;done:number;total:number}
export interface RuleProgress {stage:'sample'|'fit'|'replay';done:number;total:number}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const close=(a:number,b:number)=>Math.abs(a-b)<1e-6;
const fail=(s:string):never=>{throw Error(s)};
export const targetSymbol=(t:Target)=>t.kind==='feature'?featureSymbol('plate',t.key,t.field):t.kind==='var'?t.key:'p.'+t.key;
const calcScore=(x:number[],obj:RuleSpec['objective'])=>obj==='max'?Math.max(...x):x.reduce((a,b)=>a+b,0);
const scenKey=(s:Scenario)=>JSON.stringify([s.sec,s.main]);
const fixed=(n:number,d=6)=>Number(n.toFixed(d));
const asNum=(n:number)=>String(fixed(n));
const lattice=(s:RuleSpec)=>grid({target:s.target,pattern:'?',min:s.min,max:s.max,step:s.step});
export function ruleCount(c:ConnChoice,s:RuleSpec){
 if(s.training.length<3||s.training.length>5||s.validation.length<1||s.validation.length>3)fail('נדרשים 3–5 חתכי למידה ו-1–3 חתכי אימות נפרדים');
 const scenarios=[...s.training,...s.validation];
 if(new Set(scenarios.map(scenKey)).size!==scenarios.length)fail('כל חתך למידה ואימות חייב להיות שונה; אסור לשתף תרחיש');
 if(!['auto',...REFERENCES].includes(s.reference))fail('מקור גאומטרי לא מוכר');
 if(!['sum','max'].includes(s.objective))fail('יעד לא מוכר');
 if((c.constraints?.length??0)+s.goals.length+5>100)fail('אין מקום לעוד דרישות ושומרי תחום');
 const values=lattice(s);if(values.length<2||values.length>25)fail('בחר 2–25 ערכים למשתנה');
 if(s.step<0.001)fail('צעד קטן מדי לגילוי חוק');
 const n=searchCount(c,{adjustments:[{target:s.target,pattern:'?',min:s.min,max:s.max,step:s.step}],goals:s.goals,scenarios:s.training,objective:s.objective});
 const total=n.total+scenarios.length,limit=isStudio(c.type)?36:144;
 if(total>limit)fail(`נדרשים ${total} ניסיונות בנייה, המגבלה היא ${limit}. הגדל צעד או צמצם חתכים.`);
 return {values:values.length,training:n.total,replay:scenarios.length,total};
}
function rawExpr(ref:Ref,a:number,b:number){
 const term=a===1?ref:a===-1?'-'+ref:`(${asNum(a)})*${ref}`;
 return term+(b===0?'':b>0?'+'+asNum(b):'-'+asNum(Math.abs(b)));
}
/** Round to the declared lattice, without clipping outside the allowed range.
 * Tiny epsilons avoid drifting an exact multiple up/down due to FP noise. */
function quantized(raw:string,mode:'ceil'|'round'|'floor',min:number,step:number){
 if(mode==='ceil'&&step===5&&close(min/step,Math.round(min/step)))return `r5(${raw})`;
 const origin=close(min/step,Math.round(min/step))?0:min;
 const x=origin===0?`(${raw})`:`((${raw})-(${asNum(origin)}))`;
 const shift=mode==='ceil'?'-0.000000001':mode==='floor'?'+0.000000001':'';
 return `${mode}(${x}/${asNum(step)}${shift})*${asNum(step)}${origin===0?'':'+('+asNum(origin)+')'}`;
}
const complexity=(a:number,b:number,mode:string,ref:Ref)=>1+(Math.abs(a)===1?0:a===0.5||a===2||a===0.25||a===0.05?1:2)+
 (b===0?0:Number.isInteger(b)?1:2)+((asNum(a).split('.')[1]??'').length+(asNum(b).split('.')[1]??'').length)*0.1+
 (mode==='ceil'?0:mode==='round'?0.01:0.02)+REFERENCES.indexOf(ref)*0.0001;
const rank=(a:Program,b:Program)=>Math.abs(a.score-b.score)>1e-8?a.score-b.score:a.complexity-b.complexity||String(a.expression).localeCompare(String(b.expression),'en');

/** Only training information enters this deterministic grammar. A program's
 * score comes from measured lattice cells, never an extrapolated weight model. */
export function fitPrograms(samples:Sample[],s:Pick<RuleSpec,'min'|'max'|'step'|'reference'|'objective'>,onAccepted?:(p:Program)=>void):Fit{
 if(samples.length<3||samples.some(x=>!x.feasible.length))return {tested:0,accepted:0,alternatives:[]};
 const refs=(s.reference==='auto'?REFERENCES:[s.reference]).filter(r=>samples.every(x=>finite(x.scope[r]))&&new Set(samples.map(x=>x.scope[r])).size>1);
 const tested=new Set<string>(),top:Program[]=[];let accepted=0,best:Program|undefined,constant:Program|undefined;
 const ideal=calcScore(samples.map(x=>Math.min(...x.feasible.map(f=>f.kg))),s.objective);
 const consider=(p:Omit<Program,'values'|'score'>)=>{
  const key=String(p.expression);if(tested.has(key))return;tested.add(key);
  try{
   const predictions=samples.map(x=>evalExpr(p.expression,x.scope));
   if(predictions.some(v=>!finite(v)||v<s.min-1e-6||v>s.max+1e-6))return;
   const matches=predictions.map((v,i)=>samples[i]!.feasible.find(f=>close(f.value,v)));
   if(matches.some(x=>!x))return;
   const row:Program={...p,values:matches.map(x=>x!.value),score:calcScore(matches.map(x=>x!.kg),s.objective)};
   if(!finite(row.score))return;
   accepted++;onAccepted?.(row);
   if(!best||rank(row,best)<0)best=row;
   if(!row.reference&&(!constant||rank(row,constant)<0))constant=row;
   // Keep at most five distinct training prediction vectors for diagnostics.
   const same=top.findIndex(x=>x.values.every((v,i)=>close(v,row.values[i]!)));
   if(same>=0){if(rank(row,top[same]!)<0)top[same]=row;}
   else top.push(row);
   top.sort(rank);if(top.length>5)top.pop();
  }catch{/* invalid program is not a feasible hypothesis */}
 };
 for(const v of samples[0]!.feasible)consider({expression:v.value,explain:asNum(v.value),complexity:0});
 for(const ref of refs){
  const pairs=new Map<string,[number,number]>();
  const add=(a:number,b:number)=>{
   a=fixed(a,4);b=fixed(b,4);
   if(!finite(a)||!finite(b)||Math.abs(a)<0.0001||Math.abs(a)>10||Math.abs(b)>20000)return;
   pairs.set(a+':'+b,[a,b]);
  };
  // Interpolate through pairs of measured feasible cells. Also try simple
  // engineering coefficients anchored on an observed feasible value.
  for(let i=0;i<samples.length;i++){
   const x=samples[i]!,xi=x.scope[ref]!;
   for(const u of x.feasible){
    for(const a of [0.025,0.05,0.1,0.2,0.25,0.5,0.75,1,1.25,1.5,2,3,4,-1,-0.5])add(a,u.value-a*xi);
    for(let j=i+1;j<samples.length;j++){
     const y=samples[j]!,dx=y.scope[ref]!-xi;if(Math.abs(dx)<1e-8)continue;
     for(const v of y.feasible){const a=(v.value-u.value)/dx;add(a,u.value-a*xi);}
    }
   }
  }
  // Linear grammar with three quantizers; no silently fitted high-order curve.
  for(const [a,b]of pairs.values()){
   const raw=rawExpr(ref,a,b);
   for(const rounding of ['ceil','round','floor'] as const)consider({expression:quantized(raw,rounding,s.min,s.step),explain:raw,reference:ref,coefficient:a,offset:b,rounding,complexity:complexity(a,b,rounding,ref)});
  }
 }
 return {tested:tested.size,accepted,best,constant,ideal,alternatives:top};
}
function samplesFrom(r:SearchResult,s:RuleSpec):Sample[]{
 const symbol=targetSymbol(s.target);
 return s.training.map((scenario,i)=>{
  const rows=r.rows.map(row=>({value:row.values[0]!,trial:row.trials[i]}));
  const scope=rows.find(x=>x.trial?.scope)?.trial?.scope??{};
  const feasible=rows.flatMap(({value,trial})=>trial?.ok&&finite(trial.grossKg)&&finite(trial.scope?.[symbol])&&close(trial.scope![symbol]!,value)?[{value,kg:trial.grossKg}]:[]);
  return {scenario,scope:Object.fromEntries(REFERENCES.filter(r=>finite(scope[r])).map(r=>[r,scope[r]!])) as Vars,feasible};
 });
}
function guardsFor(s:RuleSpec,p:Program,replays:Replay[]):GeometryConstraint[]{
 const sym=targetSymbol(s.target),min=s.min,max=lattice(s).at(-1)!;
 const g=(label:string,expr:string):GeometryConstraint=>({id:uid('domain'),label,expr});
 const domain=[
  g('תחום משתנה שנבדק: מינימום',`${sym}>=${asNum(min)}`),
  g('תחום משתנה שנבדק: מקסימום',`${sym}<=${asNum(max)}`),
  g('צעד ייצור שנבדק',`abs((${sym}-(${asNum(min)}))/${asNum(s.step)}-round((${sym}-(${asNum(min)}))/${asNum(s.step)}))<=0.000001`)
 ];
 if(p.reference){
  const ref=p.reference,vs=replays.map(r=>r.trial?.scope?.[ref]);
  if(vs.some(v=>!finite(v)))fail('לא ניתן לאמת את תחום המקור הגאומטרי');
  domain.push(g('תחום מקור גאומטרי שנבדק: מינימום',`${ref}>=${asNum(Math.min(...vs as number[]))}`),g('תחום מקור גאומטרי שנבדק: מקסימום',`${ref}<=${asNum(Math.max(...vs as number[]))}`));
 }
 return domain;
}
function checkActual(p:Program,s:RuleSpec,j:JointState,c:ConnChoice):boolean{
 try{const scope=measuredScope(j,c),actual=scope[targetSymbol(s.target)],pred=evalExpr(p.expression,profileScope(j.site));
 return finite(actual)&&close(actual,pred)&&lattice(s).some(x=>close(x,pred))&&s.goals.every(g=>evalExpr(goalRule(g).expr,scope)===1);}
 catch{return false;}
}
export async function discoverRule(p:Project,m:Model,id:string,c:ConnChoice,input:RuleSpec,resolve?:StudioResolver,signal?:AbortSignal,onProgress?:(x:RuleProgress)=>void):Promise<RuleResult>{
 if(sourceOf(m)!==p)fail('מודל לא עדכני');
 const s=structuredClone(input),counts=ruleCount(c,s),j=m.joints.get(id);
 if(!j||j.type?.key!==c.type)fail('הצומת אינו נגיש');
 if(!s.training.some(q=>q.sec===j!.site.sec.profile&&q.main===(j!.site.main?.profile??'')))fail('חתך הצומת הנוכחי חייב להיות בקבוצת הלמידה');
 const result:RuleResult={base:p,id,definition:structuredClone(c),spec:s,samples:[],replays:[],guards:[],complete:false,applicable:false,done:0,total:counts.total};
 const abort=()=>{result.reason='נעצר לפני אימות מלא. לא ניתן להחיל.';return result;};
 const training=await searchConnections(p,m,id,c,{adjustments:[{target:s.target,pattern:'?',min:s.min,max:s.max,step:s.step}],goals:s.goals,scenarios:s.training,objective:s.objective},resolve,signal,q=>{result.done=q.done;onProgress?.({stage:'sample',done:q.done,total:counts.total})});
 result.training=training;result.samples=samplesFrom(training,s);
 if(signal?.aborted||!training.complete)return abort();
 onProgress?.({stage:'fit',done:result.done,total:counts.total});await new Promise(r=>setTimeout(r,0));
 if(signal?.aborted)return abort();
 const fit=fitPrograms(result.samples,s);result.fit=fit;
 if(!fit.best){result.complete=true;result.reason=result.samples.some(x=>!x.feasible.length)?'לפחות חתך למידה אחד ללא ערך מתאים; לא נוצר חוק.':'לא נמצא חוק במשפחת הביטויים שנבדקה. אפשר לבדוק טווח או מקור אחר.';return result;}
 // Freeze winner before creating or examining any validation-site measurements.
 const program=fit.best,def=withTargetExpression(c,s.target,program.expression),values=lattice(s);
 for(const phase of ['train','validation'] as const)for(const scenario of phase==='train'?s.training:s.validation){
  if(signal?.aborted)return abort();
  let replay:Replay={scenario,phase,ok:false};
  try{
   const local=localScenario(p,m,id,scenario),site=local.m.joints.get(id)!.site;
   const predicted=evalExpr(program.expression,profileScope(site));replay={...replay,predicted};
   if(!values.some(v=>close(v,predicted)))fail('החוק מנבא ערך מחוץ לסריג או לטווח שנקבע');
   const trial=await measureTrial(id,{q:scenario,local},def,s.goals,resolve,signal),measured=trial.scope?.[targetSymbol(s.target)];
   replay={...replay,trial,measured,ok:trial.ok&&finite(measured)&&close(predicted,measured)};
   if(!replay.ok)replay.reason=trial.problems.join(' · ')||(!finite(measured)||!close(predicted,measured)?'הערך לא הופיע בגאומטריה כפי שנחזה':'דרישה קיימת או חדשה לא התקיימה');
  }catch(e){replay.reason=(e as Error).message;}
  if(signal?.aborted)return abort();
  result.replays.push(replay);result.done++;onProgress?.({stage:'replay',done:result.done,total:counts.total});await new Promise(r=>setTimeout(r,0));
 }
 if(signal?.aborted)return abort();
 result.complete=true;
 if(result.replays.some(r=>!r.ok)){result.reason='החוק נכשל בשחזור או באימות. לא נבחר חוק חלופי על סמך קבוצת האימות.';return result;}
 const guards=guardsFor(s,program,result.replays);
 for(const r of result.replays)if(!guards.every(g=>evalExpr(g.expr,r.trial!.scope!)===1)){result.reason='שומר תחום לא התקיים בשחזור; לא ניתן להחיל';return result;}
 result.guards=guards;
 result.choice={...def,constraints:[...(def.constraints??[]),...s.goals.map(goalRule),...guards]};
 result.applicable=true;return result;
}
export async function planRuleApply(r:RuleResult,p:Project,m:Model,resolve?:StudioResolver,signal?:AbortSignal):Promise<BatchPlan>{
 if(!r.complete||!r.applicable||!r.choice||!r.fit?.best||r.base!==p||sourceOf(m)!==p||signal?.aborted)fail('חוק חסום, אימות חסר או פרויקט שהשתנה');
 const plan=await planUnifiedBatch(p,m,[r.id],r.choice!,resolve,signal);
 if(plan.blockers.length)return plan;
 const j=derive(plan.next).joints.get(r.id);
 if(!j?.b||j.tuned||!checkActual(r.fit!.best!,r.spec,j,r.choice!))return {...plan,next:p,blockers:['החוק לא שוחזר במדויק במודל המלא']};
 return plan;
}
