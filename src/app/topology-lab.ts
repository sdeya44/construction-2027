/** Compose new editable custom definitions from interface primitives.
 * Does not use TEMPLATES or catalogue connection IDs. Finite grammar limited
 * to orthogonal upright I-section beam to I-column flange. Geometry-only. */
import type {ConnChoice,CompPlate,CompBolts,JointComp,JointVar,GeometryConstraint,Project,Val} from '../model/types';
import {derive,type Model,type JointState} from '../connect/engine';
import {featureSymbol,featureMetrics} from '../connect/recipe';
import {topologyDomain,auditTopology,type TopologyAudit} from '../connect/topology-audit';
import {holeD,BOLT_SIZES} from '../connect/builder';
import {planBatch, type BatchPlan} from './batch';
import {localScenario,snapshotPlates,type Scenario,type PlateView} from './synthesis';
import {sourceOf} from '../core/source';

export const BRANCHES=[
 {key:'web1',name:'פלטת גוף יחידה',detail:'פלטה אחת מרותכת לעמוד, ברגים בגוף הקורה'},
 {key:'web2',name:'זוג פלטות גוף',detail:'שתי פלטות מרותכות לעמוד, ברגים עוברים בשתי הפלטות ובגוף'},
 {key:'web-seat',name:'גוף + מדף',detail:'פלטת גוף ומדף תחתון נפרד עם קבוצת ברגים משלו'},
 {key:'end',name:'פלטת קצה',detail:'פלטה מרותכת לקצה הקורה, מוברגת לאגף העמוד'},
 {key:'end-stiff',name:'פלטת קצה + צלעות',detail:'פלטת קצה וזוג צלעות חיזוק בכל מפלס באגפי העמוד'}
] as const;
export type Branch=typeof BRANCHES[number]['key'];
export interface TopologySpec {branches:Branch[];thicknesses:number[];rows:number[];diameter:number;edge:number;pitch:number;gap:number;minBolts:number;maxPlates:number;maxKg:number;scenarios:Scenario[]}
export interface Blueprint {id:string;branch:Branch;thickness:number;rows:number;choice:ConnChoice;groups:{key:string;plies:string[];count:number}[]}
export interface TopologyTrial {scenario:Scenario;ok:boolean;problems:string[];plates:PlateView[];audit?:TopologyAudit;mass?:number;bolts?:number;weldLength?:number;welds?:number;report?:string}
export interface TopologyRow {blueprint:Blueprint;trials:TopologyTrial[];ok:boolean;pareto:boolean;score?:{mass:number;bolts:number;parts:number;weldLength:number}}
export interface TopologyResult {base:Project;id:string;spec:TopologySpec;rows:TopologyRow[];complete:boolean;done:number;total:number;reason?:string}
const fail=(s:string):never=>{throw Error(s)};
const n=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const unique=<T,>(x:T[])=>new Set(x).size===x.length;
const v=(name:string,label:string,expr:Val):JointVar=>({name,label,expr});
const c=(id:string,label:string,expr:Val):GeometryConstraint=>({id:'gen_'+id,label,expr});
const plate=(id:string,name:string,on:string,mode:CompPlate['mode'],x:Val,y:Val,w:Val,h:Val,t:Val,rot:Val,a:Val):CompPlate=>({id,name,k:'plate',on,mode,shape:'rect',x,y,w,h,t,rot,a});
const bolt=(id:string,name:string,on:string,x:Val,y:Val,nx:Val,ny:Val,px:Val,py:Val):CompBolts=>({id,name,k:'bolts',on,x,y,nx,ny,px,py,d:'d',loc:'site'});
/** Do not replace manually authored definitions or locked dimensions silently. */
export function topologyApplyBlock(p:Project,j:JointState):string|null{
 const q=j.choice;
 if(q&&(q.studio||q.comps?.length||q.vars?.length||q.constraints?.length||q.featureDrives?.length||q.locked?.length||Object.keys(q.drives??{}).length||Object.keys(q.links??{}).length||Object.keys(q.limits??{}).length||Object.keys(q.edits??{}).length||Object.keys(q.bolts??{}).length||Object.keys(q.params??{}).length))return 'הפרט הקיים כולל עריכות או הגדרות מוגנות. אפשר לחקור ולייצא ספרייה, אך לא להחליף אותו אוטומטית.';
 if(Object.values(p.loads[j.id]??{}).some(x=>x!==undefined)||p.forces?.joints[j.id]?.length)return 'לצומת יש כוחות תכן או אנליזה. החלה אוטומטית של טופולוגיה גאומטרית חסומה.';
 if(p.fixity[j.id]!==undefined)return 'לצומת הוגדרה קשיחות; החלפה גאומטרית בלבד חסומה.';
 return topologyDomain(j.site);
}
export function topologyCount(j:JointState,s:TopologySpec){
 const reason=topologyDomain(j.site);if(reason)fail(reason);
 if(!s.branches.length||!unique(s.branches)||s.branches.some(k=>!BRANCHES.some(b=>b.key===k)))fail('בחר משפחות יצירה תקינות');
 if(!s.thicknesses.length||s.thicknesses.length>4||!unique(s.thicknesses)||s.thicknesses.some(t=>!n(t)||!Number.isInteger(t)||t<6||t>30))fail('בחר 1–4 עוביים שלמים, 6–30 מ״מ');
 if(!s.rows.length||s.rows.length>4||!unique(s.rows)||s.rows.some(r=>!Number.isInteger(r)||r<2||r>5))fail('בחר 2–5 שורות (ערכים שלמים)');
 if(!BOLT_SIZES.includes(s.diameter)||s.diameter>24)fail('קוטר בורג לא נתמך');
 if(![s.edge,s.pitch,s.gap,s.minBolts,s.maxPlates,s.maxKg].every(n)||s.edge<1||s.edge>150||s.pitch<1||s.pitch>250||s.gap<5||s.gap>80||!Number.isInteger(s.minBolts)||s.minBolts<1||s.minBolts>40||!Number.isInteger(s.maxPlates)||s.maxPlates<1||s.maxPlates>10||s.maxKg<1||s.maxKg>10000)fail('דרישות מספריות מחוץ לתחום');
 if(s.edge<holeD(s.diameter)/2||s.pitch<holeD(s.diameter))fail('הדרישות אינן מאפשרות פתח קדח בסיסי');
 if(!s.scenarios.length||s.scenarios.length>3||!unique(s.scenarios.map(q=>JSON.stringify([q.sec,q.main])))||!s.scenarios.some(q=>q.sec===j.site.sec.profile&&q.main===j.site.main?.profile))fail('בחר 1–3 תרחישים שונים כולל הצומת הנוכחי');
 const candidates=s.branches.length*s.thicknesses.length*s.rows.length,total=candidates*s.scenarios.length;
 if(total>120)fail('מגבלת 120 בניות. צמצם טווחים או תרחישים.');
 return {candidates,total};
}
export function compose(s:TopologySpec,branch:Branch,t:number,rows:number):Blueprint{
 const id=branch+'-'+t+'-'+rows,comps:JointComp[]=[],groups:Blueprint['groups']=[],vars:JointVar[]=[v('tp','עובי פלטה',t),v('er','מרחק מרכז קדח לשפה',s.edge),v('ps','פסיעה מזערית',s.pitch),v('nr','שורות',rows),v('reach','בליטת פלטת גוף','gap+2*er'),v('ph','גובה קבוצת גוף','(nr-1)*ps+2*er'),v('aw','גרון ריתוך מוצע','max(3,ceil(tp/2))')],constraints:GeometryConstraint[]=[
 c('domain','תחום טופולוגי: קורה אופקית לאגף עמוד','topo.domain==1'),c('path','רצף חיבורים קורה-עמוד','topo.connected==1'),c('orphan','כל הרכיבים מחוברים','topo.noOrphan==1'),c('stack','עקיבת שכבות ואחיזה בכל הברגים','topo.stackOk==1'),c('weld','בעלות ואורך רשומות ריתוך','topo.weldIdsOk==1'),
 c('minB','כמות ברגים מינימלית','bolt.count>='+s.minBolts),c('maxP','כמות פלטות מרבית','plate.count<='+s.maxPlates),c('mass','מסה גולמית מרבית בק״ג','plate.grossKg<='+s.maxKg)];
 const edges=(key:string,pitch=true)=>{
  constraints.push(c(key+'_edge','מרחק קדח לשפה '+key,featureSymbol('plate',key,'edgeMin')+'>=er-0.000001'));
  if(pitch)constraints.push(c(key+'_pitch','פסיעה '+key,featureSymbol('plate',key,'pitchMin')+'>=ps-0.000001'));
 };
 let gap=s.gap;
 if(branch.startsWith('web')){
  const both=branch==='web2';
  comps.push(plate('FW1','פלטת גוף א','main.near','stand',0,'tw/2+tp/2','ph','reach','tp',0,'aw'));
  if(both)comps.push(plate('FW2','פלטת גוף ב','main.near','stand',0,'-tw/2-tp/2','ph','reach','tp',0,'aw'));
  comps.push(bolt('BW','ברגים בגוף','FW1+',0,'gap+er','nr',1,'ps',0));
  groups.push({key:'BW',plies:['sec','FW1',...(both?['FW2']:[])],count:rows});
  edges('FW1');if(both)edges('FW2');
  // Ensure the cut-end plate fits the clear web height without relying on
  // automatic coping or bolt-count reduction.
  constraints.push(c('webH','גובה פלטת גוף בין רדיוסי האגפים','ph<=h-2*tf-2*r'));
  if(branch==='web-seat'){
   vars.push(v('sg','פסיעת ברגי מדף','r5(max(ps,tw+2*r+2*d))'),v('sw','רוחב מדף','min(b,mb)'),v('sl','בליטת מדף','gap+2*er'),v('st','עובי מדף','tp'));
   comps.push(plate('FS','מדף תחתון','main.near','stand','-h/2-st/2',0,'sw','sl','st',90,'aw'),bolt('BS','ברגים במדף','sec.bot','gap+er',0,1,2,0,'sg'));
   groups.push({key:'BS',plies:['sec','FS'],count:2});edges('FS');
   constraints.push(c('seatG','מרווח ברגי מדף בתוך אגף הקורה','sg+2*er<=sw'));
  }
 }else{
  gap=t;vars.push(v('gap','חיתוך קצה לפי עובי','tp'),v('eg','מרחק שורות קצה מהאגף','r5(max(er,2*d))'),v('gage','מרחק בין טורים','r5(max(ps,mtw+2*mr+2.5*d,tw+2*r+2.5*d))'),v('epw','רוחב פלטת קצה','max(b,gage+2*er)'),v('eph','גובה פלטת הקצה','h+2*(eg+er)+(nr-2)*ps'));
  comps.push(plate('EP','פלטת קצה','sec.end','flat',0,0,'eph','epw','tp',0,'aw'));
  // Outer rows above/below the beam; if more rows are requested put an
  // additional centered group in the clear web zone. The bolt trace rejects
  // accidental collisions or extra plies rather than silently removing bolts.
  comps.push(bolt('BE','ברגים חיצוניים','EP+',0,0,2,2,'h+2*eg+(nr-2)*ps','gage'));
  groups.push({key:'BE',plies:['main','EP'],count:4});
  if(rows>2){comps.push(bolt('BI','ברגים פנימיים','EP+',0,0,'nr-2',2,'ps','gage'));groups.push({key:'BI',plies:['main','EP'],count:2*(rows-2)});constraints.push(c('inside','שורות בין אגפי הקורה','(nr-3)*ps+2*er<=h-2*tf-2*r'));}
  edges('EP');
  constraints.push(c('epw','פלטת קצה בתוך אגף העמוד','epw<=mb'));
  if(branch==='end-stiff'){
   comps.push({id:'ST1',name:'צלעות עמוד עליונות',k:'stiff',on:'main',x:'h/2-tf/2',t:'tp',a:'aw',sides:'both'},{id:'ST2',name:'צלעות עמוד תחתונות',k:'stiff',on:'main',x:'-h/2+tf/2',t:'tp',a:'aw',sides:'both'});
  }
 }
 const nPlates=comps.reduce((a,q)=>a+(q.k==='plate'?1:q.k==='stiff'?2:0),0),nBolts=groups.reduce((a,q)=>a+q.count,0);
 // The exact bolt count and plate count remain constraints after regeneration.
 constraints.push(c('shapeP','כמות רכיבים של הטופולוגיה','plate.count=='+nPlates),c('shapeB','כל הברגים של הטופולוגיה','bolt.count=='+nBolts));
 for(const g of groups){
  constraints.push(c(g.key+'_count','כמות ברגים בקבוצה '+g.key,'topo.'+g.key+'.count=='+g.count),c(g.key+'_layers','כמות שכבות בקבוצה '+g.key,'topo.'+g.key+'.layers=='+(g.count*g.plies.length)));
  for(const owner of g.plies)constraints.push(c(g.key+'_'+owner,'בעלות '+owner+' בקבוצה '+g.key,'topo.'+g.key+'.own_'+owner+'=='+g.count));
 }
 return {id,branch,thickness:t,rows,groups,choice:{type:'custom',label:'GEN · '+BRANCHES.find(b=>b.key===branch)!.name+' · '+t+' / '+rows,params:{gap,d:s.diameter,square:false},vars,comps,constraints}};
}
function applyAudit(j:JointState,b:Blueprint):TopologyAudit{
 const initial=j.b?.topologyAudit??(j.b?auditTopology(j.b):fail('אין מודל מורכב'));const a={...initial,problems:[...initial.problems]};
 for(const g of b.groups){
  const list=a.stacks.filter(q=>q.id.slice(j.id.length+1).startsWith(g.key+'.'));
  if(list.length!==g.count||list.some(x=>!x.ok||x.owners.length!==g.plies.length||!g.plies.every(p=>x.owners.includes(p))))a.problems.push('קבוצת '+g.key+': לא הושגה בעלות השכבות המתוכננת');
 }
 return a;
}
function evaluate(p:Project,m:Model,id:string,s:Scenario,b:Blueprint):TopologyTrial{
 const out:TopologyTrial={scenario:s,ok:false,problems:[],plates:[]};
 try{
  const local=localScenario(p,m,id,s),j0=local.m.joints.get(id)!;const domain=topologyDomain(j0.site);if(domain)fail(domain);
  const plan=planBatch(local.p,local.m,[id],b.choice);
  if(plan.blockers.length){out.problems=plan.blockers;return out;}
  const j=derive(plan.next).joints.get(id);
  if(!j?.b||j.tuned||j.type?.key!=='custom')fail('הפרט לא נבנה כפי שהוגדר');
  const built=j!,a=applyAudit(built,b),scope=featureMetrics(built.b!);
  out.audit=a;out.plates=snapshotPlates(built);out.mass=scope['plate.grossKg'];out.bolts=built.b!.bolts.length;out.welds=built.b!.welds.length;out.weldLength=built.b!.welds.reduce((x,w)=>x+w.length,0);out.report=built.report?.status??'none';
  out.problems=[...a.problems];out.ok=out.problems.length===0&&n(out.mass);
 }catch(e){out.problems.push((e as Error).message);}
 return out;
}
const objectives=['mass','bolts','parts','weldLength'] as const;
export function markPareto(rows:TopologyRow[]){
 for(const r of rows){r.pareto=!!r.ok&&!!r.score&&!rows.some(q=>q!==r&&q.ok&&q.score&&objectives.every(k=>q.score![k]<=r.score![k]+1e-8)&&objectives.some(k=>q.score![k]<r.score![k]-1e-8));}
}
export async function synthesizeTopology(p:Project,m:Model,id:string,input:TopologySpec,signal?:AbortSignal,progress?:(done:number,total:number)=>void):Promise<TopologyResult>{
 if(sourceOf(m)!==p)fail('מודל לא עדכני');const j=m.joints.get(id);if(!j)fail('צומת לא נמצא');
 const s=structuredClone(input),counts=topologyCount(j!,s),r:TopologyResult={base:p,id,spec:s,rows:[],complete:false,done:0,total:counts.total};
 for(const branch of s.branches)for(const t of s.thicknesses)for(const k of s.rows){
  if(signal?.aborted){r.reason='החיפוש הופסק, לא ניתן להחיל תוצאות חלקיות';return r;}
  const blueprint=compose(s,branch,t,k),row:TopologyRow={blueprint,trials:[],ok:false,pareto:false};
  for(const scenario of s.scenarios){
   if(signal?.aborted){r.reason='החיפוש הופסק';return r;}
   row.trials.push(evaluate(p,m,id,scenario,blueprint));r.done++;progress?.(r.done,r.total);await new Promise(q=>setTimeout(q,0));
  }
  row.ok=row.trials.every(q=>q.ok);if(row.ok)row.score={mass:row.trials.reduce((a,q)=>a+q.mass!,0),bolts:row.trials.reduce((a,q)=>a+q.bolts!,0),parts:row.trials.reduce((a,q)=>a+q.plates.length,0),weldLength:row.trials.reduce((a,q)=>a+q.weldLength!,0)};
  r.rows.push(row);
 }
 if(signal?.aborted){r.reason='החיפוש הופסק';return r;}
 r.complete=true;markPareto(r.rows);return r;
}
export function planTopologyApply(r:TopologyResult,key:string,p:Project,m:Model):BatchPlan{
 if(r.base!==p||sourceOf(m)!==p||!r.complete)fail('תוצאה ישנה או לא שלמה');
 const j=m.joints.get(r.id);if(!j)fail('צומת חסר');
 const why=topologyApplyBlock(p,j!);if(why)fail(why);
 const row=r.rows.find(a=>a.blueprint.id===key&&a.ok);if(!row)fail('חלופה חסומה');
 const plan=planBatch(p,m,[r.id],row!.blueprint.choice);if(plan.blockers.length)return plan;
 const j2=derive(plan.next).joints.get(r.id);
 if(!j2?.b||j2.tuned)return {...plan,next:p,blockers:['לא התקבלה בנייה מדויקת מחדש']};
 const a=applyAudit(j2!,row!.blueprint);return a.problems.length?{...plan,next:p,blockers:a.problems}:plan;
}
