import {ProfileControl} from '../ui/kit';
import {draftResult,type DraftContext} from '../connection-session';
import {useEffect,useRef,useState} from 'react';
import type {JointState} from '../../connect/engine';
import type {ConnChoice} from '../../model/types';
import {isStudio} from '../../connect/studio';
import {featureSymbol} from '../../connect/recipe';
import {get,commit,toast,useStore} from '../store';
import {canCommitBatch} from '../batch';
import {ask,probeConnector,type Form} from '../connector';
import {targetId,type Goal,type Scenario} from '../synthesis';
import {REFERENCES,targetSymbol,type Ref} from '../rule-foundry';
import {discoverCoupled,coupledCount,planCoupledApply,type Axis,type CoupledSpec,type CoupledResult,type CoupledProgress} from '../coupled-foundry';
import {num,scenarioName,makeGoal,options,profileOptions,Metrics,NumberBox,TrialDetail,PlateDrawing,type Option} from './SynthesisLab';
import {snapshotPlates} from '../synthesis';

const refNames:Record<Ref,string>={'sec.h':'גובה המחובר','sec.b':'רוחב המחובר','sec.tw':'עובי גוף המחובר','sec.tf':'עובי אגף המחובר','main.h':'גובה הנושא','main.b':'רוחב הנושא','main.tw':'עובי גוף הנושא','main.tf':'עובי אגף הנושא'};
const sk=(s:Scenario)=>JSON.stringify([s.sec,s.main]);
function defaultRange(o?:Option){
 const v=o?.value??100,step=o?.step??5;
 return {min:Math.max(o?.min??-10000,Math.round(v/step)*step-step*3),max:Math.min(o?.max??10000,Math.round(v/step)*step+step*3),step};
}
function defaultGroups(cur:Scenario){
 const more=profileOptions(cur.sec).filter(x=>x!==cur.sec),catalog=profileOptions(cur.sec);
 const idx=catalog.indexOf(cur.sec),ordered=[...catalog.slice(Math.max(0,idx-2),idx),...catalog.slice(idx+1,idx+3),...more];
 const unique=[...new Set(ordered)].filter(x=>x!==cur.sec);
 return {training:[cur,...unique.slice(0,2).map(sec=>({...cur,sec}))],validation:unique.slice(2,3).map(sec=>({...cur,sec}))};
}
function report(r:CoupledResult){
 const data={format:'kayan-coupled-law/1',scope:'Finite geometric coupled search; no structural approval.',project:r.base.id,joint:r.id,spec:r.spec,done:r.done,total:r.total,complete:r.complete,applicable:r.applicable,reason:r.reason,fit:r.fit,samples:r.samples,training:r.training?.rows.map(q=>({values:q.values,trials:q.trials})),replays:r.replays,guards:r.guards,definition:r.choice};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='KAYAN-coupled-laws.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
const vs=(v?:number[])=>v?.map(num).join(' × ')??'–';
function ReplayTable({r,selected,onSelect}:{r:CoupledResult;selected:number;onSelect:(x:number)=>void}){
 return <div className="rf-replays cf-replay"><h3>אימות וקטור המידות לאחר הקפאה</h3><small>המידות מוצגות לפי סדר החוקים מעל הטבלה.</small><div className="rf-replay-scroll"><table><thead><tr><th>חתך</th><th>קבוצה</th><th>תחזית</th><th>נמדד</th><th>תוצאה</th></tr></thead><tbody>{r.replays.map((q,i)=><tr key={sk(q.scenario)} onClick={()=>onSelect(i)} className={selected===i?'selected':''}><td><button aria-label={'בחר אימות '+scenarioName(q.scenario)} type="button" onClick={()=>onSelect(i)}>{scenarioName(q.scenario)}</button></td><td><span className={'rf-tag '+q.phase}>{q.phase==='train'?'למידה':'אימות'}</span></td><td><bdi>{vs(q.predicted)}</bdi></td><td><bdi>{vs(q.measured)}</bdi></td><td className={q.ok?'rf-good':'rf-bad'}>{q.ok?'✓ עבר':'× חסום'}</td></tr>)}</tbody></table></div></div>;
}
function CouplingMap({r,scenario}:{r:CoupledResult;scenario:number}){
 const sample=r.samples[scenario];if(!sample||!r.training)return null;
 const rows=r.training.rows,cols=[...new Set(rows.map(q=>q.values[0]!))],ys=[...new Set(rows.map(q=>q.values[1]!))].sort((a,b)=>b-a),winner=r.fit?.best?.values[scenario];
 return <div className="cf-map"><h3>מפת התאמה מצומדת · {scenarioName(sample.scenario)}</h3><small>עמודות: מידה 1 · שורות: מידה 2. ירוק: צירוף שלם עבר; אדום: חסום. ★ נבחר.</small><div className="rf-matrix-scroll"><table><thead><tr><th>2 / 1</th>{cols.map(x=><th key={x}>{num(x)}</th>)}</tr></thead><tbody>{ys.map(y=><tr key={y}><th>{num(y)}</th>{cols.map(x=>{const valid=sample.cells.filter(c=>c.values[0]===x&&c.values[1]===y),chosen=winner?.[0]===x&&winner?.[1]===y,best=valid.length?Math.min(...valid.map(c=>c.kg)):undefined;return <td key={x} className={(valid.length?'rf-cell-ok':'rf-cell-bad')+(chosen?' cf-chosen':'')}>{chosen?'★ ':''}{valid.length?num(best):'×'}</td>})}</tr>)}</tbody></table></div><small>{r.spec.axes.length===3?'עבור כל זוג מוצגת המסה הנמוכה מבין ערכי המידה השלישית שעברו.':'כל תא מייצג מודל שנבנה עם שתי המידות יחד.'} ערכים בק״ג פלטות ברוטו.</small></div>;
}
function TrainingMatrix({r}:{r:CoupledResult}){
 if(!r.training)return null;
 return <details className="rf-matrix"><summary>כל ראיות הלמידה · {r.training.rows.length} צירופים × {r.spec.training.length} חתכים</summary><div className="rf-matrix-scroll"><table><thead><tr><th>וקטור</th>{r.spec.training.map(q=><th key={sk(q)}>{scenarioName(q)}</th>)}</tr></thead><tbody>{r.training.rows.map(row=><tr key={row.id}><td><bdi>{vs(row.values)}</bdi></td>{r.spec.training.map((q,i)=>{const t=row.trials[i],valid=r.samples[i]?.cells.some(x=>x.row===row.id),best=r.fit?.best?.values[i]?.every((v,k)=>v===row.values[k]);return <td key={sk(q)} className={valid?'rf-cell-ok':'rf-cell-bad'} title={t?.problems.join(' · ')||t?.checks.filter(x=>!x.ok).map(x=>x.label+': '+num(x.margin)).join(' · ')||'מסה גולמית'}>{best?'★ ':''}{valid?num(t?.grossKg):t?'×':'–'}</td>})}</tr>)}</tbody></table></div></details>;
}
export function CoupledFoundry({j,c,form,onClose,embedded}:{j:JointState;c:ConnChoice;form?:Form;onClose:()=>void;embedded?:DraftContext}){
 const [base]=useState(()=>embedded??get()),[joint]=useState(()=>j),[definition]=useState(()=>structuredClone(c)),[opts]=useState(()=>options(j,c,form)),[metrics]=useState(()=>Metrics({j,c})),current=useStore(s=>s.p),busy=useStore(s=>s.busy);
 const cur={sec:joint.site.sec.profile,main:joint.site.main?.profile??''},cad=isStudio(definition.type);
 const first=opts.find(o=>o.target.kind==='feature'&&o.target.field==='width')??opts[0],second=opts.find(o=>o.target.kind==='feature'&&o.target.field==='height')??opts.find(o=>first&&targetId(o.target)!==targetId(first.target)),groups=defaultGroups(cur);
 const axis=(o:Option):Axis=>{const rg=defaultRange(o);return {target:o.target,min:Math.max(o.min??-10000,o.value-rg.step),max:Math.min(o.max??10000,o.value+rg.step),step:rg.step,reference:'auto'}};
 const [axes,setAxes]=useState<Axis[]>(()=>[first,second].flatMap(o=>o?[axis(o)]:[])),[training,setTraining]=useState<Scenario[]>(groups.training),[validation,setValidation]=useState<Scenario[]>(groups.validation),[goals,setGoals]=useState<Goal[]>([makeGoal(first?targetSymbol(first.target):metrics[0]?.key)]),[objective,setObjective]=useState<CoupledSpec['objective']>('sum'),[result,setResult]=useState<CoupledResult|null>(null),[progress,setProgress]=useState<CoupledProgress|null>(null),[error,setError]=useState(''),[running,setRunning]=useState(false),[applying,setApplying]=useState(false),[selected,setSelected]=useState(0),[matrix,setMatrix]=useState(0);
 const dlg=useRef<HTMLDialogElement>(null),ctrl=useRef<AbortController|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;if(!embedded)dlg.current?.showModal();return()=>{alive.current=false;ctrl.current?.abort();if(dlg.current?.open)dlg.current.close()}},[]);
 const stale=current!==(embedded?.origin??base.p),disabled=running||applying||stale,spec:CoupledSpec={axes,goals,training,validation,objective};
 let counts:ReturnType<typeof coupledCount>|undefined,why='';try{counts=coupledCount(definition,spec)}catch(e){why=(e as Error).message}
 const invalidate=()=>{setResult(null);setProgress(null);setError('');setSelected(0);setMatrix(0)};
 const go=(i:number,d:Partial<Goal>)=>{setGoals(a=>a.map((q,k)=>k===i?{...q,...d}:q));invalidate()};
 const editAxis=(i:number,d:Partial<Axis>)=>{setAxes(a=>a.map((q,k)=>k===i?{...q,...d}:q));invalidate()};
 const spare=opts.find(o=>!axes.some(a=>targetId(a.target)===targetId(o.target)));
 const demo=()=>{
  const w=opts.find(o=>o.target.kind==='feature'&&o.target.key==='bp'&&o.target.field==='width'),h=opts.find(o=>o.target.kind==='feature'&&o.target.key==='bp'&&o.target.field==='height');if(!w||!h)return;
  setAxes([{target:w.target,min:400,max:650,step:50,reference:'auto'},{target:h.target,min:300,max:500,step:50,reference:'auto'}]);
  setTraining(['HEB300','HEB200','HEB400'].map(sec=>({...cur,sec})));setValidation(['HEB240','HEB340','HEB450'].map(sec=>({...cur,sec})));
  const x=featureSymbol('plate','bp','width'),y=featureSymbol('plate','bp','height');
  setGoals([{...makeGoal(x),label:'רוחב מינימלי בהדגמה',right:'sec.h+200'},{...makeGoal(y),label:'גובה מינימלי בהדגמה',right:'sec.b+100'},{...makeGoal(x+'*'+y),label:'דרישת שטח משותפת (הדגמה)',right:'(sec.h+200)*(sec.b+150)'}]);setObjective('sum');invalidate();
 };
 const close=()=>{ctrl.current?.abort();onClose()};
 const run=async()=>{
  if(!spec||!counts||disabled)return;invalidate();setRunning(true);const signal=new AbortController();ctrl.current=signal;
  try{
   if(cad&&!(await probeConnector()))throw Error('שירות CAD אינו מחובר. הפעל את OPEN-CAD.bat.');
   const r=await discoverCoupled(base.p,base.m,joint.id,definition,spec,cad?ask:undefined,signal.signal,q=>{if(alive.current)setProgress(q)});
   if(!alive.current)return;setResult(r);const idx=r.replays.findIndex(q=>q.phase==='validation'&&!q.ok);setSelected(idx>=0?idx:Math.max(0,r.replays.findIndex(q=>q.phase==='validation')));
  }catch(e){if(alive.current)setError((e as Error).message)}finally{if(alive.current)setRunning(false)}
 };
 const apply=async()=>{
  if(!result?.applicable||disabled||busy)return;setApplying(true);setError('');const signal=new AbortController();ctrl.current=signal;
  try{const s=embedded??get(),plan=await planCoupledApply(result,s.p,s.m,cad?ask:undefined,signal.signal),now=get();
   if(!alive.current||signal.signal.aborted)return;
   if(now.busy||now.failed||now.p!==(embedded?.origin??s.p)||!canCommitBatch(plan,s.p)){setError(plan.blockers.join(' · ')||'הפרויקט השתנה');return;}
   if(embedded){embedded.accept(draftResult(plan,s.p,joint.id));onClose();return;}commit(()=>plan.next);toast('מערכת החוקים, הדרישות ושומרי התחום נשמרו. נדרשת בדיקה הנדסית.',false,true);onClose();
  }catch(e){if(alive.current)setError((e as Error).message)}finally{if(alive.current)setApplying(false)}
 };
 const used=new Set([...training,...validation].map(sk));
 function addScenario(phase:'train'|'validation'){
  const set=phase==='train'?setTraining:setValidation,secList=profileOptions(cur.sec),mainList=cur.main?profileOptions(cur.main):[''];
  const next=secList.flatMap(sec=>mainList.map(main=>({sec,main}))).find(q=>!used.has(sk(q)));if(next){set(a=>[...a,next]);invalidate()}
 }
 const scenarioForm=(data:Scenario[],set:(f:(a:Scenario[])=>Scenario[])=>void,phase:'train'|'validation')=><div className="rf-scenarios">
  {data.map((q,i)=><div key={i} className="rf-scenario-row"><span>{phase==='train'&&i===0?'נוכחי':i+1}</span><ProfileControl label={(phase==='train'?'חתך למידה ':'חתך אימות ')+(i+1)} disabled={phase==='train'&&i===0} value={q.sec} onChange={pickedProfile=>{set(a=>a.map((x,k)=>k===i?{...x,sec:pickedProfile}:x));invalidate()}} only={profileOptions(cur.sec)}/>{cur.main&&<ProfileControl label={(phase==='train'?'נושא למידה ':'נושא אימות ')+(i+1)} disabled={phase==='train'&&i===0} value={q.main} onChange={pickedProfile=>{set(a=>a.map((x,k)=>k===i?{...x,main:pickedProfile}:x));invalidate()}} only={profileOptions(cur.main)}/>}{!(phase==='train'&&i===0)&&<button className="sl-icon" aria-label={'הסר '+phase+' '+(i+1)} onClick={()=>{set(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button>}</div>)}
 </div>;
 const winner=result?.fit?.best,constant=result?.fit?.constant,improvement=winner&&constant&&constant.score>0?100*(constant.score-winner.score)/constant.score:undefined,active=result?.replays[selected],before= snapshotPlates(joint)[0];
 const verified=result?.replays.filter(q=>q.phase==='validation'&&q.ok).length??0;
 return <dialog open={embedded?true:undefined} data-embedded={embedded?true:undefined} role={embedded?"region":undefined} ref={dlg} aria-label="גילוי מערכת חוקים" className="sl-dialog rf-dialog cf-dialog" onCancel={e=>{e.preventDefault();close()}}>
  <header className="sl-header"><div><div className="sl-title"><h2>משוואות למספר מידות</h2><span>למידה משותפת</span></div><p>{joint.type?.name} · <bdi>{scenarioName(cur)}</bdi></p></div><div className="sl-header-actions">{definition.type==='base4'&&cur.sec==='HEB300'&&opts.some(o=>o.target.kind==='feature'&&o.target.field==='width'&&o.target.key==='bp')&&<button className="sl-outline" disabled={disabled} onClick={demo}>טען הדגמה מצומדת</button>}<button className="sl-close" onClick={close} aria-label="סגור גילוי מערכת">×</button></div></header>
  {stale&&<div className="sl-error">הפרויקט השתנה. פתח את המעבדה מחדש.</div>}
  <div className="sl-main">
   <aside className="sl-config"><fieldset disabled={disabled}>
    <section><div className="sl-section-head"><h3>מידות מצומדות</h3><button className="sl-outline" disabled={axes.length>=3||!spare} onClick={()=>{if(spare){setAxes(a=>[...a,axis(spare)]);invalidate()}}}>+ מידה</button></div>
    {axes.map((a,i)=><div className="cf-axis" key={i}><div className="sl-line"><b>מידה {i+1}</b><button className="sl-icon" aria-label={'הסר מידה '+(i+1)} disabled={axes.length<=2} onClick={()=>{setAxes(q=>q.filter((_,k)=>k!==i));invalidate()}}>×</button></div>
    <select aria-label={'מידה מצומדת '+(i+1)} value={targetId(a.target)} onChange={e=>{const o=opts.find(o=>targetId(o.target)===e.target.value);if(o)editAxis(i,axis(o))}}>{opts.filter(o=>targetId(o.target)===targetId(a.target)||!axes.some(q=>targetId(q.target)===targetId(o.target))).map(o=><option key={targetId(o.target)} value={targetId(o.target)}>{o.label} · {o.target.key}</option>)}</select>
    <div className="sl-range"><NumberBox label={'מינימום '+(i+1)} value={a.min} onChange={min=>editAxis(i,{min})}/><NumberBox label={'מקסימום '+(i+1)} value={a.max} onChange={max=>editAxis(i,{max})}/><NumberBox label={'צעד '+(i+1)} value={a.step} onChange={step=>editAxis(i,{step})}/></div>
    <label>מקור גאומטרי<select aria-label={'מקור '+(i+1)} value={a.reference} onChange={e=>editAxis(i,{reference:e.target.value as Axis['reference']})}><option value="auto">גילוי אוטומטי</option>{REFERENCES.filter(r=>!r.startsWith('main.')||!!cur.main).map(ref=><option key={ref} value={ref}>{refNames[ref]} · {ref}</option>)}</select></label></div>)}
    <small>כל צירוף נבנה יחד, והחוקים מוחלים יחד. רק המידות הנבחרות מוחלפות.</small></section>
    <section><div className="sl-section-head"><h3>דרישות גאומטריות</h3><button className="sl-outline" disabled={goals.length>=8} onClick={()=>{setGoals(a=>[...a,makeGoal(metrics[0]?.key)]);invalidate()}}>+ דרישה</button></div>
     {!!definition.constraints?.length&&<div className="sl-existing">{definition.constraints.length} אילוצים קיימים יישמרו וייבדקו.</div>}
     {goals.map((g,i)=><div className="sl-goal" key={g.id}><div className="sl-line"><input aria-label={'שם דרישת גילוי '+(i+1)} placeholder="שם הדרישה" value={g.label} onChange={e=>go(i,{label:e.target.value})}/><button className="sl-icon" aria-label={'הסר דרישה '+(i+1)} onClick={()=>{setGoals(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button></div>
      <select aria-label={'מדד דרישת גילוי '+(i+1)} value={metrics.some(m=>m.key===g.left)?g.left:'custom'} onChange={e=>go(i,{left:e.target.value==='custom'?'':e.target.value})}>{metrics.map(m=><option key={m.key} value={m.key}>{m.label} ({num(m.value)})</option>)}<option value="custom">ביטוי מותאם</option></select><div className="sl-goal-expr" dir="ltr"><input aria-label={'ביטוי נמדד גילוי '+(i+1)} value={g.left} onChange={e=>go(i,{left:e.target.value})}/><select aria-label={'יחס גילוי '+(i+1)} value={g.relation} onChange={e=>go(i,{relation:e.target.value as Goal['relation']})}><option value=">=">≥</option><option value="<=">≤</option><option value="=">≈</option></select><input aria-label={'יעד גילוי '+(i+1)} value={g.right} placeholder="sec.h+50" list="cf-sources" onChange={e=>go(i,{right:e.target.value})}/></div>{g.relation==='='&&<NumberBox value={g.tolerance} label={'טולרנס גילוי '+(i+1)} step={0.1} onChange={tolerance=>go(i,{tolerance})}/>}</div>)}
      <datalist id="cf-sources">{metrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</datalist>
    </section>
    <section><div className="sl-section-head"><h3><i className="rf-dot train"/> חתכי למידה</h3><button className="sl-outline" disabled={training.length>=5} onClick={()=>addScenario('train')}>+ חתך</button></div>{scenarioForm(training,setTraining,'train')}<small>מהם יילמד החוק בלבד (3–5).</small></section>
    <section><div className="sl-section-head"><h3><i className="rf-dot validation"/> חתכי אימות</h3><button className="sl-outline" disabled={validation.length>=3} onClick={()=>addScenario('validation')}>+ חתך</button></div>{scenarioForm(validation,setValidation,'validation')}<small>לא נכנסים לחיפוש החוק. נבדקים בפועל לאחר הקפאתו (1–3).</small></section>
    <section><h3>יעד דירוג בלמידה</h3><select aria-label="יעד גילוי" value={objective} onChange={e=>{setObjective(e.target.value as CoupledSpec['objective']);invalidate()}}><option value="sum">מינימום משקל פלטות מצטבר</option><option value="max">מינימום משקל בתרחיש הכבד ביותר</option></select><small>משקל ברוטו בלבד, לא תכן חוזק ולא עלות ייצור.</small></section>
   </fieldset></aside>
   <main className="sl-results rf-results">
    <div className="sl-summary"><div><small>בניות בלמידה</small><b>{counts?.training??'–'}</b></div><div><small>ביטויי חוק שנבדקו</small><b>{result?.fit?.tested.toLocaleString('en-US')??'–'}</b></div><div><small>אימותים שעברו</small><b className="sl-good">{result?verified+' / '+result.spec.validation.length:'–'}</b></div></div>
    {running&&<div className="sl-progress" role="status"><progress value={progress?.done??0} max={counts?.total??1}/><span>{progress?.stage==='fit'?'חיפוש מערכת חוקים מצומדת…':progress?.stage==='replay'?'מערכת החוקים הוקפאה, בונה מחדש חתכי בדיקה…':'בונה דוגמאות למידה…'} · {progress?.done??0}/{counts?.total??0}</span></div>}
    {error&&<div className="sl-error" role="alert">{error}</div>}
    {!running&&!result&&<section className="rf-start"><div><h3>גלה מערכת מידות שלמה</h3><p>המעבדה בונה את צירופי המידות, מודדת דרישות משותפות ומגלה חוקים שעובדים יחד. לאחר הבחירה, היא בונה מחדש את חתכי האימות שלא שימשו ללמידה.</p><div className="rf-flow"><div><b>1</b> דוגמאות</div><span>←</span><div><b>2</b> גילוי חוק</div><span>←</span><div><b>3</b> אימות</div></div><small>החיפוש מוכוון ראיות: חוקים אפיניים מעוגלים או קבועים; התאמה ויעד משקל נמדדים בצירוף השלם.</small></div>{before&&<div className="sl-plate"><h4>הפלטה הנוכחית</h4><PlateDrawing plate={before}/></div>}</section>}
    {result&&<>
     <div className={'sl-result-head '+(result.applicable?'pass':'fail')}><div><h3>{result.applicable?'מערכת החוקים עברה אימות גאומטרי':result.complete?'מערכת החוקים לא אושרה':'החיפוש הופסק'}</h3><p>{result.reason??'כל וקטורי הלמידה והאימות נבנו מחדש. ההחלה תיבדק במודל המלא.'}</p></div><button className="sl-outline" onClick={()=>report(result)}>ייצא ראיות</button></div>
     {winner&&<section className="cf-law-panel"><div className="cf-laws">{winner.laws.map((law,i)=><div key={i} className="cf-law"><span>{opts.find(o=>targetId(o.target)===targetId(result.spec.axes[i]!.target))?.label??targetSymbol(result.spec.axes[i]!.target)}</span><bdi className="cf-equation">{law.explain}</bdi><code dir="ltr">{law.expression}</code><small>צעד {result.spec.axes[i]!.step} · {law.reference?refNames[law.reference]:'קבוע'}</small></div>)}</div><div className="rf-formula-score"><small>הפחתת מסה מול וקטור קבוע מיטבי בלמידה</small><strong>{improvement===undefined?'–':num(improvement)+'%'}</strong><span>{constant?'חוקים '+num(winner.score)+' kg · קבוע '+num(constant.score)+' kg':'אין וקטור קבוע משותף תקין'}</span></div></section>}
     {result.fit&&<div className="rf-metrics"><span><b><bdi>{result.fit.signatures.join(' / ')}</bdi></b> חתימות תחזית שונות לפי מידה</span><span><b>{result.fit.branches}</b> הסתעפויות חיבור · <b>{result.fit.pruned}</b> נופו</span><span><b>{num(result.fit.ideal)} kg</b> גבול תחתון נמדד</span><span><b>{result.fit.minCoordinateConflicts}</b> חתכי למידה שבהם המינימום הנפרד אינו צירוף תקין</span></div>}
     <div className="cf-review-grid"><ReplayTable r={result} selected={selected} onSelect={setSelected}/>
     {result.samples.length>0&&<section className="cf-map-section"><label>חתך למפת הצירופים<select aria-label="חתך למפת הצירופים" value={matrix} onChange={e=>setMatrix(+e.target.value)}>{result.samples.map((q,i)=><option value={i} key={sk(q.scenario)}>{scenarioName(q.scenario)}</option>)}</select></label><CouplingMap r={result} scenario={matrix}/></section>}</div>
     {active&&<section className="sl-inspect"><div className="sl-section-head"><div><h3>{scenarioName(active.scenario)} · {active.phase==='train'?'שחזור למידה':'אימות עצמאי'}</h3><small>{active.ok?'כל המידות נמדדו כפי שנחזו':active.reason}</small></div><span className={active.ok?'rf-good':'rf-bad'}>{active.ok?'✓ עבר':'× לא עבר'}</span></div>{active.trial?<TrialDetail trial={active.trial}/>:<div className="sl-error">{active.reason}</div>}</section>}
     <TrainingMatrix r={result}/>
     {!!result.guards.length&&<details className="rf-matrix"><summary>אילוצי התחום שיישמרו ({result.guards.length})</summary>{result.guards.map(g=><div className="sl-saved" key={g.id}><span>{g.label}</span><code dir="ltr">{g.expr}</code></div>)}</details>}
    </>}
   </main>
  </div>
  <footer className="sl-footer"><div><span className="sl-safety">גאומטריה בלבד · אין אישור חוזק או ייצור</span>{!counts&&!result&&<small>{why}</small>}{result?.applicable&&<small>החלה שומרת את כל החוקים ואת הדרישות, לאחר בדיקה חוזרת במודל המלא.</small>}</div><div className="sl-footer-actions">{running?<button className="sl-outline" onClick={()=>ctrl.current?.abort()}>עצור</button>:<button className="sl-primary" disabled={!counts||disabled||busy||!opts.length} onClick={()=>void run()}>גלה ואמת מערכת</button>}{result&&<button className="sl-primary" disabled={disabled||busy||!result.applicable} onClick={()=>void apply()}>{applying?'בודק…':embedded?'קבל לטיוטה':applying?'בודק במודל המלא…':'החל מערכת מאומתת'}</button>}</div></footer>
 </dialog>;
}
