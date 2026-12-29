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
import {discoverRule,ruleCount,planRuleApply,REFERENCES,targetSymbol,type RuleSpec,type RuleResult,type RuleProgress,type Ref} from '../rule-foundry';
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
function report(r:RuleResult){
 const data={format:'kayan-rule-discovery/1',scope:'Geometric finite search, independent held-out profile replay. Not structural approval.',project:r.base.id,joint:r.id,spec:r.spec,done:r.done,total:r.total,complete:r.complete,applicable:r.applicable,reason:r.reason,fit:r.fit,samples:r.samples,training:r.training?.rows.map(q=>({value:q.values[0],trials:q.trials})),replays:r.replays,guards:r.guards,definition:r.choice};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='KAYAN-discovered-rule.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function RuleChart({r}:{r:RuleResult}){
 const ref=r.fit?.best?.reference,points=r.replays.filter(t=>t.predicted!==undefined&&t.trial?.scope?.[ref??'sec.h']!==undefined).map(t=>({x:t.trial!.scope![ref??'sec.h']!,y:t.predicted!,actual:t.measured,ok:t.ok,phase:t.phase,name:scenarioName(t.scenario)})).sort((a,b)=>a.x-b.x);
 if(points.length<2)return null;
 const xmin=Math.min(...points.map(t=>t.x)),xmax=Math.max(...points.map(t=>t.x)),ymin=Math.min(...points.map(t=>Math.min(t.y,t.actual??t.y))),ymax=Math.max(...points.map(t=>Math.max(t.y,t.actual??t.y)));
 const w=480,h=166,m=36,x=(v:number)=>m+(v-xmin)/(xmax-xmin||1)*(w-m-20),y=(v:number)=>h-28-(v-ymin)/(ymax-ymin||1)*(h-48);
 const train=points.filter(q=>q.phase==='train'),path=points.map(q=>x(q.x)+','+y(q.y)).join(' ');
 return <div className="rf-chart"><div className="rf-chart-key"><span><i className="rf-dot train"/> למידה</span><span><i className="rf-dot validation"/> אימות שלא השתתף בלמידה</span></div><svg direction="ltr" role="img" aria-label="ערכי החוק לפי המשתנה הגאומטרי; למידה ואימות" viewBox={`0 0 ${w} ${h}`}>
  <g stroke="#cedce8" strokeWidth="1">{[0,.25,.5,.75,1].map(t=><line key={t} x1={m} x2={w-16} y1={y(ymin+(ymax-ymin)*t)} y2={y(ymin+(ymax-ymin)*t)}/>)}</g>
  <polyline points={path} fill="none" stroke="#628bab" strokeDasharray="5 4" strokeWidth="1.8"/>
  {points.map((t,i)=><g key={i}><title>{t.name}: {num(t.y)}; נמדד {num(t.actual)}</title><circle cx={x(t.x)} cy={y(t.y)} r={5} fill={t.ok?(t.phase==='train'?'#256db0':'#179763'):'#bd4036'} stroke="#fff" strokeWidth={1.5}/>{t.actual!==undefined&&Math.abs(t.actual-t.y)>0.001&&<rect x={x(t.x)-3} y={y(t.actual)-3} width={6} height={6} fill="#ae342e"/>}<text x={x(t.x)} y={y(t.y)-10} textAnchor="middle" fill="#2e5373" fontSize="10">{num(t.y)}</text></g>)}
  <g fill="#65819a" fontSize="10"><text x={5} y={y(ymin)+3}>{num(ymin)}</text><text x={5} y={y(ymax)+3}>{num(ymax)}</text><text x={m} y={h-9}>{num(xmin)}</text><text x={w-20} y={h-9} textAnchor="end">{num(xmax)}</text><text x={w/2} y={h-9} textAnchor="middle" fontWeight="600">{ref??'sec.h'}</text></g>
  {train.length===0&&<text x={w/2} y={14} textAnchor="middle">אין נקודות למידה</text>}
 </svg></div>;
}
function ReplayTable({r,selected,onSelect}:{r:RuleResult;selected:number;onSelect:(x:number)=>void}){
 return <div className="rf-replays"><h3>אימות החוק לאחר הקפאה</h3><div className="rf-replay-scroll"><table><thead><tr><th>חתך</th><th>קבוצה</th><th>תחזית</th><th>נמדד</th><th>תוצאה</th></tr></thead><tbody>{r.replays.map((q,i)=><tr key={sk(q.scenario)} onClick={()=>onSelect(i)} className={selected===i?'selected':''}><td><button aria-label={'בחר אימות '+scenarioName(q.scenario)} type="button" onClick={()=>onSelect(i)}>{scenarioName(q.scenario)}</button></td><td><span className={'rf-tag '+q.phase}>{q.phase==='train'?'למידה':'אימות'}</span></td><td><bdi>{num(q.predicted)}</bdi></td><td><bdi>{num(q.measured)}</bdi></td><td className={q.ok?'rf-good':'rf-bad'}>{q.ok?'✓ עבר':'× חסום'}</td></tr>)}</tbody></table></div></div>;
}
function TrainingMatrix({r}:{r:RuleResult}){
 if(!r.training)return null;
 return <details className="rf-matrix"><summary>ראיות הלמידה · {r.training.rows.length} ערכים × {r.spec.training.length} חתכים</summary><div className="rf-matrix-scroll"><table><thead><tr><th>ערך</th>{r.spec.training.map(q=><th key={sk(q)}>{scenarioName(q)}</th>)}</tr></thead><tbody>{r.training.rows.map(row=><tr key={row.id}><td>{num(row.values[0])}</td>{r.spec.training.map((q,i)=>{const t=row.trials[i],valid=r.samples[i]?.feasible.some(x=>Math.abs(x.value-row.values[0]!)<1e-6),best=r.fit?.best?.values[i]===row.values[0];return <td key={sk(q)} className={valid?'rf-cell-ok':'rf-cell-bad'} title={t?.problems.join(' · ')||t?.checks.filter(x=>!x.ok).map(x=>x.label+': '+num(x.margin)).join(' · ')||'משקל פלטות ברוטו'}>{best?'★ ':''}{valid?num(t?.grossKg):t?'×':'–'}</td>})}</tr>)}</tbody></table></div><small>ערך בכל תא ירוק הוא משקל פלטות ברוטו שהתקבל בבנייה בפועל. כוכב מסמן ערך שבחר החוק.</small></details>;
}
export function RuleFoundry({j,c,form,onClose,embedded}:{j:JointState;c:ConnChoice;form?:Form;onClose:()=>void;embedded?:DraftContext}){
 const [base]=useState(()=>embedded??get()),[joint]=useState(()=>j),[definition]=useState(()=>structuredClone(c)),[opts]=useState(()=>options(j,c,form)),[metrics]=useState(()=>Metrics({j,c})),current=useStore(s=>s.p),busy=useStore(s=>s.busy);
 const cur={sec:joint.site.sec.profile,main:joint.site.main?.profile??''},cad=isStudio(definition.type);
 const initial=opts.find(o=>o.target.kind==='feature'&&o.target.field==='width')??opts[0],groups=defaultGroups(cur);
 const [target,setTarget]=useState(initial?.target),[range,setRange]=useState(()=>defaultRange(initial)),[reference,setReference]=useState<RuleSpec['reference']>('auto'),[training,setTraining]=useState<Scenario[]>(groups.training),[validation,setValidation]=useState<Scenario[]>(groups.validation),[goals,setGoals]=useState<Goal[]>([makeGoal(initial?targetSymbol(initial.target):metrics[0]?.key)]),[objective,setObjective]=useState<RuleSpec['objective']>('sum'),[result,setResult]=useState<RuleResult|null>(null),[progress,setProgress]=useState<RuleProgress|null>(null),[error,setError]=useState(''),[running,setRunning]=useState(false),[applying,setApplying]=useState(false),[selected,setSelected]=useState(0);
 const dlg=useRef<HTMLDialogElement>(null),ctrl=useRef<AbortController|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;if(!embedded)dlg.current?.showModal();return()=>{alive.current=false;ctrl.current?.abort();if(dlg.current?.open)dlg.current.close()}},[]);
 const stale=current!==(embedded?.origin??base.p),disabled=running||applying||stale,chosen=opts.find(o=>target&&targetId(o.target)===targetId(target)),spec:RuleSpec|undefined=target?{target,...range,goals,training,validation,reference,objective}:undefined;
 let counts:ReturnType<typeof ruleCount>|undefined,why='';try{if(!spec)throw Error('לא נבחרה מידה');counts=ruleCount(definition,spec)}catch(e){why=(e as Error).message}
 const invalidate=()=>{setResult(null);setProgress(null);setError('');setSelected(0)};
 const go=(i:number,d:Partial<Goal>)=>{setGoals(a=>a.map((q,k)=>k===i?{...q,...d}:q));invalidate()};
 const chooseTarget=(v:string)=>{const opt=opts.find(o=>targetId(o.target)===v);if(!opt)return;setTarget(opt.target);setRange(defaultRange(opt));setGoals([makeGoal(targetSymbol(opt.target))]);invalidate()};
 const demo=()=>{
  const opt=opts.find(o=>o.target.kind==='feature'&&o.target.key==='bp'&&o.target.field==='width');if(!opt)return;
  setTarget(opt.target);setRange({min:400,max:650,step:25});setReference('auto');setTraining(['HEB300','HEB200','HEB400'].map(sec=>({...cur,sec})));setValidation(['HEB240','HEB340','HEB450'].map(sec=>({...cur,sec})));
  setGoals([{...makeGoal(featureSymbol('plate','bp','width')),label:'רוחב לפי גובה המחובר',right:'sec.h+200'}]);setObjective('sum');invalidate();
 };
 const close=()=>{ctrl.current?.abort();onClose()};
 const run=async()=>{
  if(!spec||!counts||disabled)return;invalidate();setRunning(true);const signal=new AbortController();ctrl.current=signal;
  try{
   if(cad&&!(await probeConnector()))throw Error('שירות CAD אינו מחובר. הפעל את OPEN-CAD.bat.');
   const r=await discoverRule(base.p,base.m,joint.id,definition,spec,cad?ask:undefined,signal.signal,q=>{if(alive.current)setProgress(q)});
   if(!alive.current)return;setResult(r);const idx=r.replays.findIndex(q=>q.phase==='validation'&&!q.ok);setSelected(idx>=0?idx:Math.max(0,r.replays.findIndex(q=>q.phase==='validation')));
  }catch(e){if(alive.current)setError((e as Error).message)}finally{if(alive.current)setRunning(false)}
 };
 const apply=async()=>{
  if(!result?.applicable||disabled||busy)return;setApplying(true);setError('');const signal=new AbortController();ctrl.current=signal;
  try{const s=embedded??get(),plan=await planRuleApply(result,s.p,s.m,cad?ask:undefined,signal.signal),now=get();
   if(!alive.current||signal.signal.aborted)return;
   if(now.busy||now.failed||now.p!==(embedded?.origin??s.p)||!canCommitBatch(plan,s.p)){setError(plan.blockers.join(' · ')||'הפרויקט השתנה');return;}
   if(embedded){embedded.accept(draftResult(plan,s.p,joint.id));onClose();return;}commit(()=>plan.next);toast('החוק, הדרישות ושומרי התחום נשמרו. נדרשת בדיקה הנדסית.',false,true);onClose();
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
 return <dialog open={embedded?true:undefined} data-embedded={embedded?true:undefined} role={embedded?"region":undefined} ref={dlg} aria-label="גילוי חוק פרמטרי" className="sl-dialog rf-dialog" onCancel={e=>{e.preventDefault();close()}}>
  <header className="sl-header"><div><div className="sl-title"><h2>משוואה למידה אחת</h2><span>למידה ואימות בחתכים</span></div><p>{joint.type?.name} · <bdi>{scenarioName(cur)}</bdi></p></div><div className="sl-header-actions">{definition.type==='base4'&&cur.sec==='HEB300'&&opts.some(o=>o.target.kind==='feature'&&o.target.field==='width'&&o.target.key==='bp')&&<button className="sl-outline" disabled={disabled} onClick={demo}>טען הדגמת למידה</button>}<button className="sl-close" onClick={close} aria-label="סגור גילוי חוק">×</button></div></header>
  {stale&&<div className="sl-error">הפרויקט השתנה. פתח את המעבדה מחדש.</div>}
  <div className="sl-main">
   <aside className="sl-config"><fieldset disabled={disabled}>
    <section><h3>מידה לגילוי</h3><select aria-label="מידה לגילוי" value={target?targetId(target):''} onChange={e=>chooseTarget(e.target.value)}>{opts.map(o=><option value={targetId(o.target)} key={targetId(o.target)}>{o.label} · {o.target.key}</option>)}</select>{chosen&&<small>ערך או חוק קיים: <bdi>{chosen.original??num(chosen.value)}</bdi>. החוק החדש יחליף מידה זו בלבד.</small>}
     <div className="sl-range"><NumberBox label="מינימום גילוי" value={range.min} onChange={min=>{setRange(x=>({...x,min}));invalidate()}}/><NumberBox label="מקסימום גילוי" value={range.max} onChange={max=>{setRange(x=>({...x,max}));invalidate()}}/><NumberBox label="צעד גילוי" value={range.step} onChange={step=>{setRange(x=>({...x,step}));invalidate()}}/></div>
     <label>מקור לקשר<select aria-label="מקור לקשר" value={reference} onChange={e=>{setReference(e.target.value as RuleSpec['reference']);invalidate()}}><option value="auto">גלה מקור אוטומטית</option>{REFERENCES.filter(r=>!r.startsWith('main.')||!!cur.main).map(ref=><option key={ref} value={ref}>{refNames[ref]} · {ref}</option>)}</select></label>
    </section>
    <section><div className="sl-section-head"><h3>דרישות גאומטריות</h3><button className="sl-outline" disabled={goals.length>=8} onClick={()=>{setGoals(a=>[...a,makeGoal(metrics[0]?.key)]);invalidate()}}>+ דרישה</button></div>
     {!!definition.constraints?.length&&<div className="sl-existing">{definition.constraints.length} אילוצים קיימים יישמרו וייבדקו.</div>}
     {goals.map((g,i)=><div className="sl-goal" key={g.id}><div className="sl-line"><input aria-label={'שם דרישת גילוי '+(i+1)} placeholder="שם הדרישה" value={g.label} onChange={e=>go(i,{label:e.target.value})}/><button className="sl-icon" aria-label={'הסר דרישה '+(i+1)} onClick={()=>{setGoals(a=>a.filter((_,k)=>k!==i));invalidate()}}>×</button></div>
      <select aria-label={'מדד דרישת גילוי '+(i+1)} value={metrics.some(m=>m.key===g.left)?g.left:'custom'} onChange={e=>go(i,{left:e.target.value==='custom'?'':e.target.value})}>{metrics.map(m=><option key={m.key} value={m.key}>{m.label} ({num(m.value)})</option>)}<option value="custom">ביטוי מותאם</option></select><div className="sl-goal-expr" dir="ltr"><input aria-label={'ביטוי נמדד גילוי '+(i+1)} value={g.left} onChange={e=>go(i,{left:e.target.value})}/><select aria-label={'יחס גילוי '+(i+1)} value={g.relation} onChange={e=>go(i,{relation:e.target.value as Goal['relation']})}><option value=">=">≥</option><option value="<=">≤</option><option value="=">≈</option></select><input aria-label={'יעד גילוי '+(i+1)} value={g.right} placeholder="sec.h+50" list="rf-sources" onChange={e=>go(i,{right:e.target.value})}/></div>{g.relation==='='&&<NumberBox value={g.tolerance} label={'טולרנס גילוי '+(i+1)} step={0.1} onChange={tolerance=>go(i,{tolerance})}/>}</div>)}
      <datalist id="rf-sources">{metrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</datalist>
    </section>
    <section><div className="sl-section-head"><h3><i className="rf-dot train"/> חתכי למידה</h3><button className="sl-outline" disabled={training.length>=5} onClick={()=>addScenario('train')}>+ חתך</button></div>{scenarioForm(training,setTraining,'train')}<small>מהם יילמד החוק בלבד (3–5).</small></section>
    <section><div className="sl-section-head"><h3><i className="rf-dot validation"/> חתכי אימות</h3><button className="sl-outline" disabled={validation.length>=3} onClick={()=>addScenario('validation')}>+ חתך</button></div>{scenarioForm(validation,setValidation,'validation')}<small>לא נכנסים לחיפוש החוק. נבדקים בפועל לאחר הקפאתו (1–3).</small></section>
    <section><h3>יעד דירוג בלמידה</h3><select aria-label="יעד גילוי" value={objective} onChange={e=>{setObjective(e.target.value as RuleSpec['objective']);invalidate()}}><option value="sum">מינימום משקל פלטות מצטבר</option><option value="max">מינימום משקל בתרחיש הכבד ביותר</option></select><small>משקל ברוטו בלבד, לא תכן חוזק ולא עלות ייצור.</small></section>
   </fieldset></aside>
   <main className="sl-results rf-results">
    <div className="sl-summary"><div><small>בניות בלמידה</small><b>{counts?.training??'–'}</b></div><div><small>חוקים שנבדקו</small><b>{result?.fit?.tested.toLocaleString('en-US')??'–'}</b></div><div><small>אימותים שעברו</small><b className="sl-good">{result?verified+' / '+result.spec.validation.length:'–'}</b></div></div>
    {running&&<div className="sl-progress" role="status"><progress value={progress?.done??0} max={counts?.total??1}/><span>{progress?.stage==='fit'?'גילוי חוק מהמטריצה…':progress?.stage==='replay'?'החוק הוקפא, בונה מחדש חתכי בדיקה…':'בונה דוגמאות למידה…'} · {progress?.done??0}/{counts?.total??0}</span></div>}
    {error&&<div className="sl-error" role="alert">{error}</div>}
    {!running&&!result&&<section className="rf-start"><div><h3>הגדר דרישה, לא נוסחה</h3><p>המעבדה תבנה את כל ערכי המידה המותרים, תגלה קשר פשוט בין החתך למידה, ואז תנסה אותו על חתכים שלא שימשו ללמידה.</p><div className="rf-flow"><div><b>1</b> דוגמאות</div><span>←</span><div><b>2</b> גילוי חוק</div><span>←</span><div><b>3</b> אימות</div></div><small>החיפוש מוכוון ראיות: חוק ליניארי מעוגל או קבוע, לא ניחוש של נוסחה חופשית.</small></div>{before&&<div className="sl-plate"><h4>הפלטה הנוכחית</h4><PlateDrawing plate={before}/></div>}</section>}
    {result&&<>
     <div className={'sl-result-head '+(result.applicable?'pass':'fail')}><div><h3>{result.applicable?'החוק עבר אימות גאומטרי':result.complete?'החוק לא אושר':'החיפוש הופסק'}</h3><p>{result.reason??'כל חתכי הלמידה והאימות שנבחרו נבנו מחדש. ההחלה תיבדק במודל המלא.'}</p></div><button className="sl-outline" onClick={()=>report(result)}>ייצא ראיות</button></div>
     {winner&&<section className="rf-formula"><div><small>החוק שנבחר לפי הלמידה בלבד</small><h3 dir="ltr">{winner.explain}</h3><code dir="ltr">{winner.expression}</code><small>{winner.reference?'מקור: '+refNames[winner.reference]+' · עיגול '+(winner.rounding==='ceil'?'כלפי מעלה':winner.rounding==='floor'?'כלפי מטה':'לערך הקרוב')+' לצעד '+result.spec.step:'נבחר ערך קבוע, לא נדרש קשר משתנה.'}</small></div><div className="rf-formula-score"><small>יתרון מול מידה קבועה בלמידה</small><strong>{improvement===undefined?'–':num(improvement)+'%'}</strong><span>{constant?'חוק '+num(winner.score)+' kg · קבוע '+num(constant.score)+' kg':'לא נמצאה חלופה קבועה תקינה'}</span></div></section>}
     {result.fit&&<div className="rf-metrics"><span><b>{result.fit.accepted}</b> חוקים מתאימים בדוגמאות</span><span><b>{num(result.fit.ideal)} kg</b> גבול תחתון בטבלת הלמידה</span><span>יעד: {result.spec.objective==='sum'?'מצטבר':'התרחיש הכבד ביותר'}</span></div>}
     <div className="rf-validation-grid"><ReplayTable r={result} selected={selected} onSelect={setSelected}/><RuleChart r={result}/></div>
     {active&&<section className="sl-inspect"><div className="sl-section-head"><div><h3>{scenarioName(active.scenario)} · {active.phase==='train'?'שחזור למידה':'אימות עצמאי'}</h3><small>{active.ok?'המידה נמדדה כפי שנחזתה':active.reason}</small></div><span className={active.ok?'rf-good':'rf-bad'}>{active.ok?'✓ עבר':'× לא עבר'}</span></div>{active.trial?<TrialDetail trial={active.trial}/>:<div className="sl-error">{active.reason}</div>}</section>}
     <TrainingMatrix r={result}/>
     {!!result.guards.length&&<details className="rf-matrix"><summary>אילוצי התחום שיישמרו ({result.guards.length})</summary>{result.guards.map(g=><div className="sl-saved" key={g.id}><span>{g.label}</span><code dir="ltr">{g.expr}</code></div>)}</details>}
    </>}
   </main>
  </div>
  <footer className="sl-footer"><div><span className="sl-safety">גאומטריה בלבד · אין אישור חוזק או ייצור</span>{!counts&&!result&&<small>{why}</small>}{result?.applicable&&<small>החלה שומרת את החוק ואת הדרישות, לאחר בדיקה חוזרת במודל המלא.</small>}</div><div className="sl-footer-actions">{running?<button className="sl-outline" onClick={()=>ctrl.current?.abort()}>עצור</button>:<button className="sl-primary" disabled={!counts||disabled||busy||!opts.length} onClick={()=>void run()}>גלה ואמת חוק</button>}{result&&<button className="sl-primary" disabled={disabled||busy||!result.applicable} onClick={()=>void apply()}>{applying?'בודק…':embedded?'קבל לטיוטה':applying?'בודק במודל המלא…':'החל חוק מאומת'}</button>}</div></footer>
 </dialog>;
}
