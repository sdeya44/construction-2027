import {allowedForAutomatic,getCuration,type CatalogCuration} from './catalog-curation';
import {connectionCatalog} from './connection-catalog';
/** Connection Architect: staged, exact-revision definition engineering.
 * All native, custom and CAD choices go through the same transaction. 
 * Quantitative scores are NOT resistance, cost or production approval. */
import {refOwner,isAssemblyMotion} from '../connect/geometry-relations';
import {derive,type Model,type JointState} from '../connect/engine';
import type {Project,ConnChoice,JointComp,Val,DimensionDrive,LibraryItem} from '../model/types';
import {connType} from '../connect/registry';
import {isStudio} from '../connect/studio';
import {featureMetrics,recipeScope,featureId} from '../connect/recipe';
import {compVars} from '../connect/comps';
import {references} from '../core/equations';
import {evalExpr} from '../core/expr';
import {sourceOf} from '../core/source';
import {planUnifiedBatch,canCommitBatch,type BatchPlan,type StudioResolver} from './batch';
import {localScenario,snapshotPlates,defineCandidate,goalRule,evaluateGoal,type Measure,type Goal,type Scenario,type Target,type PlateView} from './synthesis';
import {BRANCHES,compose,type TopologySpec} from './topology-lab';
import {topologyDomain} from '../connect/topology-audit';
import {PLACE,onSite} from '../connect/design';
import {auditTopology} from '../connect/topology-audit';
import {interfaceEvidence,type InterfaceEvidence} from '../connect/interface-evidence';
import {validDefinition} from './library';
const fail=(s:string):never=>{throw new Error(s)};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const refs=(v:Val|undefined)=>{try{return v===undefined?[]:references(v)}catch{return []}};
export const exprValue=(s:string):Val=>s.trim()!==''&&Number.isFinite(Number(s))?Number(s):s.trim();
export interface RecipeNode {id:string;kind:'datum'|'variable'|'parameter'|'component'|'feature'|'constraint';label:string;expr?:string;value?:number;locked?:boolean;deps:string[];error?:string}
export interface RecipeGraph {nodes:RecipeNode[];edges:{from:string;to:string}[];cycles:string[][];missing:string[];order:string[];ordering:{before:string;after:string}[]}
const expressions=(c:JointComp):[string,Val][]=>{
 const skip=new Set(['id','name','k','on','mode','shape','loc','profile','sides','both','through','pts']);
 const out=Object.entries(c).filter(([k,v])=>!skip.has(k)&&(typeof v==='string'||typeof v==='number')) as [string,Val][];
 if(c.k==='plate')c.pts?.forEach((p,i)=>{out.push(['pts'+i+'x',p[0]],['pts'+i+'y',p[1]])});return out;
};
export const componentExpressions=expressions;
function compRef(c:JointComp):string|undefined{
 const m=/^([A-Za-z_]\w*)(?:[+\-]|\.\d)$/.exec(c.on);return m?.[1];
}
export function recipeGraph(c:ConnChoice,j?:JointState):RecipeGraph {
 let values:Record<string,number>={};try{if(j) values={...recipeScope(j.site,j.params,c),...compVars(j.site,j.params,c),...(j.b?featureMetrics(j.b,c):{})}}catch{}
 const nodes:RecipeNode[]=[],all=(x:RecipeNode)=>{nodes.push(x);return x;};
 const ds=isStudio(c.type)?c.studio?.drives??{}:c.drives??{};
 for(const [key,d] of Object.entries(ds))all({id:'p.'+key,kind:'parameter',label:key,expr:String(d.expr),locked:d.locked,deps:[...refs(d.expr),...refs(d.min),...refs(d.max)].filter(x=>x!=='p.'+key),value:values['p.'+key]});
 for(const q of c.coreDimensions?.unknowns??[])all({id:q.name,kind:'variable',label:q.name+' · נפתר',expr:String(q.seed),deps:[...refs(q.seed),...refs(q.min),...refs(q.max)],value:values[q.name]});
 for(const v of c.vars??[])all({id:v.name,kind:'variable',label:v.label,expr:String(v.expr),deps:refs(v.expr),value:values[v.name]});
 const compIds=new Set((c.comps??[]).map(x=>x.id));
 for(const q of c.comps??[]){
  const deps=[...new Set(expressions(q).flatMap(([,x])=>refs(x)))],ref=compRef(q);
  if(ref&&compIds.has(ref))deps.push('comp:'+ref);
  else deps.push('face:'+q.on);
  for(const r of c.constraints??[])if(r.relation?.drive===q.id&&!isAssemblyMotion(r.relation.motion)){const k=refOwner(r.relation.b);const owner=[...compIds].find(id=>k===id||k.startsWith(id+'.')||k.startsWith(id+"'")||k===id+'a'||k===id+'b');if(owner)deps.push('comp:'+owner);}
  const a=all({id:'comp:'+q.id,kind:'component',label:q.name,expr:q.on,deps});
  const actual=j?.b?.compErrors[q.id];if(actual)a.error=actual;
 }
 for(const f of c.featureDrives??[])all({id:'feature:'+featureId(f),kind:'feature',label:f.key+' · '+f.field,expr:String(f.drive.expr),locked:f.drive.locked,deps:[...refs(f.drive.expr),...refs(f.drive.min),...refs(f.drive.max)]});
 for(const q of c.constraints??[]){
  let value:number|undefined,error:string|undefined;try{if(j)value=evalExpr(q.expr,values)}catch(e){error=(e as Error).message}
  all({id:'rule:'+q.id,kind:'constraint',label:q.label,expr:String(q.expr),value,deps:q.relation?[...new Set([...refs(q.relation.offsetExpr),...refs(q.relation.angleExpr),...[q.relation.a,q.relation.b].map(r=>{const k=refOwner(r);const owner=[...compIds].find(id=>k===id||k.startsWith(id+'.')||k.startsWith(id+"'")||k===id+'a'||k===id+'b');return owner?'comp:'+owner:'datum:'+k;})])]:refs(q.expr),error});
 }
 for(const q of c.coreDimensions?.equations??[])all({id:'dimension:'+q.id,kind:'constraint',label:q.id,expr:q.left+' = '+q.right,deps:[...refs(q.left),...refs(q.right)]});
 for(const q of c.coreCuts??[])all({id:'machining:'+q.id,kind:'feature',label:q.label,expr:q.shape.kind+' · '+q.target,deps:[...(compIds.has(q.target)?['comp:'+q.target]:[]),...(q.datum.kind==='plate'?['comp:'+q.datum.owner]:[])]});
 const known=new Set(nodes.map(n=>n.id)),missing:string[]=[],edges:RecipeGraph['edges']=[];
 const mapRef=(x:string)=>{if(known.has(x))return x;const pre=x.split('.')[0]!;
  if(compIds.has(pre)&&x.includes('.'))return 'comp:'+pre;
  const measured=/^(?:plate|bolt|weld)\.f([^.]*)\./.exec(x)?.[1];const group=/^topo\.([^.]*)\./.exec(x)?.[1];const owner=[...compIds].find(k=>k===group||k===measured||measured?.startsWith(k+'_')||measured===k+'a'||measured===k+'b');if(owner)return 'comp:'+owner;
  if(x.startsWith('comp:')&&!known.has(x))missing.push(x);
  if(!known.has(x)&&!nodes.some(n=>n.id===x))all({id:x,kind:'datum',label:x,value:values[x],deps:[]});
  return x;};
 for(const n of [...nodes])for(const x of n.deps){const from=mapRef(x);if(from!==n.id&&!edges.some(e=>e.from===from&&e.to===n.id))edges.push({from,to:n.id});else if(from===n.id)edges.push({from,to:n.id});}
 const active=new Set<string>(),done=new Set<string>(),cycles:string[][]=[],order:string[]=[];
 function visit(n:string,trail:string[]){if(done.has(n))return;if(active.has(n)){cycles.push([...trail.slice(trail.indexOf(n)),n]);return;}active.add(n);for(const e of edges.filter(q=>q.to===n))visit(e.from,[...trail,n]);active.delete(n);done.add(n);order.push(n)}
 for(const n of nodes)visit(n.id,[]);
 const pos=new Map((c.comps??[]).map((q,i)=>['comp:'+q.id,i]));
 const ordering=edges.filter(e=>pos.has(e.from)&&pos.has(e.to)&&pos.get(e.from)!>=pos.get(e.to)!).map(e=>({before:e.from.slice(5),after:e.to.slice(5)}));
 return {nodes,edges,cycles,missing:[...new Set(missing)],order,ordering};
}
export function downstream(g:RecipeGraph,id:string):string[]{const seen=new Set([id]);let change=true;while(change){change=false;for(const e of g.edges)if(seen.has(e.from)&&!seen.has(e.to)){seen.add(e.to);change=true}}seen.delete(id);return [...seen];}
/** Explicit reordering only. All solid components preceding bolt operations
 * is a deliberate policy for a NEW draft; never silently reorder old recipes. */
export function orderComponents(c:ConnChoice):ConnChoice{
 const g=recipeGraph(c);if(g.cycles.length||g.missing.length)fail('מעגל או משטח חסר; לא ניתן לסדר רכיבים');
 const by=new Map((c.comps??[]).map(q=>['comp:'+q.id,q]));
 const ordered=g.order.flatMap(k=>by.has(k)?[by.get(k)!]:[]);
 const solids=ordered.filter(q=>q.k!=='bolts'),bolts=ordered.filter(q=>q.k==='bolts');
 return {...structuredClone(c),comps:[...solids,...bolts]};
}
export function deleteComponent(c:ConnChoice,id:string):ConnChoice{
 const g=recipeGraph(c),deps=downstream(g,'comp:'+id),other=deps.filter(k=>k.startsWith('comp:')||k.startsWith('rule:')||k.startsWith('feature:'));
 const owns=(k:string)=>k===id||k.startsWith(id+'.')||k.startsWith(id+"'")||k===id+'a'||k===id+'b';
 if(c.coreCuts?.some(q=>owns(q.target)||q.datum.kind==='plate'&&owns(q.datum.owner))||other.length||Object.keys(c.edits??{}).some(owns)||Object.keys(c.bolts??{}).some(owns)||c.featureDrives?.some(f=>owns(f.key))||c.constraints?.some(q=>refs(q.expr).some(r=>r.includes('f'+id))||!!q.relation&&(owns(refOwner(q.relation.a))||owns(refOwner(q.relation.b))||q.relation.drive===id)))fail('רכיב בשימוש משוואות, קדחים או אילוצים; הסר את התלות במפורש: '+other.join(', '));
 return {...structuredClone(c),comps:c.comps?.filter(q=>q.id!==id)};
}
export function setParameter(c:ConnChoice,key:string,d:DimensionDrive):ConnChoice{
 if(PLACE.includes(key))fail('נתון מקום ניתן לשינוי רק בהגדרות הצומת');
 if(c.locked?.includes(key)||c.links?.[key]||c.drives?.[key]?.locked||c.studio?.drives?.[key]?.locked)fail('פרמטר נעול או בעל קשר קיים');
 if(d.locked&&typeof d.expr!=='number')fail('נעילה דורשת מספר');
 if(d.expr==='')fail('נדרשת משוואה');
 if(isStudio(c.type)){if(!c.studio)fail('חסרה הגדרת CAD');return {...structuredClone(c),studio:{...c.studio!,drives:{...c.studio!.drives,[key]:d}}}}
 return {...structuredClone(c),drives:{...c.drives,[key]:d}};
}
export function draftKey(c:ConnChoice){return JSON.stringify(c)}
export function currentDraft(j:JointState):ConnChoice {return structuredClone(j.choice??{type:j.type?.key??'custom',...(j.tuned?{params:j.tuned}:{})});}
export interface Proposal {id:string;label:string;source:'draft'|'native'|'recipe'|'library'|'cad'|'generated'|'variant';choice:ConnChoice}
export interface PortfolioSpec {native:boolean;recipes:boolean;library:boolean;cad:boolean;generated:boolean;goals:Goal[];scenarios:Scenario[];axes:{target:Target;values:number[]}[]}
export function proposals(j:JointState,draft:ConnChoice,libraries:LibraryItem[],s:PortfolioSpec,curation:CatalogCuration=getCuration()):Proposal[]{
 const out:Proposal[]=[],seen=new Set<string>();const push=(q:Proposal)=>{const k=draftKey(q.choice);if(!seen.has(k)){seen.add(k);out.push(q)}};
 push({id:'draft',label:draft.label??connType(draft.type)?.name??'טיוטה',source:'draft',choice:structuredClone(draft)});
 for(const e of connectionCatalog(libraries.filter(validDefinition))){
  if(!allowedForAutomatic(curation,e.key))continue;
  const source:Proposal['source']=e.source==='builtin'?'native':e.source==='company'?'library':e.source;
  if(source==='native'&&!s.native||source==='recipe'&&!s.recipes||source==='library'&&!s.library||e.provider==='cad'&&!s.cad)continue;
  try{const c=e.choiceAt(j.site);if(c)push({id:source==='recipe'?'recipe-'+e.key.slice(4):e.key.replace(':','-'),label:e.name,source,choice:c})}catch{}
 }
 if(s.generated&&!topologyDomain(j.site)){
  const q:TopologySpec={branches:BRANCHES.map(b=>b.key),thicknesses:[8,12],rows:[2,3],diameter:16,edge:30,pitch:60,gap:15,minBolts:2,maxPlates:8,maxKg:1000,scenarios:[{sec:j.site.sec.profile,main:j.site.main!.profile}]};
  for(const k of q.branches)for(const t of q.thicknesses)for(const n of q.rows){const a=compose(q,k,t,n);push({id:'gen-'+a.id,label:a.choice.label!,source:'generated',choice:a.choice})}
 }
 if(s.axes.length){
  if(s.axes.length>3||new Set(s.axes.map(a=>JSON.stringify(a.target))).size!==s.axes.length||s.axes.some(a=>a.values.length<2||a.values.length>7||a.values.some(v=>!finite(v)||Math.abs(v)>10000)||new Set(a.values).size!==a.values.length))fail('בחר עד 3 מידות ייחודיות, לכל אחת 2–7 ערכים שונים');
  const grids=s.axes.reduce<number[][]>((a,b)=>a.flatMap(v=>b.values.map(x=>[...v,x])),[[]]);
  if(grids.length>64)fail('מקסימום 64 צירופים לתיקון הטיוטה');
  for(const values of grids){
   const q=defineCandidate(draft,s.axes.map(a=>({target:a.target,min:0,max:0,step:1,pattern:'?'})),values);
   push({id:'var-'+values.join('_'),label:'טיוטה · '+values.join(' / '),source:'variant',choice:q});
  }
 }
 return out;
}
export interface TrialEvidence {label:string;id:string;scope:'project'|'scenario';ok:boolean;problems:string[];warnings:string[];strength:'none'|'partial'|'fail';util?:number;rows?:import('../checks/report').StrengthRow[];open?:string[];plates:PlateView[];counts?:{plates:number;bolts:number;welds:number;cuts:number;kg:number;weldLength:number};scopeValues?:Record<string,number>;tuned?:boolean;measures?:Measure[];interfaces?:InterfaceEvidence;diagnostic?:boolean}
export interface ArchitectRow {proposal:Proposal;choice:ConnChoice;ok:boolean;pareto:boolean;trials:TrialEvidence[];score?:{kg:number;bolts:number;plates:number;weldLength:number};reason?:string;plan?:BatchPlan}
export interface ArchitectRun {base:Project;id:string;targets:string[];rows:ArchitectRow[];complete:boolean;done:number;total:number;reason?:string}
export interface ArchitectInput {id:string;targets:string[];goals:Goal[];scenarios:Scenario[]}
function validateInput(p:Project,m:Model,input:ArchitectInput,ps:Proposal[]){
 if(sourceOf(m)!==p)fail('מודל אינו תואם לקלט');
 if(!input.targets.includes(input.id)||new Set(input.targets).size!==input.targets.length||input.targets.length>12||input.targets.some(id=>!m.joints.has(id)||m.joints.get(id)!.family!==m.joints.get(input.id)!.family))fail('בחר 1–12 צמתים מאותה משפחה כולל הנוכחי');
 if(input.scenarios.length>4||new Set(input.scenarios.map(x=>JSON.stringify(x))).size!==input.scenarios.length)fail('עד ארבעה חתכי מבחן שונים');
 if(input.goals.length>8||new Set(input.goals.map(x=>x.id)).size!==input.goals.length)fail('עד שמונה דרישות שונות');
 input.goals.forEach(goalRule);
 if(!ps.length||ps.length>96||ps.length*(input.targets.length+input.scenarios.length)>300)fail('מקסימום 96 חלופות ו-300 בדיקות צומת/תרחיש. צמצם מקורות או יעדים');
}
function withGoals(c:ConnChoice,goals:Goal[]):ConnChoice{
 const rules=goals.map(goalRule);if(rules.some(r=>c.constraints?.some(a=>a.id===r.id))||(c.constraints?.length??0)+rules.length>100)fail('מזהי אילוצים כפולים או מעבר למגבלה');
 return rules.length?{...structuredClone(c),constraints:[...(c.constraints??[]),...rules]}:structuredClone(c);
}
const diag=(p:BatchPlan,id:string,label:string,scope:TrialEvidence['scope'],j?:JointState,choice?:ConnChoice,goals:Goal[]=[],diagnostic=false):TrialEvidence=>{
 const r=p.rows.find(x=>x.id===id),errors=[...(r?.problems??[]),...p.blockers];
 if(j?.tuned)errors.push('התוכנה שינתה מידות אוטומטית; לא זו הטיוטה המדויקת');
 if(!j?.b&&!errors.length)errors.push('אין גאומטריה מדידה');
 const out:TrialEvidence={id,label,scope,ok:!errors.length,problems:[...new Set(errors)],warnings:[...new Set([...(r?.warnings??[]),...(p.notices??[])])],strength:r?.strength??'none',plates:[],tuned:!!j?.tuned};
 if(j?.b){
  const b=j.b,v=featureMetrics(b,choice??j.choice??undefined);
  out.plates=snapshotPlates(j);out.counts={plates:b.plates.length,bolts:b.bolts.length,welds:b.welds.length,cuts:b.cuts.length,kg:v['plate.grossKg']!,weldLength:b.welds.reduce((x,w)=>x+w.length,0)};
  try{out.scopeValues={...recipeScope(j.site,j.params,j.choice??undefined),...v}}catch{}
  out.diagnostic=diagnostic;
  if(choice?.constraints?.some(q=>typeof q.expr==='string'&&q.expr.includes('topo.'))&&!b.topologyAudit){try{Object.assign(out.scopeValues??={},auditTopology(b).metrics)}catch{}}
  if(out.scopeValues)out.measures=goals.map(g=>evaluateGoal(g,out.scopeValues!));
  try{out.interfaces=interfaceEvidence(b)}catch{}
  out.rows=diagnostic?[]:j.report?.rows??[];out.open=[...(j.report?.open??[]),...(j.report?.missing??[]),...(j.report?.uncovered??[])];out.util=j.report?.rows.length?j.report.maxUtil:undefined;
 }
 return out;
};
/** Rebuild WITH constraints disabled only to measure residuals. Never yields
 * a committable plan and never overrides the status of the original trial. */
function diagnosticModel(p:Project,m:Model,ids:string[],c:ConnChoice):Model|undefined{
 if(isStudio(c.type))return undefined;
 try{const joints={...p.joints};for(const id of ids){const j=m.joints.get(id);if(j)joints[id]=onSite(j,{...structuredClone(c),constraints:c.constraints?.filter(r=>!!r.relation?.drive||c.endFits?.some(f=>f.id===r.id))})}
 const r=derive({...p,joints},true);if(ids.some(id=>{const j=r.joints.get(id);return j?.type?.key!==c.type||!j.b||!!j.tuned}))return undefined;return r;}catch{return undefined}
}
const objectives=['kg','bolts','plates','weldLength'] as const;
export function rankArchitect(rows:ArchitectRow[]){
 for(const r of rows)r.pareto=!!r.ok&&!!r.score&&!rows.some(q=>q!==r&&q.ok&&q.score&&objectives.every(k=>q.score![k]<=r.score![k]+1e-8)&&objectives.some(k=>q.score![k]<r.score![k]-1e-8));
}
export async function runArchitect(p:Project,m:Model,input:ArchitectInput,ps:Proposal[],resolver?:StudioResolver,signal?:AbortSignal,progress?:(n:number,total:number)=>void):Promise<ArchitectRun>{
 validateInput(p,m,input,ps);
 const spec=structuredClone(input),run:ArchitectRun={base:p,id:spec.id,targets:spec.targets,rows:[],complete:false,done:0,total:ps.length*(spec.targets.length+spec.scenarios.length)};
 const scenarios=spec.scenarios.map(s=>{try{return {s,local:localScenario(p,m,spec.id,s)}}catch(e){return {s,error:(e as Error).message}}});
 for(const prop of structuredClone(ps)){
  if(signal?.aborted){run.reason='הבדיקה הופסקה; אין החלה של תוצאה חלקית';return run;}
  let row:ArchitectRow={proposal:prop,choice:prop.choice,ok:false,pareto:false,trials:[]};
  try{
   row.choice=withGoals(prop.choice,spec.goals);const g=recipeGraph(row.choice);
   if(g.cycles.length||g.missing.length||g.ordering.length)fail('סדר רכיבים או תלות לא תקינים: '+[...g.cycles.map(a=>a.join(' → ')),...g.missing,...g.ordering.map(o=>o.before+' → '+o.after)].join('; '));
   const plan=await planUnifiedBatch(p,m,spec.targets,row.choice,resolver,signal);
   const result=canCommitBatch(plan,p)?derive(plan.next):undefined;
   const diagnostic=!result&&spec.goals.length>0?diagnosticModel(p,m,spec.targets,row.choice):undefined;
   for(const id of spec.targets){
    const t=diag(plan,id,id,'project',(result??diagnostic)?.joints.get(id),row.choice,spec.goals,!!diagnostic);
    if(row.choice.type==='custom'&&(Object.values(p.loads[id]??{}).some(v=>v!==undefined)||p.forces?.joints[id]?.length)){t.ok=false;t.problems.push('לא ניתן לסנן מחבר חופשי כפתרון נושא עומס: תכן לא אומת');}
    row.trials.push(t);run.done++;progress?.(run.done,run.total)
   }
   if(result&&row.trials.every(t=>t.ok))row.plan=plan;
   for(const sc of scenarios){
    if(signal?.aborted){run.reason='הבדיקה הופסקה';return run;}
    if(!sc.local)row.trials.push({id:spec.id,label:sc.s.sec+' / '+sc.s.main,scope:'scenario',ok:false,problems:[sc.error??'תרחיש חסום'],warnings:[],strength:'none',plates:[]});
    else{
     const q=sc.local,plan=await planUnifiedBatch(q.p,q.m,[spec.id],row.choice,resolver,signal),after=canCommitBatch(plan,q.p)?derive(plan.next).joints.get(spec.id):undefined;
     const dm=!after&&spec.goals.length?diagnosticModel(q.p,q.m,[spec.id],row.choice):undefined;
     row.trials.push(diag(plan,spec.id,sc.s.sec+' / '+sc.s.main,'scenario',after??dm?.joints.get(spec.id),row.choice,spec.goals,!!dm));
    }
    run.done++;progress?.(run.done,run.total);await new Promise(r=>setTimeout(r,0));
   }
   row.ok=!!row.plan&&row.trials.every(t=>t.ok);
   if(row.ok){row.score={kg:0,bolts:0,plates:0,weldLength:0};for(const t of row.trials){const n=t.counts!;row.score.kg+=n.kg;row.score.bolts+=n.bolts;row.score.plates+=n.plates;row.score.weldLength+=n.weldLength}}
   else delete row.plan;
  }catch(e){row.reason=(e as Error).message;const outstanding=spec.targets.length+spec.scenarios.length-row.trials.length;run.done+=outstanding;progress?.(run.done,run.total)}
  run.rows.push(row);await new Promise(r=>setTimeout(r,0));
 }
 if(signal?.aborted){run.reason='הבדיקה הופסקה';return run;}
 run.complete=true;rankArchitect(run.rows);return run;
}
/** No implicit overwrite of locks or authored placement. Explicit user replacement
 * required for other targets; locked inputs and place parameters may never drift. */
export function replacementIssues(p:Project,m:Model,run:ArchitectRun,row:ArchitectRow,allowReplacement:boolean):string[]{
 const problems:string[]=[];
 if(!run.complete||run.base!==p||sourceOf(m)!==p||!row.ok||!row.plan||!canCommitBatch(row.plan,p)||!run.rows.includes(row))return ['התוצאה חלקית, חסומה או ישנה'];
 for(const id of run.targets){
  const j=m.joints.get(id),old=j?.choice,newChoice=row.plan.next.joints[id];if(!newChoice)continue;
  if(row.choice.type==='custom'&&(Object.values(p.loads[id]??{}).some(v=>v!==undefined)||p.forces?.joints[id]?.length))problems.push(id+': מחבר חופשי עם כוחות; תכן לא מאומת');
  if(row.choice.type==='custom'&&p.fixity[id]!==undefined&&(!old||draftKey(old)!==draftKey(newChoice)))problems.push(id+': קשיחות מפורשת; שינוי מחבר חופשי חסום');
  if(!old)continue;
  const authored=old.coreCuts?.length||old.coreDimensions||old.comps?.length||old.vars?.length||old.constraints?.length||old.featureDrives?.length||old.studio?.model||Object.keys(old.params??{}).length||Object.keys(old.edits??{}).length||Object.keys(old.bolts??{}).length||Object.keys(old.drives??{}).length||Object.keys(old.studio?.drives??{}).length||Object.keys(old.links??{}).length||Object.keys(old.limits??{}).length;
  if(authored&&draftKey(old)!==draftKey(newChoice)&&!allowReplacement)problems.push(id+': קיימת הגדרה ערוכה. נדרש אישור החלפה מפורש.');
  for(const key of old.locked??[])if(old.type!==newChoice.type||!newChoice.locked?.includes(key)||old.params?.[key]!==newChoice.params?.[key])problems.push(id+': מידה נעולה '+key);
  for(const [key,d] of Object.entries({...old.drives,...old.studio?.drives}))if(d.locked&&(old.type!==newChoice.type||JSON.stringify((newChoice.studio?.drives??newChoice.drives??{})[key])!==JSON.stringify(d)))problems.push(id+': משוואה נעולה '+key);
  for(const f of old.featureDrives??[])if(f.drive.locked&&!newChoice.featureDrives?.some(q=>featureId(q)===featureId(f)&&JSON.stringify(q)===JSON.stringify(f)))problems.push(id+': רכיב נעול '+f.key);

 }
 return problems;
}
export function selectPlan(p:Project,m:Model,r:ArchitectRun,row:ArchitectRow,allowReplacement:boolean){const errors=replacementIssues(p,m,r,row,allowReplacement);if(errors.length)fail(errors.join('; '));return row.plan!}
