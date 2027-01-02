import {ProfileControl} from '../ui/kit';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {ConnChoice,Project} from '../../model/types';
import {derive,type Model,type JointState} from '../../connect/engine';
import {intentDomain} from '../../connect/intent-audit';
import {BOLT_SIZES} from '../../connect/builder';
import {actualScenario,acceptedIntent,candidateCount,DEMO_INTENT,intentLocal,parseIntent,runIntent,serializeIntent,validateIntent,structureNames,type Structure,type IntentRun,type IntentScenario,type IntentSpec} from '../intent';
import {profileOptions,PlateDrawing,num} from './SynthesisLab';
import {ArchitectViewport} from '../view/ArchitectViewport';
import {exportIntentEvidence} from '../files';
const exampleText=(type:'web2'|'auto'|'end')=>type==='web2'?DEMO_INTENT:type==='auto'?DEMO_INTENT.replace('זוג פלטות גוף','השווה גוף וקצה').replace('עובי 8,10','עובי 8,15').replace('צלעות חיזוק להשוואה','ללא צלעות חיזוק'):DEMO_INTENT.replace('זוג פלטות גוף','פלטת קצה').replace('עובי 8,10','עובי 15').replace('צלעות חיזוק להשוואה','ללא צלעות חיזוק');
const fmtAngle=(a:number)=>num(a)+'°';
export function IntentStudio({p,m,j,stale,onLoad,referenceVisible=false}:{p:Project;m:Model;j:JointState;stale:boolean;onLoad:(c:ConnChoice)=>void;referenceVisible?:boolean}){
 const domain=intentDomain(j.site);
 if(domain)return <section className="di-shell"><h2>יצירה מכוונת תכנון</h2><div className="di-warning">{domain}</div><p>אפשר להמשיך בעורך החופשי ובמחולל הקיים. המנוע לא ימיר אלמנט חלול או מפגש אחר למשפחת I/H.</p></section>;
 return <IntentEnabled p={p} m={m} j={j} stale={stale} onLoad={onLoad} referenceVisible={referenceVisible}/>;
}
function IntentEnabled({p,m,j,stale,onLoad,referenceVisible=false}:{p:Project;m:Model;j:JointState;stale:boolean;onLoad:(c:ConnChoice)=>void;referenceVisible?:boolean}){
 const current=useMemo(()=>actualScenario(j),[j]);
 const [text,setText]=useState(DEMO_INTENT),[spec,setSpec]=useState<IntentSpec>(),[err,setErr]=useState(''),[result,setResult]=useState<IntentRun>(),[busy,setBusy]=useState(false),[progress,setProgress]=useState({done:0,total:0});
 const [scenarios,setScenarios]=useState<IntentScenario[]>(()=>[current,{...current,angle:Math.abs(current.angle-20)<.001?10:20},{...current,angle:Math.abs(current.angle+15)<.001?-10:-15}]);
 const [selected,setSelected]=useState(''),[trialIndex,setTrialIndex]=useState(0),[plateKey,setPlateKey]=useState(''),[pick,setPick]=useState(''),[onlyPass,setOnlyPass]=useState(false);
 const control=useRef<AbortController>(),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;control.current?.abort()}},[]);
 function edit(t:string){setText(t);setSpec(undefined);setResult(undefined);setErr('')}
 function parse(){setResult(undefined);try{setSpec(parseIntent(text));setErr('')}catch(e){setSpec(undefined);setErr((e as Error).message)}}
 function updateSpec(patch:Partial<IntentSpec>){if(!spec)return;const q={...spec,...patch};try{validateIntent(q);setSpec(q);setText(serializeIntent(q));setResult(undefined);setErr('')}catch(e){setErr((e as Error).message)}}
 function toggleValue(key:'thickness'|'rows'|'pitch',value:number){if(!spec)return;const old=spec[key],next=old.includes(value)?old.filter(v=>v!==value):[...old,value].sort((a,b)=>a-b);if(next.length&&next.length<=4)updateSpec({[key]:next})}
 function changeScenario(i:number,patch:Partial<IntentScenario>){setScenarios(a=>a.map((q,k)=>i===k?{...q,...patch}:q));setResult(undefined)}
 async function start(){if(!spec||busy||stale)return;setBusy(true);setErr('');setResult(undefined);setProgress({done:0,total:candidateCount(spec)*scenarios.length});const a=new AbortController();control.current=a;
  try{const r=await runIntent(p,m,j.id,spec,scenarios,a.signal,(done,total)=>{if(alive.current)setProgress({done,total})});if(alive.current){setResult(r);setSelected((r.rows.filter(x=>x.pareto).sort((a,b)=>a.score!.mass-b.score!.mass)[0]??r.rows[0])?.candidate.id??'');setTrialIndex(0);setPlateKey('');setOnlyPass(false)}}
  catch(e){if(alive.current)setErr((e as Error).message)}finally{if(alive.current)setBusy(false)}
 }
 const active=result?.rows.find(x=>x.candidate.id===selected),trial=active?.trials[trialIndex];
 const plate=trial?.plates.find(q=>q.key===plateKey)??trial?.plates[0];
 const preview=useMemo(()=>{if(!active||!trial)return;try{
  const local=intentLocal(p,m,j.id,trial.scenario),q={...local.p,joints:{...local.p.joints,[j.id]:active.candidate.choice}},model=derive(q,true),joint=model.joints.get(j.id);if(joint?.b)return{model,joint};
 }catch{/* blocked scenario has no preview */}},[active,trial,p,m,j.id]);
 function take(){if(!result||!active||stale)return;try{onLoad(acceptedIntent(result,active.candidate.id,p,m))}catch(e){setErr((e as Error).message)}}
 const rows=result?.rows.filter(q=>!onlyPass||q.ok)??[],total=spec?candidateCount(spec)*scenarios.length:0;
 return <section className="di-shell" dir="rtl">
 <header className="di-header"><div><h2>יצירה מכוונת תכנון</h2><p>הגדר מה חייב להתקיים. המהדר מרכיב רכיבים, משוואות וקשרים ובודק אותה הגדרה על פני תרחישים.</p></div><div className="di-mode">גאומטריה בלבד · מקומי</div></header>
 <div className="di-work">
 <aside className="di-input">
 <div className="di-panel"><h3>כוונת המחבר</h3><label htmlFor="di-text">דרישות, מופרדות בנקודה פסיק</label><textarea id="di-text" aria-label="תיאור כוונת המחבר" value={text} onChange={e=>edit(e.target.value)} disabled={busy} rows={5}/>
 <div className="di-pills"><button disabled={busy} onClick={()=>edit(exampleText('web2'))}>זוג פלטות גוף</button><button disabled={busy} onClick={()=>edit(exampleText('auto'))}>השוואת גוף וקצה</button><button disabled={busy} onClick={()=>edit(exampleText('end'))}>פלטת קצה</button></div>
 <small>ערכי הדוגמה הם הנחות גאומטריות בלבד. אין פירוש חופשי: סעיף לא נתמך נחסם.</small><button className="di-primary" disabled={busy||stale} onClick={parse}>פענח דרישות</button>
 {spec&&<div className="di-confirm"><b>דרישות לפתרון</b><dl><dt>מבנה</dt><dd>{structureNames[spec.structure]}</dd><dt>צלעות</dt><dd>{spec.stiff==='auto'?'עם ובלי':spec.stiff==='yes'?'עם':'ללא'}</dd><dt>עובי</dt><dd>{spec.thickness.join(' / ')} מ״מ</dd><dt>שורות</dt><dd>{spec.rows.join(' / ')}</dd><dt>פסיעה</dt><dd>{spec.pitch.join(' / ')} מ״מ</dd><dt>קוטר</dt><dd>M{spec.diameter}</dd><dt>שפה / מרווח / גרון</dt><dd>{spec.edge} / {spec.gap} / {spec.throat} מ״מ</dd><dt>לפחות ברגים</dt><dd>{spec.minBolts}</dd>{spec.maxMass!==undefined&&<><dt>מסה מרבית</dt><dd>{spec.maxMass} ק״ג</dd></>}</dl><details className="di-edit"><summary>ערוך באמצעות בחירה</summary>
 <label>מבנה<select value={spec.structure} disabled={busy} onChange={e=>updateSpec({structure:e.target.value as Structure})}>{Object.entries(structureNames).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
 <label>צלעות<select value={spec.stiff} disabled={busy} onChange={e=>updateSpec({stiff:e.target.value as IntentSpec['stiff']})}><option value="no">ללא</option><option value="yes">עם</option><option value="auto">השווה</option></select></label>
 {([['thickness','עובי מ״מ',[6,8,10,12,15,20]],['rows','שורות',[2,3,4,5,6]],['pitch','פסיעה מ״מ',[40,50,55,60,65,80,100]]] as const).map(([key,label,values])=><div className="di-edit-choice" key={key}><small>{label}</small><div className="di-pills">{[...new Set([...values,...spec[key]])].sort((a,b)=>a-b).map(n=><button key={n} disabled={busy} aria-pressed={spec[key].includes(n)} onClick={()=>toggleValue(key,n)}>{n}</button>)}</div></div>)}
 <label>קוטר בורג<select disabled={busy} value={spec.diameter} onChange={e=>updateSpec({diameter:Number(e.target.value)})}>{BOLT_SIZES.filter(d=>d<=24).map(d=><option key={d} value={d}>M{d}</option>)}</select></label>
 {([['edge','מרחק שפה'],['gap','מרווח קצה'],['throat','גרון ריתוך'],['minBolts','לפחות ברגים']] as const).map(([key,label])=><label key={key}>{label}<input aria-label={label} disabled={busy} type="number" key={spec[key]} defaultValue={spec[key]} step={key==='throat'?0.5:1} onBlur={e=>{if(e.target.valueAsNumber!==spec[key])updateSpec({[key]:e.target.valueAsNumber});e.target.value=String(spec[key]);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}
 <small>מסה מרבית אופציונלית: הוסף סעיף "מסה מרבית 20" לתיאור (ק״ג). ערכים אינם מידות מאושרות.</small>
 </details></div>}
 </div>
 <div className="di-panel"><h3>תחום שימוש חוזר</h3><small>התרחיש הראשון מקובע לצומת. לכל היתר חתך ושיפוע שאפשר לשנות.</small>
 <div className="di-scenario di-scenario-head"><span>תרחיש</span><span>מחובר</span><span>נושא</span><span>שיפוע°</span><span></span></div><div className="di-scenarios">{scenarios.map((q,i)=><div className="di-scenario" key={i}><span>{i===0?'צומת נוכחי':'תרחיש '+i}</span><ProfileControl disabled={busy||i===0} label={'חתך מחובר תרחיש '+i} value={q.sec} onChange={pickedProfile=>changeScenario(i,{sec:pickedProfile})} only={profileOptions(current.sec)}/><ProfileControl disabled={busy||i===0} label={'חתך נושא תרחיש '+i} value={q.main} onChange={pickedProfile=>changeScenario(i,{main:pickedProfile})} only={profileOptions(current.main)}/><input disabled={busy||i===0} aria-label={'שיפוע תרחיש '+i} type="number" min="-30" max="30" step="1" dir="ltr" value={Number.isFinite(q.angle)?q.angle:''} onChange={e=>changeScenario(i,{angle:e.target.valueAsNumber})}/>{i>0&&<button disabled={busy} aria-label={'הסר תרחיש '+i} onClick={()=>{setScenarios(a=>a.filter((_,k)=>k!==i));setResult(undefined)}}>×</button>}</div>)}</div>
 <button disabled={busy||scenarios.length>=5} onClick={()=>{setScenarios(a=>[...a,{...current,angle:5*(a.length-1)}]);setResult(undefined)}}>+ תרחיש מבחן</button>
 <button className="di-primary" disabled={!spec||busy||stale||total>192} onClick={()=>void start()}>אשר דרישות וחפש חלופות {total>0?'('+total+' בניות)':''}</button>
 {total>192&&<p className="di-warning">יותר מ־192 בניות. צמצם טווח או תרחישים.</p>}
 </div>
 </aside>
 <div className="di-output">
 {err&&<div className="di-warning" role="alert">{err}</div>}
 {busy&&<div className="di-panel di-progress" role="status"><b>בנייה ואימות {progress.done} / {progress.total}</b><progress max={progress.total||1} value={progress.done}/><button onClick={()=>control.current?.abort()}>עצור</button></div>}
 {!result&&!busy&&<div className="di-panel di-empty"><h3>מהדר מחברים</h3><p>החלופות ייבנו במנוע המשותף וייבדקו לפי גאומטריה שנוצרה בפועל, לא לפי תיאור בלבד.</p><div className="di-flow"><span>דרישות</span><b>←</b><span>טופולוגיה + משתנים</span><b>←</b><span>משוואות ומודל</span><b>←</b><span>אימות ושימוש חוזר</span></div><p>נתמך: פלטת גוף יחידה או כפולה, פלטת קצה וצלעות לעמוד I/H; קורה או אלכסון I/H במישור, עד ±30°. עדיין אין תמיכה בצינור חלול, שתי פלטות אופקיות לאלכסון חלול, חיתוך חריץ או פותר כללי לכל גאומטריה.</p>
 {!referenceVisible&&<><div className="di-initial-title"><h3>הצומת שנבחר</h3><span dir="ltr">{current.sec} / {current.main} · {fmtAngle(current.angle)}</span></div><div className="di-initial-viewport"><ArchitectViewport model={m} j={j} selected={pick} onPick={id=>setPick(id)}/></div><small>המודל הקיים, לפני יצירת החלופות.</small></>}</div>}
 {result&&<>
 <div className="di-panel"><div className="di-result-head"><div><h3>{result.rows.filter(q=>q.ok).length} / {result.rows.length} חלופות עברו בכל התרחישים</h3><small>{result.complete?'חיפוש הושלם':'חיפוש הופסק · לא ניתן לקבל חלופה'} · {result.done}/{result.total} בניות</small></div><button onClick={()=>exportIntentEvidence(result)}>ייצוא דוח ראיות</button></div>
 <label className="di-inline"><input type="checkbox" checked={onlyPass} onChange={e=>setOnlyPass(e.target.checked)}/> הצג רק חלופות שעברו</label>
 <div className="di-table"><table><thead><tr><th>מחבר</th><th>עובי</th><th>שורות</th><th>פסיעה</th><th>תרחישים</th><th>ק״ג מצטבר</th></tr></thead><tbody>{rows.map(r=><tr key={r.candidate.id} className={selected===r.candidate.id?'di-selected':''}><td><button onClick={()=>{setSelected(r.candidate.id);setTrialIndex(0);setPlateKey('');setPick('')}}>{r.pareto?'★ ':''}{structureNames[r.candidate.layout]}{r.candidate.stiff?' + צלעות':''}</button></td><td>{r.candidate.t}</td><td>{r.candidate.rows}</td><td>{r.candidate.pitch}</td><td><span className={r.ok?'di-pass':'di-fail'}>{r.trials.filter(t=>t.ok).length}/{r.trials.length}</span></td><td>{r.score?num(r.score.mass):'חסום'}</td></tr>)}</tbody></table></div><small>★ חזית Pareto לפי מסה, כמות רכיבים, ברגים ואורך רשומות ריתוך. אין שקלול חוזק או מחיר.</small></div>
 {active&&trial&&<div className="di-panel di-detail"><div className="di-result-head"><div><h3>{structureNames[active.candidate.layout]}{active.candidate.stiff?' + צלעות':''}</h3><small>{active.candidate.choice.comps?.length} רכיבים · {active.candidate.choice.vars?.length} משתנים · {active.candidate.choice.constraints?.length} דרישות וקשרים</small></div><button className="di-primary" disabled={!result.complete||!active.ok||stale} onClick={take}>פתח כטיוטה פרמטרית</button></div>
 <div className="di-pills">{active.trials.map((t,i)=><button key={i} aria-pressed={i===trialIndex} onClick={()=>{setTrialIndex(i);setPlateKey('');setPick('')}}><span className={t.ok?'di-pass':'di-fail'}>{t.ok?'✓':'×'}</span> {t.scenario.sec} / {t.scenario.main} · {fmtAngle(t.scenario.angle)}</button>)}</div>
 <div className="di-model-grid"><div className="di-viewport">{preview?<ArchitectViewport model={preview.model} j={preview.joint} selected={pick} onPick={id=>setPick(id)}/>:<p>אין גאומטריה לתרחיש החסום.</p>}</div><div className="di-plate">{plate&&<><select value={plate.key} aria-label="פלטה בתרחיש" onChange={e=>setPlateKey(e.target.value)}>{trial.plates.map(q=><option key={q.key} value={q.key}>{q.desc} ({q.key})</option>)}</select><PlateDrawing plate={plate}/><div className="di-stats"><span>מרחק שפה <b>{plate.edgeMin!==undefined?num(plate.edgeMin)+' מ״מ':'לא ישים'}</b></span><span>פסיעה <b>{plate.pitchMin!==undefined?num(plate.pitchMin)+' מ״מ':'לא ישים'}</b></span><span>קדחים <b>{plate.holes.length}</b></span></div></>}</div></div>
 {trial.issues.length>0&&<div className="di-warning"><b>חסמים</b><ul>{trial.issues.slice(0,12).map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
 <details open><summary>בדיקות בפועל · {trial.audit?.checks.length??0}</summary><div className="di-checks">{trial.audit?.checks.map(q=><div key={q.label}><span className={q.ok?'di-pass':'di-fail'}>{q.ok?'✓':'×'}</span><b>{q.label}</b><small>{q.detail}</small></div>)}</div></details>
 {trial.bounds&&<div className="di-bounds"><b>גבולות מיקום פעילים (מ״מ לאורך הקורה)</b><div>{trial.bounds.map(q=><span key={q.name} className={q.active?'di-active-bound':''}>{q.name==='cornerBound'?'חיתוך + מרווח שפה':'שפת שורש הפלטה'} <b>{num(q.value)}</b><small>{q.active?'קובע את התחנה':'עתודה '+num(q.slack)}</small></span>)}<span>תחנת הקבוצה<b>{num(trial.resolved?.station)}</b><small>תוצאה מחושבת</small></span></div></div>}
 <details><summary>המשוואות והאילוצים שנוצרו</summary><div className="di-equations">{active.candidate.choice.vars?.map(q=><div key={q.name}><b>{q.label}</b><code dir="ltr">{q.name} = {q.expr}{trial.resolved?.[q.name]!==undefined&&<> → {num(trial.resolved[q.name])}</>}</code></div>)}{active.candidate.choice.constraints?.map(q=><div key={q.id}><b>{q.label}</b><code dir="ltr">{q.expr}</code></div>)}</div></details>
 <p className="di-note">לא נבדקו: חוזק, קשיחות, מגע ריתוך רציף, נגישות כלי עבודה, רצף הקמה. הצלחה כאן מוגבלת לתרחישים שנבנו ולבדיקות המפורטות בלבד.</p></div>}
 </>}
 </div>
 </div>
 </section>;
}
