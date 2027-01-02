/** Joint symbolic synthesis: enumerate per-coordinate program signatures, then
 * intersect the REAL feasible vector cells for every training scenario.
 * No independent-per-dimension optimum can be applied unless the joint
 * assignment appears in the measured coupled table. Holdouts never enter fit. */
import type {ConnChoice,GeometryConstraint,Project} from '../model/types';
import {derive,type Model} from '../connect/engine';
import {profileScope} from '../connect/parametric';
import {isStudio} from '../connect/studio';
import {sourceOf} from '../core/source';
import {evalExpr,type Vars} from '../core/expr';
import {uid} from '../core/ids';
import {planUnifiedBatch,type StudioResolver,type BatchPlan} from './batch';
import {fitPrograms,REFERENCES,targetSymbol,type Ref,type Program,type Sample} from './rule-foundry';
import {grid,goalRule,searchCount,searchConnections,withTargetExpression,localScenario,measureTrial,measuredScope,targetId,type Target,type Goal,type Scenario,type SearchResult,type Trial,type SearchSpec} from './synthesis';

export interface Axis {target:Target;min:number;max:number;step:number;reference:'auto'|Ref}
export interface CoupledSpec {axes:Axis[];goals:Goal[];training:Scenario[];validation:Scenario[];objective:'sum'|'max'}
export interface Cell {values:number[];kg:number;row:number}
export interface VectorSample {scenario:Scenario;scope:Vars;cells:Cell[]}
export interface VectorProgram {laws:Program[];values:number[][];score:number;complexity:number}
export interface JointFit {tested:number;accepted:number;signatures:number[];branches:number;pruned:number;complete:boolean;best?:VectorProgram;constant?:VectorProgram;ideal?:number;independentConflicts:number;minCoordinateConflicts:number}
export interface VectorReplay {scenario:Scenario;phase:'train'|'validation';predicted?:number[];measured?:number[];trial?:Trial;ok:boolean;reason?:string}
export interface CoupledResult {base:Project;id:string;definition:ConnChoice;spec:CoupledSpec;training?:SearchResult;samples:VectorSample[];fit?:JointFit;replays:VectorReplay[];choice?:ConnChoice;guards:GeometryConstraint[];complete:boolean;applicable:boolean;reason?:string;done:number;total:number}
export interface CoupledProgress {stage:'sample'|'fit'|'replay';done:number;total:number}
const close=(a:number,b:number)=>Math.abs(a-b)<=1e-6;
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const fail=(s:string):never=>{throw Error(s)};
const sk=(s:Scenario)=>JSON.stringify([s.sec,s.main]);
const score=(x:number[],objective:CoupledSpec['objective'])=>objective==='sum'?x.reduce((a,b)=>a+b,0):Math.max(...x);
const lattice=(a:Axis)=>grid({...a,pattern:'?'});
const same=(a:number[],b:number[])=>a.length===b.length&&a.every((v,i)=>close(v,b[i]!));
const fmt=(v:number)=>String(Number(v.toFixed(8)));
const rank=(a:VectorProgram,b:VectorProgram)=>Math.abs(a.score-b.score)>1e-8?a.score-b.score:a.complexity-b.complexity||a.laws.map(x=>String(x.expression)).join('|').localeCompare(b.laws.map(x=>String(x.expression)).join('|'),'en');
const toSearch=(s:CoupledSpec):SearchSpec=>({adjustments:s.axes.map(a=>({...a,pattern:'?'})),goals:s.goals,scenarios:s.training,objective:s.objective});
export function coupledCount(c:ConnChoice,s:CoupledSpec){
 if(s.axes.length<2||s.axes.length>3||new Set(s.axes.map(a=>targetId(a.target))).size!==s.axes.length)fail('בחר 2–3 מידות שונות');
 if(s.training.length<3||s.training.length>5||s.validation.length<1||s.validation.length>3||new Set([...s.training,...s.validation].map(sk)).size!==s.training.length+s.validation.length)fail('נדרשים 3–5 תרחישי למידה ו-1–3 תרחישי אימות שונים');
 if((c.constraints?.length??0)+s.goals.length+5*s.axes.length>100)fail('אין מקום לכל האילוצים ושומרי התחום');
 for(const a of s.axes)if(!['auto',...REFERENCES].includes(a.reference)||a.step<.001||lattice(a).length<2||lattice(a).length>25||[a.min,a.max,a.step].some(v=>Math.abs(v-Number(v.toFixed(6)))>1e-9))fail('טווח מידה או מקור אינם תקינים (2–25 ערכים, דיוק עד 6 ספרות)');
 const n=searchCount(c,toSearch(s)),total=n.total+s.training.length+s.validation.length,limit=isStudio(c.type)?36:144;
 if(total>limit)fail('יותר מדי בניות ('+total+'/'+limit+'); הגדל צעדים');
 return {training:n.total,candidates:n.candidates,replay:s.training.length+s.validation.length,total};
}
const fromTraining=(r:SearchResult,s:CoupledSpec):VectorSample[]=>s.training.map((scenario,i)=>{
 const scope=r.rows.find(row=>row.trials[i]?.scope)?.trials[i]?.scope??{};
 const cells=r.rows.flatMap(q=>{const t=q.trials[i];return t?.ok&&finite(t.grossKg)&&s.axes.every((a,k)=>finite(t.scope?.[targetSymbol(a.target)])&&close(t.scope![targetSymbol(a.target)]!,q.values[k]!))?[{values:q.values,kg:t.grossKg,row:q.id}]:[];});
 return {scenario,scope:Object.fromEntries(REFERENCES.filter(k=>finite(scope[k])).map(k=>[k,scope[k]!])) as Vars,cells};
});
/** Group equivalent training predictions, retaining the least complex
 * representative. Joint feasibility and cost are checked against full vectors.
 * Join budget is a fail-closed resource bound, not an approximate winner. */
export function fitCoupled(samples:VectorSample[],s:CoupledSpec,budget=250000):JointFit{
 const out:JointFit={tested:0,accepted:0,signatures:[],branches:0,pruned:0,complete:true,independentConflicts:0,minCoordinateConflicts:0};
 if(samples.length<3||samples.some(q=>!q.cells.length))return out;
 out.minCoordinateConflicts=samples.filter(q=>!q.cells.some(c=>same(c.values,s.axes.map((_,i)=>Math.min(...q.cells.map(cell=>cell.values[i]!)))))).length;
 out.ideal=score(samples.map(q=>Math.min(...q.cells.map(c=>c.kg))),s.objective);
 const groups:Program[][]=[],greedy:Program[]=[];
 for(const [i,a] of s.axes.entries()){
  const projected:Sample[]=samples.map(q=>{
   const values=[...new Set(q.cells.map(c=>c.values[i]!))];
   return {scenario:q.scenario,scope:q.scope,feasible:values.map(value=>({value,kg:Math.min(...q.cells.filter(c=>close(c.values[i]!,value)).map(c=>c.kg))}))};
  });
  const by=new Map<string,Program>();
  const f=fitPrograms(projected,{...a,objective:s.objective},p=>{
   const k=JSON.stringify(p.values),old=by.get(k);
   if(!old||p.complexity<old.complexity||p.complexity===old.complexity&&String(p.expression).localeCompare(String(old.expression),'en')<0)by.set(k,p);
  });
  out.tested+=f.tested;out.accepted+=f.accepted;
  if(f.best)greedy.push(f.best);
  const g=[...by.values()].sort((a,b)=>a.score-b.score||a.complexity-b.complexity||String(a.expression).localeCompare(String(b.expression),'en'));
  groups.push(g);out.signatures.push(g.length);
 }
 if(greedy.length===s.axes.length)out.independentConflicts=samples.filter((q,i)=>!q.cells.some(c=>same(c.values,greedy.map(g=>g.values[i]!)))).length;
 if(groups.some(g=>!g.length))return out;
 // Constant baseline calculated independently over the same jointly feasible rows.
 for(const c of samples[0]!.cells){
  const cells=samples.map(q=>q.cells.find(z=>same(z.values,c.values)));
  if(cells.some(x=>!x))continue;
  const laws:Program[]=c.values.map(v=>({expression:v,explain:fmt(v),complexity:0,values:samples.map(()=>v),score:0}));
  const p={laws,values:samples.map(()=>c.values),score:score(cells.map(x=>x!.kg),s.objective),complexity:0};
  if(!out.constant||rank(p,out.constant)<0)out.constant=p;
 }
 function join(depth:number,possible:Cell[][],laws:Program[]){
  if(!out.complete)return;
  if(depth===groups.length){
   const cells=possible.map(q=>q.reduce((best,c)=>c.kg<best.kg?c:best));
   const p:VectorProgram={laws:[...laws],values:cells.map(c=>c.values),score:score(cells.map(c=>c.kg),s.objective),complexity:laws.reduce((v,l)=>v+l.complexity,0)};
   if(!out.best||rank(p,out.best)<0)out.best=p;return;
  }
  for(const law of groups[depth]!){
   if(++out.branches>budget){out.complete=false;out.best=undefined;return;}
   const next=possible.map((q,i)=>q.filter(c=>close(c.values[depth]!,law.values[i]!)));
   if(next.some(q=>!q.length)){out.pruned++;continue;}
   const lower=score(next.map(q=>Math.min(...q.map(c=>c.kg))),s.objective);
   // Only prune strict lower-bound losers. Equal costs must be considered for complexity.
   if(out.best&&lower>out.best.score+1e-8){out.pruned++;continue;}
   join(depth+1,next,[...laws,law]);if(!out.complete)return;
  }
 }
 join(0,samples.map(q=>q.cells),[]);
 return out;
}
function guardsFor(s:CoupledSpec,p:VectorProgram,replays:VectorReplay[]):GeometryConstraint[]{
 const g=(label:string,expr:string):GeometryConstraint=>({id:uid('domain'),label,expr});
 const out:GeometryConstraint[]=[];
 s.axes.forEach((a,i)=>{
  const sym=targetSymbol(a.target),ref=p.laws[i]!.reference;
  out.push(g(sym+' · מינימום',sym+'>='+fmt(a.min)),g(sym+' · מקסימום',sym+'<='+fmt(lattice(a).at(-1)!)),g(sym+' · סריג',`abs((${sym}-(${fmt(a.min)}))/${fmt(a.step)}-round((${sym}-(${fmt(a.min)}))/${fmt(a.step)}))<=0.000001`));
  if(ref){
   const vs=replays.map(r=>r.trial?.scope?.[ref]);if(vs.some(v=>!finite(v)))fail('מקור גאומטרי חסר');
   out.push(g(sym+' · מקור מינימום',ref+'>='+fmt(Math.min(...vs as number[]))),g(sym+' · מקור מקסימום',ref+'<='+fmt(Math.max(...vs as number[]))));
  }
 });
 return out;
}
export async function discoverCoupled(p:Project,m:Model,id:string,c:ConnChoice,input:CoupledSpec,resolve?:StudioResolver,signal?:AbortSignal,onProgress?:(x:CoupledProgress)=>void):Promise<CoupledResult>{
 if(sourceOf(m)!==p)fail('מודל לא עדכני');
 const s=structuredClone(input),counts=coupledCount(c,s),j=m.joints.get(id);
 if(!j||j.type?.key!==c.type||!s.training.some(q=>q.sec===j.site.sec.profile&&q.main===(j.site.main?.profile??'')))fail('הצומת הנוכחי חייב להיכלל בלמידה');
 const r:CoupledResult={base:p,id,definition:structuredClone(c),spec:s,samples:[],replays:[],guards:[],complete:false,applicable:false,done:0,total:counts.total};
 const abort=()=>{r.reason='החיפוש הופסק לפני אימות מלא';return r};
 r.training=await searchConnections(p,m,id,c,toSearch(s),resolve,signal,q=>{r.done=q.done;onProgress?.({stage:'sample',done:r.done,total:r.total})});
 r.samples=fromTraining(r.training,s);
 if(signal?.aborted||!r.training.complete)return abort();
 onProgress?.({stage:'fit',done:r.done,total:r.total});await new Promise(r=>setTimeout(r,0));if(signal?.aborted)return abort();
 r.fit=fitCoupled(r.samples,s);
 if(!r.fit.complete){r.reason='מגבלת חיפוש החוקים נוצלה; אין פתרון מוכח בחיפוש החלקי';return r;}
 if(!r.fit.best){r.complete=true;r.reason='לא נמצאה מערכת חוקים משותפת במשפחה ובסריג שנבדקו';return r;}
 // Freeze vector BEFORE evaluating any validation profile.
 const program=r.fit.best,def=s.axes.reduce((q,a,i)=>withTargetExpression(q,a.target,program.laws[i]!.expression),c);
 for(const phase of ['train','validation'] as const)for(const scenario of phase==='train'?s.training:s.validation){
  if(signal?.aborted)return abort();
  let replay:VectorReplay={scenario,phase,ok:false};
  try{
   const local=localScenario(p,m,id,scenario),site=local.m.joints.get(id)!.site,predicted=program.laws.map(l=>evalExpr(l.expression,profileScope(site)));
   replay={...replay,predicted};
   if(!s.axes.every((a,i)=>lattice(a).some(v=>close(v,predicted[i]!))))fail('לפחות מידה אחת מחוץ לסריג או לטווח');
   const trial=await measureTrial(id,{q:scenario,local},def,s.goals,resolve,signal),measured=s.axes.map(a=>trial.scope?.[targetSymbol(a.target)]??NaN);
   replay={...replay,trial,measured,ok:trial.ok&&same(predicted,measured)};
   if(!replay.ok)replay.reason=trial.problems.join(' · ')||trial.checks.filter(q=>!q.ok).map(q=>q.label).join(' · ')||'וקטור המידות שנמדד שונה מהתחזית';
  }catch(e){replay.reason=(e as Error).message;}
  if(signal?.aborted)return abort();
  r.replays.push(replay);r.done++;onProgress?.({stage:'replay',done:r.done,total:r.total});await new Promise(r=>setTimeout(r,0));
 }
 r.complete=true;
 if(r.replays.some(q=>!q.ok)){r.reason='מערכת החוקים נכשלה בשחזור או באימות. לא בוצעה התאמה מחדש על חתכי האימות.';return r;}
 r.guards=guardsFor(s,program,r.replays);
 if(!r.replays.every(q=>r.guards.every(g=>evalExpr(g.expr,q.trial!.scope!)===1))){r.reason='שומרי תחום לא עברו בבנייה מחדש';return r;}
 r.choice={...def,constraints:[...(def.constraints??[]),...s.goals.map(goalRule),...r.guards]};r.applicable=true;return r;
}
export async function planCoupledApply(r:CoupledResult,p:Project,m:Model,resolve?:StudioResolver,signal?:AbortSignal):Promise<BatchPlan>{
 if(!r.complete||!r.applicable||!r.choice||!r.fit?.best||r.base!==p||sourceOf(m)!==p||signal?.aborted)fail('מערכת חוקים חסומה או תוצאה ישנה');
 const plan=await planUnifiedBatch(p,m,[r.id],r.choice!,resolve,signal);
 if(plan.blockers.length)return plan;
 try{
  const j=derive(plan.next).joints.get(r.id);
  if(!j?.b||j.tuned)fail('לא שוחזרה גאומטריה');
  const scope=measuredScope(j!,r.choice!),pred=r.fit!.best!.laws.map(l=>evalExpr(l.expression,profileScope(j!.site)));
  if(!r.spec.axes.every((a,i)=>finite(scope[targetSymbol(a.target)])&&close(scope[targetSymbol(a.target)]!,pred[i]!)&&lattice(a).some(v=>close(v,pred[i]!)))||!r.spec.goals.every(g=>evalExpr(goalRule(g).expr,scope)===1)||!r.guards.every(g=>evalExpr(g.expr,scope)===1))fail('התאמה או אילוץ שונה במודל המלא');
  return plan;
 }catch(e){return {...plan,next:p,blockers:[(e as Error).message]};}
}
