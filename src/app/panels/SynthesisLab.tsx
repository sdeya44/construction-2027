import {ProfileControl} from '../ui/kit';
import {draftResult,type DraftContext} from '../connection-session';
import {useEffect,useRef,useState} from 'react';
import type {JointState} from '../../connect/engine';
import type {ConnChoice} from '../../model/types';
import {PLACE} from '../../connect/design';
import {isStudio} from '../../connect/studio';
import {featureSymbol,plateSize,featureId} from '../../connect/recipe';
import {tryProfile,catalogNames} from '../../profiles/library';
import {uid} from '../../core/ids';
import {canCommitBatch} from '../batch';
import {ask,probeConnector,type Form} from '../connector';
import {get,commit,toast,useStore} from '../store';
import {searchConnections,searchCount,planSynthesisApply,measuredScope,snapshotPlates,targetId,type Adjustment,type Target,type Goal,type Scenario,type SearchSpec,type SearchResult,type Trial,type PlateView,type Progress} from '../synthesis';

export type Option={target:Target;label:string;value:number;original?:string;step?:number;min?:number;max?:number};
export const num=(n?:number)=>n===undefined||!Number.isFinite(n)?'–':new Intl.NumberFormat('en-US',{maximumFractionDigits:2,useGrouping:false}).format(n);
const key=(o:Option)=>targetId(o.target);
const field=(k:string)=>({width:'רוחב מקומי X',height:'גובה מקומי Y',t:'עובי',holes:'מספר קדחים',edgeMin:'מרחק מרכז קדח לשפה (מינימום)',clearMin:'מרווח משפת הקדח לשפת הפלטה',pitchMin:'מרחק מרכזים מינימלי',grossArea:'שטח ברוטו',grossKg:'משקל ברוטו'} as Record<string,string>)[k]??k;
export const scenarioName=(s:Scenario)=>s.sec+(s.main?' / '+s.main:'');
export function options(j:JointState,c:ConnChoice,form?:Form):Option[]{
 const out:Option[]=[],cad=isStudio(c.type);
 if(cad){for(const d of form?.params??[]){if(!c.studio?.drives?.[d.k]?.locked)out.push({target:{kind:'cad',key:d.k},label:d.l,value:d.v,original:c.studio?.drives?.[d.k]?String(c.studio.drives[d.k]!.expr):undefined,min:d.min,max:d.max,step:d.choices?2:5});}}
 else for(const d of j.type?.params??[]){
  if(!['mm','int','bolt'].includes(d.kind)||PLACE.includes(d.key)||c.locked?.includes(d.key)||c.links?.[d.key]||c.drives?.[d.key]?.locked||typeof j.params[d.key]!=='number')continue;
  out.push({target:{kind:'parameter',key:d.key},label:d.label,value:j.params[d.key] as number,original:c.drives?.[d.key]?String(c.drives[d.key]!.expr):undefined,min:d.min,max:d.max,step:d.kind==='int'?1:d.kind==='bolt'?2:d.step??5});
 }
 let scope:Record<string,number>={};try{scope=measuredScope(j,c)}catch{}
 for(const v of c.vars??[]){const n=scope[v.name];if(Number.isFinite(n))out.push({target:{kind:'var',key:v.name},label:v.label||v.name,value:n!,original:String(v.expr),step:5});}
 for(const p of j.plates)for(const f of ['width','height'] as const){
  const old=c.featureDrives?.find(x=>featureId(x)==='plate:'+p.key+':'+f),edit=c.edits?.[p.key];
  if(old?.drive.locked||edit&&(edit.corners||edit.chamfer||f==='width'&&edit.addW||f==='height'&&edit.addH))continue;
  out.push({target:{kind:'feature',key:p.key,field:f},label:p.desc+' · '+field(f),value:plateSize(p)[f],original:old?String(old.drive.expr):undefined,min:10,max:6000,step:5});
 }
 return out;
}
function newAdjustment(o:Option):Adjustment{
 const step=o.step??5,v=o.value;
 // An existing profile-driven expression remains the default, with only an explicit additive search variable.
 if(o.original!==undefined&&!Number.isFinite(Number(o.original)))return {target:o.target,pattern:'('+o.original+')+?',min:-step*2,max:step*2,step};
 return{target:o.target,pattern:'?',min:Math.max(o.min??-10000,v-step*2),max:Math.min(o.max??10000,v+step*2),step};
}
export function profileOptions(p:string){
 const f=tryProfile(p)?.family;
 return [...new Set([p,...catalogNames().find(g=>g.family===f)?.names??[]])];
}
export const makeGoal=(left=''):Goal=>({id:uid('goal'),label:'',left,relation:'>=',right:'',tolerance:0.1});
export function Metrics({j,c}: {j:JointState;c:ConnChoice}){
 const result:{key:string;label:string;value:number}[]=[];
 let scope:Record<string,number>={};try{scope=measuredScope(j,c)}catch{}
 const add=(k:string,label:string)=>{if(Number.isFinite(scope[k]))result.push({key:k,label,value:scope[k]!});};
 for(const p of j.plates)for(const k of ['width','height','t','holes','edgeMin','clearMin','pitchMin','grossKg'])add(featureSymbol('plate',p.key,k),p.desc+' · '+field(k));
 for(const [k,label]of Object.entries({'sec.h':'גובה המחובר','sec.b':'רוחב המחובר','main.h':'גובה הנושא','main.b':'רוחב הנושא','joint.angle':'זווית','plate.grossKg':'כל הפלטות · משקל ברוטו','plate.count':'כמות פלטות','bolt.count':'כמות ברגים ועוגנים','weld.count':'כמות ריתוכים'}))add(k,label);
 for(const k of Object.keys(scope).filter(x=>x.startsWith('p.')))add(k,j.type?.params.find(d=>'p.'+d.key===k)?.label??k);
 return result;
}
export function NumberBox({value,label,onChange,step=1}:{value:number;label:string;onChange:(x:number)=>void;step?:number}){
 return <label>{label}<input aria-label={label} type="number" dir="ltr" step={step} value={Number.isFinite(value)?value:''} onChange={e=>onChange(e.target.valueAsNumber)}/></label>;
}
export function PlateDrawing({plate}:{plate:PlateView}){
 const {contour,holes}=plate,xs=contour.map(p=>p[0]),ys=contour.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),span=Math.max(maxX-minX,maxY-minY,1),pad=span*0.18,fs=span*0.055;
 if(!contour.length)return null;
 return <svg className="sl-plate-svg" role="img" aria-label={'מתאר הפלטה '+plate.desc+' וקדחים'} viewBox={`${minX-pad} ${-maxY-pad} ${maxX-minX+2*pad} ${maxY-minY+2*pad}`}>
  <g stroke="#9bb2c4" strokeDasharray="4 4" strokeWidth={span/400}><line x1={minX-pad} x2={maxX+pad} y1="0" y2="0"/><line x1="0" x2="0" y1={-maxY-pad} y2={-minY+pad}/></g>
  <polygon points={contour.map(([x,y])=>x+','+(-y)).join(' ')} fill="#d9e8f5" stroke="#225e92" strokeWidth={span/240}/>
  {holes.map((h,i)=><g key={i}><circle cx={h.x} cy={-h.y} r={h.d/2} fill="white" stroke="#225e92" strokeWidth={span/350}/><path d={`M${h.x-h.d*.7} ${-h.y}h${h.d*1.4}M${h.x} ${-h.y-h.d*.7}v${h.d*1.4}`} stroke="#51758f" strokeWidth={span/550}/></g>)}
  <g fill="#215b8b" stroke="#215b8b" strokeWidth={span/420}>
   <line x1={minX} y1={-minY+pad*.46} x2={maxX} y2={-minY+pad*.46}/><line x1={minX} y1={-minY+pad*.32} x2={minX} y2={-minY+pad*.60}/><line x1={maxX} y1={-minY+pad*.32} x2={maxX} y2={-minY+pad*.60}/>
   <line x1={maxX+pad*.5} y1={-maxY} x2={maxX+pad*.5} y2={-minY}/><line x1={maxX+pad*.36} y1={-maxY} x2={maxX+pad*.64} y2={-maxY}/><line x1={maxX+pad*.36} y1={-minY} x2={maxX+pad*.64} y2={-minY}/>
  </g>
  <g fill="#174e7b" fontSize={fs} fontFamily="Arial" textAnchor="middle"><text x={(minX+maxX)/2} y={-minY+pad*.32}>{num(plate.width)}</text><text transform={`translate(${maxX+pad*.72} ${-(minY+maxY)/2}) rotate(-90)`}>{num(plate.height)}</text></g>
 </svg>;
}
export function TrialDetail({trial}:{trial:Trial}){
 const [pk,setPk]=useState('');const plate=trial.plates.find(p=>p.key===pk)??trial.plates[0];
 return <div className="sl-trial-detail">
  {trial.problems.length>0&&<div className="sl-error">{trial.problems.map((p,i)=><div key={i}>{p}</div>)}<small>הגאומטריה נחסמה לפני מדידת הדרישות.</small></div>}
  {!!trial.checks.length&&<div className="sl-rule-results"><h4>ראיות ומרווחים</h4>{trial.checks.map(c=><div key={c.id} className={'sl-evidence '+(c.ok?'pass':'fail')}><span className="sl-status">{c.ok?'✓':'×'}</span><div><b>{c.label}</b>{c.actual===undefined?<small>{c.detail??'לא נמדד'}</small>:<><div className="sl-compare" dir="ltr"><strong>{num(c.actual)}</strong><span>{c.relation}</span><strong>{num(c.required)}</strong></div><small>מרווח לדרישה: <bdi>{num(c.margin)}</bdi></small></>}</div></div>)}</div>}
  {plate&&<div className="sl-plate"><div className="sl-section-head"><h4>מתאר פלטה אמיתי</h4><select aria-label="בחר פלטה בתוצאה" value={plate.key} onChange={e=>setPk(e.target.value)}>{trial.plates.map(p=><option key={p.key} value={p.key}>{p.desc}</option>)}</select></div><PlateDrawing plate={plate}/><div className="sl-plate-measures"><span>עובי <b>{num(plate.t)} mm</b></span><span>שפה <b>{num(plate.edgeMin)} mm</b></span><span>פסיעה <b>{num(plate.pitchMin)} mm</b></span><span>ברוטו <b>{num(plate.grossKg)} kg</b></span></div></div>}
 </div>;
}
function exportReport(result:SearchResult){
 const payload={format:'kayan-geometry-search/1',project:result.base.id,joint:result.id,scope:'Geometry-only, finite search, no design approval',spec:result.spec,tested:result.tested,total:result.total,complete:result.complete,winner:result.winner,rows:result.rows};
 const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='KAYAN-geometry-search.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function SynthesisLab({j,c,form,onClose,embedded}:{j:JointState;c:ConnChoice;form?:Form;onClose:()=>void;embedded?:DraftContext}){
 // Freeze the model used to open the lab; no live inputs mixed into search.
 const [base]=useState(()=>embedded??get()),[joint]=useState(()=>j),[definition]=useState(()=>structuredClone(c)),[opts]=useState(()=>options(j,c,form)),[metrics]=useState(()=>Metrics({j,c})),[beforePlates]=useState(()=>snapshotPlates(j)),current=useStore(s=>s.p),busy=useStore(s=>s.busy);
 const currentScenario:Scenario={sec:joint.site.sec.profile,main:joint.site.main?.profile??''},cad=isStudio(definition.type);
 const initial=opts.find(o=>o.target.kind==='parameter'&&o.target.key==='m')??opts[0];
 const [adjustments,setAdjustments]=useState<Adjustment[]>(initial?[newAdjustment(initial)]:[]),[goals,setGoals]=useState<Goal[]>([makeGoal(metrics[0]?.key)]),[scenarios,setScenarios]=useState<Scenario[]>([currentScenario]),[objective,setObjective]=useState<SearchSpec['objective']>('sum'),[result,setResult]=useState<SearchResult|null>(null),[progress,setProgress]=useState<Progress|null>(null),[error,setError]=useState(''),[running,setRunning]=useState(false),[applying,setApplying]=useState(false),[selected,setSelected]=useState<number|null>(null),[scenarioIndex,setScenarioIndex]=useState(0),[feasibleOnly,setFeasibleOnly]=useState(false);
 const ref=useRef<HTMLDialogElement>(null),abort=useRef<AbortController|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;if(!embedded)ref.current?.showModal();return()=>{alive.current=false;abort.current?.abort();if(ref.current?.open)ref.current.close()}},[]);
 const stale=current!==(embedded?.origin??base.p),disabled=running||applying||stale, spec:SearchSpec={adjustments,goals,scenarios,objective};
 let counts:{candidates:number;total:number}|undefined,why='';try{counts=searchCount(definition,spec)}catch(e){why=(e as Error).message}
 const invalidate=()=>{setResult(null);setSelected(null);setProgress(null);setError('');};
 const changeA=(i:number,v:Partial<Adjustment>)=>{setAdjustments(a=>a.map((q,k)=>k===i?{...q,...v}:q));invalidate();};
 const changeG=(i:number,v:Partial<Goal>)=>{setGoals(a=>a.map((g,k)=>k===i?{...g,...v}:g));invalidate();};
 const close=()=>{abort.current?.abort();onClose()};
 const choose=(n:number)=>{setSelected(n);setScenarioIndex(0)};
 const demo=()=>{
  const m=opts.find(o=>o.target.kind==='parameter'&&o.target.key==='m'),g=opts.find(o=>o.target.kind==='parameter'&&o.target.key==='g'),pl=joint.plates.find(p=>p.key==='bp');
  if(!m||!g||!pl)return;
  const larger=profileOptions(currentScenario.sec).find(p=>p==='HEB400')??currentScenario.sec;
  setAdjustments([{target:m.target,pattern:'?',min:60,max:100,step:20},{target:g.target,pattern:'r5(sec.b*0.75+?)',min:-20,max:20,step:20}]);
  setGoals([{...makeGoal(featureSymbol('plate','bp','width')),label:'רוחב כולל לפי חתך',right:'sec.h+160'},{...makeGoal(featureSymbol('plate','bp','edgeMin')),label:'מרחק מרכז קדח לשפה',right:'50'},{...makeGoal(featureSymbol('plate','bp','pitchMin')),label:'מרחק בין קדחים',right:'sec.b*0.75'}]);
  setScenarios([currentScenario,...(larger!==currentScenario.sec?[{...currentScenario,sec:larger}]:[])]);setObjective('sum');invalidate();
 };
 const run=async()=>{
  if(!counts||disabled)return;invalidate();setRunning(true);
  const ctrl=new AbortController();abort.current=ctrl;
  try{
   if(cad&&!(await probeConnector()))throw Error('שירות CAD אינו מחובר. הפעל את OPEN-CAD.bat.');
   const r=await searchConnections(base.p,base.m,joint.id,definition,spec,cad?ask:undefined,ctrl.signal,p=>{if(alive.current)setProgress(p)});
   if(!alive.current)return;
   setResult(r);setSelected(r.winner??r.rows.slice().sort((a,b)=>a.failures-b.failures||a.id-b.id)[0]?.id??null);
  }catch(e){if(alive.current)setError((e as Error).message)}finally{if(alive.current)setRunning(false);}
 };
 const apply=async()=>{
  if(!result||selected===null||disabled||busy)return;
  setApplying(true);setError('');const ctrl=new AbortController();abort.current=ctrl;
  try{const s=embedded??get(),plan=await planSynthesisApply(result,selected,s.p,s.m,cad?ask:undefined,ctrl.signal);
   const now=get();if(!alive.current||ctrl.signal.aborted)return;
   if(now.busy||now.failed||now.p!==(embedded?.origin??s.p)||!canCommitBatch(plan,s.p)){setError(plan.blockers.join(' · ')||'הפרויקט אינו תואם לתוצאה');return;}
   if(embedded){embedded.accept(draftResult(plan,s.p,joint.id));onClose();return;}commit(()=>plan.next);toast('החלופה הוחלה עם כל דרישות הגאומטריה. נדרשת בדיקה הנדסית.',false,true);onClose();
  }catch(e){if(alive.current)setError((e as Error).message)}finally{if(alive.current)setApplying(false)}
 };
 const candidate=result?.rows.find(r=>r.id===selected),trial=candidate?.trials[scenarioIndex],pass=result?.rows.filter(r=>r.ok).length??0,sorted=result?.rows.slice().sort((a,b)=>Number(b.ok)-Number(a.ok)||(a.ok&&b.ok?a.score!-b.score!:a.failures-b.failures)||a.id-b.id)??[];
 const winner=result?.rows.find(r=>r.id===result.winner),ties=winner?result!.rows.filter(r=>r.ok&&Math.abs(r.score!-winner.score!)<1e-8).length:0;
 const brief=result?.complete&&pass===0?goals.map(g=>({g,n:result.rows.filter(r=>r.trials.some(t=>t.checks.some(q=>q.id===g.id&&!q.ok))).length})).sort((a,b)=>b.n-a.n):[];
 return <dialog open={embedded?true:undefined} data-embedded={embedded?true:undefined} role={embedded?"region":undefined} ref={ref} className="sl-dialog" aria-label="מעבדת מחברים חכמה" onCancel={e=>{e.preventDefault();close()}}>
  <header className="sl-header"><div><div className="sl-title"><h2>התאמת מידות</h2><span>חיפוש בתחום מוגדר</span></div><p>{definition.label??joint.type?.name} · <bdi>{scenarioName(currentScenario)}</bdi></p></div><div className="sl-header-actions">{definition.type==='base4'&&currentScenario.sec==='HEB300'&&<button className="sl-outline" disabled={disabled} onClick={demo}>טען דוגמת עבודה</button>}<button className="sl-close" onClick={close} title="סגור ובטל" aria-label="סגור מעבדה">×</button></div></header>
  {stale&&<div className="sl-error">הפרויקט השתנה מאז פתיחת המעבדה. סגור ופתח שוב לפני בדיקה או החלה.</div>}
  <div className="sl-main">
   <aside className="sl-config">
    <fieldset disabled={disabled}>
     <section><div className="sl-section-head"><h3>מידות שמותר לשנות</h3><button type="button" className="sl-outline" disabled={adjustments.length>=3||!opts.some(o=>!adjustments.some(a=>targetId(a.target)===key(o)))} onClick={()=>{const o=opts.find(o=>!adjustments.some(a=>key(o)===targetId(a.target)));if(o){setAdjustments(a=>[...a,newAdjustment(o)]);invalidate()}}}>+ מידה</button></div>
      {adjustments.map((a,i)=>{const opt=opts.find(o=>key(o)===targetId(a.target));return <div className="sl-adjust" key={i}><div className="sl-line"><select aria-label={'מידה לחיפוש '+(i+1)} value={targetId(a.target)} onChange={e=>{const o=opts.find(o=>key(o)===e.target.value);if(o)changeA(i,newAdjustment(o))}}>{opts.map(o=><option key={key(o)} value={key(o)} disabled={adjustments.some((q,k)=>k!==i&&targetId(q.target)===key(o))}>{o.label} · {o.target.key}</option>)}</select><button className="sl-icon" aria-label={'הסר מידה '+(i+1)} onClick={()=>{setAdjustments(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button></div><small>קיים: <bdi>{opt?.original??num(opt?.value)}</bdi></small>
       <label><span>משוואת הנעה (הסימן ? הוא ערך החיפוש)</span><input aria-label={'משוואת חיפוש '+(i+1)} dir="ltr" value={a.pattern} onChange={e=>changeA(i,{pattern:e.target.value})}/></label><div className="sl-range"><NumberBox label={'מינימום '+(i+1)} value={a.min} onChange={min=>changeA(i,{min})}/><NumberBox label={'מקסימום '+(i+1)} value={a.max} onChange={max=>changeA(i,{max})}/><NumberBox label={'צעד '+(i+1)} value={a.step} onChange={step=>changeA(i,{step})}/></div></div>})}
      {!opts.length&&<p className="sl-muted">אין מידות פתוחות לחיפוש. טען פרט או פתח עריכה.</p>}
     </section>
     <section><div className="sl-section-head"><h3>דרישות שחייבות להתקיים</h3><button className="sl-outline" disabled={goals.length>=8} onClick={()=>{setGoals(a=>[...a,makeGoal(metrics[0]?.key)]);invalidate()}}>+ דרישה</button></div>
      {!!definition.constraints?.length&&<div className="sl-existing"><b>{definition.constraints.length} אילוצים קיימים נשמרים ונבדקים</b>{definition.constraints.map(x=><small key={x.id}>{x.label} · <bdi>{x.expr}</bdi></small>)}</div>}
      {goals.map((g,i)=><div className="sl-goal" key={g.id}><div className="sl-line"><input aria-label={'שם דרישה '+(i+1)} placeholder="שם הדרישה" value={g.label} onChange={e=>changeG(i,{label:e.target.value})}/><button className="sl-icon" aria-label={'הסר דרישה '+(i+1)} onClick={()=>{setGoals(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button></div>
       <select aria-label={'מדד דרישה '+(i+1)} value={metrics.some(m=>m.key===g.left)?g.left:'custom'} onChange={e=>changeG(i,{left:e.target.value==='custom'?'':e.target.value})}>{metrics.map(m=><option key={m.key} value={m.key}>{m.label} ({num(m.value)})</option>)}<option value="custom">ביטוי מותאם</option></select>
       <div className="sl-goal-expr" dir="ltr"><input aria-label={'ביטוי נמדד '+(i+1)} value={g.left} onChange={e=>changeG(i,{left:e.target.value})} title={g.left}/><select aria-label={'יחס '+(i+1)} value={g.relation} onChange={e=>changeG(i,{relation:e.target.value as Goal['relation']})}><option value=">=">≥</option><option value="<=">≤</option><option value="=">≈</option></select><input aria-label={'יעד דרישה '+(i+1)} placeholder="sec.h+50" value={g.right} list="sl-sources" onChange={e=>changeG(i,{right:e.target.value})}/></div>{g.relation==='='&&<NumberBox value={g.tolerance} label={'טולרנס '+(i+1)} step={0.1} onChange={tolerance=>changeG(i,{tolerance})}/>}
      </div>)}
      <datalist id="sl-sources">{metrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</datalist>
     </section>
     <section><div className="sl-section-head"><h3>תרחישי התאמה</h3><button className="sl-outline" disabled={scenarios.length>=5} onClick={()=>{setScenarios(a=>[...a,{...currentScenario}]);invalidate()}}>+ חתך</button></div>
      {scenarios.map((s,i)=><div className="sl-scenario" key={i}><span>{i===0?'הצומת הנוכחי':'תרחיש '+(i+1)}</span><ProfileControl label={'חתך מחובר '+(i+1)} disabled={i===0} value={s.sec} onChange={pickedProfile=>{setScenarios(a=>a.map((q,k)=>k===i?{...q,sec:pickedProfile}:q));invalidate()}} only={profileOptions(currentScenario.sec)}/>{currentScenario.main&&<ProfileControl label={'חתך נושא '+(i+1)} disabled={i===0} value={s.main} onChange={pickedProfile=>{setScenarios(a=>a.map((q,k)=>k===i?{...q,main:pickedProfile}:q));invalidate()}} only={profileOptions(currentScenario.main)}/>}{i>0&&<button className="sl-icon" aria-label={'הסר תרחיש '+(i+1)} onClick={()=>{setScenarios(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button>}</div>)}
     </section>
     <section><h3>יעד דירוג</h3><select aria-label="יעד דירוג" value={objective} onChange={e=>{setObjective(e.target.value as SearchSpec['objective']);invalidate()}}><option value="sum">מינימום משקל פלטות מצטבר</option><option value="max">מינימום משקל בתרחיש הכבד ביותר</option></select><small>משקל ברוטו לפני קדחים (צפיפות 7,850 ק״ג/מ״ק).</small></section>
    </fieldset>
   </aside>
   <main className="sl-results">
    <div className="sl-summary"><div><small>חלופות בטווח</small><b>{counts?.candidates??'–'}</b></div><div><small>בניות גאומטריה</small><b>{progress?progress.done+' / '+progress.total:counts?.total??'–'}</b></div><div><small>עומדות בכל הדרישות</small><b className="sl-good">{running?progress?.feasible??0:result?pass:'–'}</b></div></div>
    {running&&<div className="sl-progress" role="status"><progress value={progress?.done??0} max={progress?.total??counts?.total??1}/><span>בונה ובודק חלופות בפועל…</span></div>}
    {error&&<div role="alert" className="sl-error">{error}</div>}
    {!result&&!running&&<div className="sl-empty"><div><h3>מגדירים כוונה. מקבלים חלופות.</h3><p>כל שילוב של ערכים ייבנה מחדש. הדרישות נבדקות על המתארים, הקדחים והמידות שנוצרו, בכל חתך שבחרת.</p><p>אפשר לקשור את המשתנה לגאומטריה, למשל <code dir="ltr">r5(sec.b*0.75+?)</code>. הנוסחה נשמרת לאחר הבחירה.</p></div>{beforePlates[0]&&<div className="sl-plate"><h4>הגאומטריה הנוכחית</h4><PlateDrawing plate={beforePlates[0]}/><div className="sl-plate-measures"><span>עובי <b>{num(beforePlates[0].t)} mm</b></span><span>שפה <b>{num(beforePlates[0].edgeMin)} mm</b></span><span>ברוטו <b>{num(beforePlates[0].grossKg)} kg</b></span></div></div>}</div>}
    {result&&<>
     <div className={'sl-result-head '+(result.winner?'pass':'fail')}><div><h3>{!result.complete?'חיפוש הופסק, לא ניתן להחיל':result.winner?'נמצאה חלופה מועדפת':'לא נמצאה חלופה מתאימה בטווח'}</h3><p>{result.winner?'הדירוג מתייחס רק לרשת שנבדקה ולכל הדרישות שהוגדרו.'+(ties>1?' '+ties+' חלופות חולקות יעד זהה; מוצגת הראשונה.':''):result.complete?'ייתכן שטווח אחר או שינוי דרישה מפורש יאפשר פתרון. אין הוכחה שמחבר אינו אפשרי.':'אפשר לבחון את הממצאים החלקיים בלבד.'}</p></div><button className="sl-outline" onClick={()=>exportReport(result)}>ייצא ראיות JSON</button></div>
     {!!brief.length&&<div className="sl-conflicts"><b>דרישות שנכשלו בחלופות מדידות</b>{brief.map(({g,n})=><div key={g.id}><span>{g.label}</span><bdi>{n}/{result.rows.length}</bdi></div>)}<small>כשבנייה חסומה לפני מדידה, הדרישה אינה נספרת כאן.</small></div>}
     <div className="sl-table-top"><h3>השוואת חלופות</h3><label><input type="checkbox" checked={feasibleOnly} onChange={e=>setFeasibleOnly(e.target.checked)}/> הצג מתאימות בלבד</label></div>
     <div className="sl-table-wrap"><table className="sl-table"><thead><tr><th>חלופה</th>{adjustments.map(a=><th key={targetId(a.target)}>{a.target.key} {a.target.kind==='feature'?a.target.field:''}<small title={a.pattern}>{a.pattern==='?'?'ערך':'ערך ?'}</small></th>)}{result.spec.scenarios.map(s=><th key={scenarioName(s)}>{scenarioName(s)}</th>)}<th>יעד kg</th></tr></thead><tbody>{sorted.filter(r=>!feasibleOnly||r.ok).map(r=><tr key={r.id} className={selected===r.id?'selected':''} onClick={()=>choose(r.id)}><td><button className="sl-row-button" aria-pressed={selected===r.id} aria-label={'בחר חלופה '+r.id} onClick={()=>choose(r.id)}>{result.winner===r.id?'★ ':''}{r.id}</button></td>{r.values.map((v,i)=><td key={i}><bdi>{num(v)}</bdi></td>)}{r.trials.map((t,i)=><td key={i}><span className={'sl-cell '+(t.ok?'pass':'fail')}>{t.ok?'✓ '+num(t.grossKg):t.problems.length?'חסם':'× '+t.checks.filter(q=>!q.ok).length}</span></td>)}<td><bdi>{num(r.score)}</bdi></td></tr>)}</tbody></table></div>
     {candidate&&<section className="sl-inspect"><div className="sl-section-head"><div><h3>חלופה {candidate.id}{candidate.id===result.winner?' · מועדפת':''}</h3><small>{candidate.ok?'עומדת בדרישות הגאומטריה בכל התרחישים':'יש חסמים או דרישות שלא התקיימו'}</small></div><div className="sl-scenario-pills">{candidate.trials.map((t,i)=><button key={i} className={scenarioIndex===i?'selected':''} onClick={()=>setScenarioIndex(i)}>{scenarioName(t.scenario)} {t.ok?'✓':'×'}</button>)}</div></div>{trial&&<TrialDetail trial={trial}/>}<details><summary>הגדרת הפרט שתישמר</summary>{result.spec.adjustments.map((a,i)=><div key={targetId(a.target)} className="sl-saved"><bdi>{a.target.key}</bdi><code dir="ltr">{a.pattern.replaceAll('?',`(${candidate.values[i]})`)}</code></div>)}</details></section>}
    </>}
   </main>
  </div>
  <footer className="sl-footer"><div><span className="sl-safety">גאומטריה בלבד · חיפוש סופי · ללא אישור חוזק או ייצור</span>{!counts&&!result&&<small>{why}</small>}{result?.complete&&candidate?.ok&&<small>ההחלה תיבדק שוב בפרויקט המקורי כולל עומסים. רק בחירה מאומתת תישמר.</small>}</div><div className="sl-footer-actions">{running?<button className="sl-outline" onClick={()=>abort.current?.abort()}>עצור חיפוש</button>:<button className="sl-primary" disabled={!counts||disabled||busy||!opts.length} onClick={()=>void run()}>בדוק וחפש חלופות</button>}{result&&<button className="sl-primary" disabled={disabled||busy||!result.complete||!candidate?.ok} onClick={()=>void apply()}>{applying?'בודק…':embedded?'קבל לטיוטה':applying?'בודק במודל המלא…':'החל חלופה נבחרת'}</button>}</div></footer>
 </dialog>;
}
