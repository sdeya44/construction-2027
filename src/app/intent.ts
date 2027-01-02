/** Intent compiler: bounded, offline, explainable, with no template selection.
 * An unsupported clause is rejected rather than guessed. Dimensions are user
 * inputs / proposed demonstration values; no resistance sizing. */
import type {ConnChoice,GeometryConstraint,GeometryRef,JointComp,JointVar,Project,Val} from '../model/types';
import {derive,type JointState,type Model} from '../connect/engine';
import {faceJoint} from '../connect/conntype';
import {auditIntent,intentDomain,type IntentAudit} from '../connect/intent-audit';
import {featureMetrics,featureSymbol,constraintResults,recipeScope} from '../connect/recipe';
import {relationSymbol} from '../connect/geometry-relations';
import {fitSymbol} from '../connect/end-fits';
import {holeD,BOLT_SIZES} from '../connect/builder';
import {add,scale,sub,len} from '../core/vec';
import {sourceOf} from '../core/source';
import {aroundJoint} from '../connect/design';
import {planBatch} from './batch';
import {snapshotPlates,type PlateView} from './synthesis';
import {tryProfile} from '../profiles/library';

export type Layout='web1'|'web2'|'end';
export type Structure='web'|'web1'|'web2'|'end'|'auto';
export interface IntentSpec {structure:Structure;stiff:'yes'|'no'|'auto';thickness:number[];rows:number[];pitch:number[];diameter:number;edge:number;gap:number;throat:number;minBolts:number;maxMass?:number}
export interface IntentScenario {sec:string;main:string;angle:number}
export interface IntentCandidate {id:string;layout:Layout;stiff:boolean;t:number;rows:number;pitch:number;choice:ConnChoice}
export interface IntentTrial {scenario:IntentScenario;ok:boolean;issues:string[];plates:PlateView[];audit?:IntentAudit;mass?:number;bolts?:number;weldLength?:number;rules?:ReturnType<typeof constraintResults>;resolved?:Record<string,number>;bounds?:{name:string;value:number;slack:number;active:boolean}[]}
export interface IntentRow {candidate:IntentCandidate;trials:IntentTrial[];ok:boolean;pareto:boolean;score?:{mass:number;bolts:number;parts:number;weldLength:number}}
export interface IntentRun {base:Project;id:string;spec:IntentSpec;scenarios:IntentScenario[];rows:IntentRow[];complete:boolean;done:number;total:number}
export const structureNames:Record<Structure,string>={web:'פלטות גוף: בודדת או זוג',web1:'פלטת גוף אחת',web2:'זוג פלטות גוף סימטריות',end:'פלטת קצה',auto:'השווה גוף וקצה'};
export const DEMO_INTENT='זוג פלטות גוף; צלעות חיזוק להשוואה; עובי 8,10; שורות 2,3; פסיעה 55,65; ברגים M16; מרחק שפה 30; מרווח קצה 15; גרון ריתוך 4; לפחות 2 ברגים';
const fail=(s:string):never=>{throw Error(s)};
const finite=(n:number)=>Number.isFinite(n);
const list=(s:string)=>s.split(/\s*,\s*/).map(Number);
const intRange=(value:number,min:number,max:number)=>Number.isInteger(value)&&value>=min&&value<=max;
const numRange=(value:number,min:number,max:number)=>finite(value)&&value>=min&&value<=max;
const unique=(v:number[])=>new Set(v).size===v.length;
/** Strict clause grammar, Hebrew/English. Every clause is recognized once. */
export function parseIntent(text:string):IntentSpec{
 if(!text.trim()||text.length>1000)fail('הזנה נדרשת (עד 1000 תווים)');
 const s:Partial<IntentSpec>={};const set=<K extends keyof IntentSpec>(key:K,val:IntentSpec[K])=>{if(s[key]!==undefined)fail('דרישה כפולה או סותרת: '+key);s[key]=val};
 for(const original of text.split(/[;\n]+/)){
  const q=original.trim().replace(/[״"]/g,'').replace(/\s+/g,' ').toLowerCase();if(!q)continue;
  let m:RegExpExecArray|null;
  if(/^(זוג פלטות גוף( סימטריות)?|שתי פלטות גוף( סימטריות)?|double web plates)$/.test(q))set('structure','web2');
  else if(/^(פלטת גוף אחת|פלטת גוף יחידה|single web plate)$/.test(q))set('structure','web1');
  else if(/^(פלטות גוף להשוואה|compare web plates)$/.test(q))set('structure','web');
  else if(/^(פלטת קצה|end plate)$/.test(q))set('structure','end');
  else if(/^(השווה גוף וקצה|compare web and end)$/.test(q))set('structure','auto');
  else if(/^(עם צלעות חיזוק|with stiffeners)$/.test(q))set('stiff','yes');
  else if(/^(ללא צלעות חיזוק|without stiffeners)$/.test(q))set('stiff','no');
  else if(/^(צלעות חיזוק להשוואה|compare stiffeners)$/.test(q))set('stiff','auto');
  else if(m=/^(?:עובי|thickness)\s+(\d+(?:\s*,\s*\d+)*)$/.exec(q))set('thickness',list(m[1]!));
  else if(m=/^(?:שורות|rows)\s+(\d+(?:\s*,\s*\d+)*)$/.exec(q))set('rows',list(m[1]!));
  else if(m=/^(?:פסיעה|pitch)\s+(\d+(?:\s*,\s*\d+)*)$/.exec(q))set('pitch',list(m[1]!));
  else if(m=/^(?:ברגים|bolts)\s+m(\d+)$/.exec(q))set('diameter',Number(m[1]));
  else if(m=/^(?:מרחק שפה|edge)\s+(\d+(?:\.\d+)?)$/.exec(q))set('edge',Number(m[1]));
  else if(m=/^(?:מרווח קצה|gap)\s+(\d+(?:\.\d+)?)$/.exec(q))set('gap',Number(m[1]));
  else if(m=/^(?:גרון ריתוך|throat)\s+(\d+(?:\.\d+)?)$/.exec(q))set('throat',Number(m[1]));
  else if(m=/^(?:לפחות (\d+) ברגים|min bolts (\d+))$/.exec(q))set('minBolts',Number(m[1]??m[2]));
  else if(m=/^(?:מסה מרבית|mass max)\s+(\d+(?:\.\d+)?)$/.exec(q))set('maxMass',Number(m[1]));
  else fail('דרישה שאינה נתמכת, לא בוצעה הנחה: '+original.trim());
 }
 const missing=['structure','stiff','thickness','rows','pitch','diameter','edge','gap','throat','minBolts'].filter(k=>s[k as keyof IntentSpec]===undefined);
 if(missing.length)fail('חסרות דרישות מפורשות: '+missing.join(', '));
 validateIntent(s as IntentSpec);return s as IntentSpec;
}
export function serializeIntent(s:IntentSpec):string{
 const structure:Record<Structure,string>={web:'פלטות גוף להשוואה',web1:'פלטת גוף אחת',web2:'זוג פלטות גוף',end:'פלטת קצה',auto:'השווה גוף וקצה'};
 return [structure[s.structure],s.stiff==='auto'?'צלעות חיזוק להשוואה':s.stiff==='yes'?'עם צלעות חיזוק':'ללא צלעות חיזוק','עובי '+s.thickness.join(','),'שורות '+s.rows.join(','),'פסיעה '+s.pitch.join(','),'ברגים M'+s.diameter,'מרחק שפה '+s.edge,'מרווח קצה '+s.gap,'גרון ריתוך '+s.throat,'לפחות '+s.minBolts+' ברגים',...(s.maxMass!==undefined?['מסה מרבית '+s.maxMass]:[])].join('; ');
}
export function validateIntent(s:IntentSpec){
 if(!Object.hasOwn(structureNames,s.structure)||!['yes','no','auto'].includes(s.stiff))fail('טופולוגיה לא נתמכת');
 for(const [arr,min,max] of [[s.thickness,6,30],[s.rows,2,6],[s.pitch,20,150]] as const)if(!arr?.length||arr.length>4||!unique(arr)||arr.some(n=>!intRange(n,min,max)))fail('טווח חיפוש לא תקין (1–4 ערכים שלמים לכל משתנה)');
 if(!BOLT_SIZES.includes(s.diameter)||s.diameter>24||!numRange(s.edge,holeD(s.diameter)/2+1,100)||s.pitch.some(p=>p<holeD(s.diameter))||!numRange(s.gap,5,80)||!numRange(s.throat,3,15)||!intRange(s.minBolts,1,24)||s.maxMass!==undefined&&!numRange(s.maxMass,0.1,500))fail('דרישות גאומטריות מחוץ לתחום');
}
const v=(name:string,label:string,expr:Val):JointVar=>({name,label,expr});
const rule=(id:string,label:string,expr:Val):GeometryConstraint=>({id:'in_'+id,label,expr});
const relation=(id:string,label:string,a:GeometryRef,b:GeometryRef,drive?:string):GeometryConstraint=>({id:'in_'+id,label,expr:relationSymbol('in_'+id,drive?'mounted':undefined),relation:{a,b,type:'coincident',offset:0,linearTol:.1,angleTol:.1,...drive?{drive,motion:'mounted'}:{}}});
const surface=(key:string,signature?:string):GeometryRef=>({kind:'surface',key,...signature?{signature}:{}});
const layouts=(s:IntentSpec):Layout[]=>s.structure==='auto'?['web1','web2','end']:s.structure==='web'?['web1','web2']:[s.structure];
export const candidateCount=(s:IntentSpec)=>layouts(s).length*(s.stiff==='auto'?2:1)*s.thickness.length*s.rows.length*s.pitch.length;
/** Compose interface modules; all dimensions survive as a dependency graph.
 * Layout equations use exact joint.angle, not the rounded display angle. */
export function compileIntent(s:IntentSpec,layout:Layout,stiff:boolean,t:number,n:number,p:number):IntentCandidate{
 validateIntent(s);if(!layouts(s).includes(layout)||!s.thickness.includes(t)||!s.rows.includes(n)||!s.pitch.includes(p)||s.stiff!=='auto'&&stiff!==(s.stiff==='yes'))fail('חלופה מחוץ לכוונה המאושרת');
 const id=[layout,stiff?'S':'N',t,n,p].join('-'),vars:JointVar[]=[v('tp','עובי נבחר',t),v('nr','כמות שורות נבחרת',n),v('ps','פסיעה נבחרת',p),v('er','מרחק מרכז קדח מהשפה',s.edge),v('aw','גרון ריתוך מוצע',s.throat),v('alpha','שיפוע בפועל','joint.angle')],comps:JointComp[]=[],rules:GeometryConstraint[]=[
  rule('domain','תחום ייחוס למחבר','intent.domain==1'),rule('path','רצף חיבור מתועד','intent.connected==1'),rule('stack','שכבות ואחיזה נמדדות','intent.stackOk==1'),rule('holes','התאמת כל קדחי הפלטות','intent.holes==1'),rule('root','מגע קצה פלטת גוף בפאה סופית','intent.root==1'),rule('weld','בעלות רשומות ריתוך','intent.weldOwners==1'),rule('cut','מישור חיתוך בבעלות המחבר','intent.cutPlane==1'),rule('gap','מרווח חיתוך בפועל','abs(intent.cutGap-gap)<=0.1'),rule('minB','כמות ברגים מזערית','bolt.count>='+s.minBolts),rule('throat','גרון ריתוך אינו עבה מהפלטה','aw<=tp'),rule('weldAmin','גרון ריתוך בפועל · מינימום','intent.aMin==aw'),rule('weldAmax','גרון ריתוך בפועל · מקסימום','intent.aMax==aw'),rule('diamMin','קוטר ברגים בפועל · מינימום','intent.dMin==d'),rule('diamMax','קוטר ברגים בפועל · מקסימום','intent.dMax==d')];
 if(s.maxMass!==undefined)rules.push(rule('mass','מסה גולמית מרבית לכל תרחיש','plate.grossKg<='+s.maxMass));
 const bolt=(id:string,name:string,on:string,x:Val,y:Val,nx:Val,ny:Val,px:Val,py:Val)=>comps.push({id,name,k:'bolts',on,x,y,nx,ny,px,py,d:'d',loc:'site'});
 const edges=(key:string)=>{rules.push(rule(key+'_edge','מרחק מרכז קדח לשפה · '+key,featureSymbol('plate',key,'edgeMin')+'>=er-0.00001'),rule(key+'_pitch','פסיעה בפועל · '+key,featureSymbol('plate',key,'pitchMin')+'>=ps-0.00001'))};
 const group=(id:string,count:number,owners:string[])=>{
  rules.push(rule(id+'_quantity','כמות '+id,'intent.'+id+'.count=='+count),rule(id+'_layers','שכבות '+id,'intent.'+id+'.layers=='+(count*owners.length)));
  for(const owner of owners)rules.push(rule(id+'_'+owner,'בעלות '+owner+' · '+id,'intent.'+id+'.own_'+owner+'=='+count));
 };
 let nb=0,np=0;
 if(layout==='web1'||layout==='web2'){
  // Solve the two coupled lower bounds for the bolt station. Clearance to
  // inclined end cut is measured normal to host, not along member axis.
  vars.push(v('halfH','חצי מעטפת קבוצת הקדחים','(nr-1)*ps/2+er'),v('cornerBound','תחנת בורג פנימי לפי חיתוך','(gap+er+((nr-1)*ps/2)*abs(sin(alpha)))/cos(alpha)'),v('rootBound','תחנה לפי מרחק משפת השורש','(er+((nr-1)*ps/2)*abs(sin(alpha)))/cos(alpha)'),v('station','תחנת קבוצת ברגים','max(cornerBound,rootBound)'),v('reach','קצה פלטה לאורך הקורה','station+er'));
  const plate=(id:string,y:Val)=>comps.push({id,k:'plate',name:id==='IW1'?'פלטת גוף א׳':'פלטת גוף ב׳',on:'main.near',mode:'stand',shape:'free',x:0,y,w:'2*halfH/cos(alpha)',h:'reach+halfH*abs(sin(alpha))',t:'tp',rot:0,a:'aw',pts:[['-halfH/cos(alpha)',0],['halfH/cos(alpha)',0],['reach*sin(alpha)+halfH*cos(alpha)','reach*cos(alpha)-halfH*sin(alpha)'],['reach*sin(alpha)-halfH*cos(alpha)','reach*cos(alpha)+halfH*sin(alpha)']]});
  plate('IW1','tw/2+tp/2');if(layout==='web2')plate('IW2','-tw/2-tp/2');
  bolt('IB','קבוצת ברגים בציר גוף','sec.a','station',0,1,'nr',0,'ps');nb=n;np=layout==='web2'?2:1;
  group('IB',n,['sec','IW1',...(layout==='web2'?['IW2']:[])]);edges('IW1');if(layout==='web2')edges('IW2');
  rules.push(rule('web_clear','מעטפת בין רדיוסי האגפים','2*halfH<=h-2*tf-2*r'),rule('web_cut','מרחק מרכזי ברגים ממישור חיתוך בפועל','intent.webCutClear>=er-0.00001'));if(layout==='web2')rules.push(rule('symmetry','סימטריה פיזית של זוג הפלטות','intent.symmetry==1'));
  // Visible semantic relation: group origin sits on actual beam height mid-plane.
  rules.push(relation('center','מרכז קבוצת ברגים על ציר גובה הקורה',{kind:'framePoint',key:'IB'},{kind:'profileMid',key:'sec.v',signature:'I'},'IB'));
  // A planar root must stay on the actual host; audited above including extent.
 }else{
  // Equal row pitch is a minimum. Two outer rows and optional inner rows.
  // When end-plate contact is requested, cut is exactly plate thickness.
  rules.push(rule('contactGap','פלטת קצה חייבת למלא בדיוק את מרווח החיתוך','abs(tp-gap)<=0.000001'),rule('endContact','התאמת פלטת קצה בפועל לפאת העמוד','intent.endContact==1'));
  vars.push(v('eh','גובה הקורה על מישור הקצה','h/cos(alpha)'),v('outer','מרווח טור חיצוני מעבר לאגף','max(er,ps)'),v('gage','מרחק בין הטורים','max(ps,mtw+2*mr+2.5*d,tw+2*r+2.5*d)'),v('epw','רוחב פלטה','max(b,gage+2*er)'),v('eph','גובה פלטה','eh+2*(outer+er)+(nr-2)*ps'));
  comps.push({id:'IE',k:'plate',name:'פלטת קצה',on:'sec.end',mode:'flat',shape:'rect',x:0,y:0,w:'eph',h:'epw',t:'tp',rot:0,a:'aw'});
  bolt('IEB','ברגי קצה חיצוניים','IE+',0,0,2,2,'eh+2*outer+(nr-2)*ps','gage');group('IEB',4,['main','IE']);nb=4;np=1;
  if(n>2){bolt('IEI','ברגי קצה פנימיים','IE+',0,0,'nr-2',2,'ps','gage');group('IEI',2*(n-2),['main','IE']);nb+=2*(n-2);rules.push(rule('inner','שורות פנימיות בתחום הגוף','(nr-3)*ps+2*er<=(h-2*tf-2*r)/cos(alpha)'))}
  edges('IE');rules.push(rule('end_width','רוחב פלטת קצה בתוך אגף העמוד','epw<=mb'));
 }
 if(stiff){for(const [i,x] of [['1','h/(2*cos(alpha))'],['2','-h/(2*cos(alpha))']] as const)comps.push({id:'IS'+i,name:'זוג צלעות '+i,k:'stiff',on:'main',x,t:'tp',a:'aw',sides:'both'});np+=4}
 rules.push(rule('plate_count','מספר פלטות מחויב','plate.count=='+np),rule('bolt_count','מספר ברגים מחויב','bolt.count=='+nb));
 // Fixed user gap for web; end plate explicitly declares contact gap = tp.
 const endFit={id:'IntentCut',owner:'sec' as const,source:surface('main.near','I|הנושא: אגף בצד החיבור'),offset:'gap'};
 // actual signature is bound below, on selected joint, before evaluating.
 const choice:ConnChoice={type:'custom',label:'INTENT · '+structureNames[layout]+' · '+t+'/'+n+'/'+p+(stiff?' + צלעות':''),params:{gap:s.gap,d:s.diameter,square:false},vars,comps,constraints:[...rules,{id:endFit.id,label:'חיתוך קצה מקושר לפאת הנושא',expr:fitSymbol(endFit.id)}],endFits:[endFit]};
 return{id,layout,stiff,t,rows:n,pitch:p,choice};
}
export const actualScenario=(j:JointState):IntentScenario=>({sec:j.site.sec.profile,main:j.site.main?.profile??'',angle:faceJoint(j.site).slope});
function secSig(j:JointState){return tryProfile(j.site.sec.profile)!.family}
function bindChoice(c:IntentCandidate,j:JointState){
 const q=structuredClone(c),sig=secSig(j),msig=tryProfile(j.site.main!.profile)!.family;
 // Profile family changes explicitly rebind only if I/H domain remains valid.
 for(const r of q.choice.constraints??[])if(r.relation?.b.kind==='profileMid')r.relation.b.signature=sig;
 q.choice.endFits![0]!.source=surface('main.near',msig+'|הנושא: אגף בצד החיבור');
 return q;
}
export function intentLocal(p:Project,m:Model,id:string,s:IntentScenario){
 const j=m.joints.get(id)!;if(!j||!tryProfile(s.sec)||!tryProfile(s.main)||!numRange(s.angle,-30,30))fail('תרחיש לא תקין');
 const base=aroundJoint({...p,loads:{},forces:null},j),fj=faceJoint(j.site),r=s.angle*Math.PI/180;
 const dir=add(scale(fj.ax.X,Math.cos(r)),scale(fj.ax.Y,Math.sin(r))),sameAngle=Math.abs(s.angle-fj.slope)<1e-8;
 const q:Project={...base,loads:{},forces:null,joints:{...base.joints},elements:base.elements.map(e=>{
  if(e.id===j.site.sec.id){const L=len(sub(e.b,e.a)),pivot=j.site.end==='a'?e.a:e.b,other=add(pivot,scale(dir,L));return {...e,profile:s.sec,...sameAngle?{}:j.site.end==='a'?{b:other}:{a:other}}}
  return e.id===j.site.main?.id?{...e,profile:s.main}:e;
 })};
 delete q.joints[id];const mm=derive(q),after=mm.joints.get(id);
 if(!after||after.site.sec.id!==j.site.sec.id||after.site.main?.id!==j.site.main?.id||after.site.sec.profile!==s.sec||after.site.main?.profile!==s.main||Math.abs(faceJoint(after.site).slope-s.angle)>1e-5)fail('לא זוהה אותו צומת לאחר שינוי חתך או שיפוע');
 const why=intentDomain(after!.site);if(why)fail(why);
 return{p:q,m:mm,j:after!};
}
function trial(local:ReturnType<typeof intentLocal>,id:string,scenario:IntentScenario,c:IntentCandidate):IntentTrial{
 const out:IntentTrial={scenario,ok:false,issues:[],plates:[]};
 try{
  // Capture failed geometry as well: it is never loaded as a passing candidate.
  const next={...local.p,joints:{...local.p.joints,[id]:c.choice}},j=derive(next,true).joints.get(id);
  if(!j?.b||j.type?.key!=='custom'||j.tuned)fail('לא התקבלה בנייה מדויקת');
  const b=j!.b!,audit=auditIntent(b),r=constraintResults(b,j!.params,c.choice);
  out.audit=audit;out.rules=r;const scope=recipeScope(j!.site,j!.params,c.choice);out.resolved=Object.fromEntries((c.choice.vars??[]).filter(q=>Number.isFinite(scope[q.name])).map(q=>[q.name,scope[q.name]!]));
  if(c.layout!=='end'&&['cornerBound','rootBound','station'].every(k=>Number.isFinite(scope[k])))out.bounds=['cornerBound','rootBound'].map(name=>({name,value:scope[name]!,slack:scope.station!-scope[name]!,active:Math.abs(scope.station!-scope[name]!)<1e-7}));
  out.plates=snapshotPlates(j!);out.mass=featureMetrics(b,c.choice)['plate.grossKg'];out.bolts=b.bolts.length;out.weldLength=b.welds.reduce((s,w)=>s+w.length,0);
  out.issues=[...new Set([...audit.issues,...r.filter(x=>!x.ok).map(x=>x.label+': '+x.detail),...Object.values(b.compErrors),...j!.problems,...(j!.error?[j!.error]:[])])];
  if(!out.issues.length){const plan=planBatch(local.p,local.m,[id],c.choice);out.issues.push(...plan.blockers)}
  out.ok=out.issues.length===0&&finite(out.mass!);
 }catch(e){out.issues.push((e as Error).message)}
 return out;
}
export async function runIntent(p:Project,m:Model,id:string,s0:IntentSpec,sc0:IntentScenario[],signal?:AbortSignal,progress?:(done:number,total:number)=>void):Promise<IntentRun>{
 if(sourceOf(m)!==p)fail('מודל לא עדכני');
 const j=m.joints.get(id);if(!j)fail('צומת חסר');const why=intentDomain(j!.site);if(why)fail(why);
 const s=structuredClone(s0),scenarios=structuredClone(sc0);validateIntent(s);
 const actual=actualScenario(j!);
 if(!scenarios.length||scenarios.length>5||!scenarios.some(q=>q.sec===actual.sec&&q.main===actual.main&&Math.abs(q.angle-actual.angle)<1e-6)||new Set(scenarios.map(x=>JSON.stringify(x))).size!==scenarios.length)fail('נדרשים 1–5 תרחישים ייחודיים ובכללם הצומת הנוכחי');
 const total=candidateCount(s)*scenarios.length;if(total>192)fail('מגבלת 192 הערכות; צמצם חלופות או תרחישים');
 const local=scenarios.map(q=>{try{return{q,local:intentLocal(p,m,id,q)}}catch(e){return{q,error:(e as Error).message}}});
 const result:IntentRun={base:p,id,spec:s,scenarios,rows:[],complete:false,done:0,total};
 for(const layout of layouts(s))for(const stiff of s.stiff==='auto'?[false,true]:[s.stiff==='yes'])for(const t of s.thickness)for(const n of s.rows)for(const pitch of s.pitch){
  if(signal?.aborted)return result;
  const candidate=bindChoice(compileIntent(s,layout,stiff,t,n,pitch),j!),row:IntentRow={candidate,trials:[],ok:false,pareto:false};
  for(const a of local){
   if(signal?.aborted)return result;
   // All trials use the same saved definition, no re-binding or refitting.
   row.trials.push(a.local?trial(a.local,id,a.q,candidate):{scenario:a.q,ok:false,issues:[a.error??'תרחיש חסום'],plates:[]});
   result.done++;progress?.(result.done,total);await new Promise(r=>setTimeout(r,0));
  }
  row.ok=row.trials.every(x=>x.ok);
  if(row.ok)row.score={mass:row.trials.reduce((a,x)=>a+x.mass!,0),bolts:row.trials.reduce((a,x)=>a+x.bolts!,0),parts:row.trials.reduce((a,x)=>a+x.plates.length,0),weldLength:row.trials.reduce((a,x)=>a+x.weldLength!,0)};
  result.rows.push(row);
 }
 if(signal?.aborted)return result;
 const keys=['mass','bolts','parts','weldLength'] as const;
 for(const r of result.rows)r.pareto=!!r.score&&!result.rows.some(q=>q!==r&&q.score&&keys.every(k=>q.score![k]<=r.score![k]+1e-8)&&keys.some(k=>q.score![k]<r.score![k]-1e-8));
 result.complete=true;return result;
}
export function acceptedIntent(r:IntentRun,id:string,p:Project,m:Model):ConnChoice{
 if(!r.complete||r.base!==p||sourceOf(m)!==p)fail('תוצאה חלקית או ישנה');
 const row=r.rows.find(q=>q.candidate.id===id&&q.ok);if(!row)fail('החלופה לא עברה בכל התרחישים');
 const j=m.joints.get(r.id);if(!j||intentDomain(j.site))fail('הצומת אינו מתאים');
 if(Object.values(p.loads[r.id]??{}).some(v=>v!==undefined)||p.forces?.joints[r.id]?.length||p.fixity[r.id]!==undefined)fail('לצומת הוגדרו כוחות או קשיחות. עריכת החלופה אינה אישור החלפה.');
 const plan=planBatch(p,m,[r.id],row!.candidate.choice);if(plan.blockers.length)fail(plan.blockers.join('; '));
 const built=derive(plan.next).joints.get(r.id);if(!built?.b||built.tuned||auditIntent(built.b).issues.length)fail('אימות חוזר במודל המלא נכשל');
 return structuredClone(row!.candidate.choice);
}
