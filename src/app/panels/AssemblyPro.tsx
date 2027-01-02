import {ProfileControl} from '../ui/kit';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import type {ConnChoice,JointComp,Project,GeometryConstraint,EndFit} from '../../model/types';
import {derive,type Model,type JointState} from '../../connect/engine';
import {surfaces,compVars} from '../../connect/comps';
import {datumCatalog,eligibleComponent,isAssemblyMotion,measureRelation,refOwner,relationSymbol} from '../../connect/geometry-relations';
import {constraintResults,featureMetrics,recipeScope} from '../../connect/recipe';
import {interfaceEvidence} from '../../connect/interface-evidence';
import {testRelation,upsertRelation} from '../visual-constraints';
import {GeometryWorkspace} from '../view/GeometryWorkspace';
import {PreviewPartReview} from './CoreReviewPanel';
import {CoreEditor} from './CoreEditor';
import {slottedCoreExample} from '../core-demo';
import {flangeClosureExample} from '../assembly-demo';
import {localScenario,snapshotPlates} from '../synthesis';
import {profileOptions,PlateDrawing,num} from './SynthesisLab';
import {uid} from '../../core/ids';
import {faceJoint} from '../../connect/conntype';
import {intentLocal} from '../intent';
import {intentDomain} from '../../connect/intent-audit';

type Props={
 p:Project;m:Model;j:JointState;preview:{model:Model;j:JointState;ok:boolean;reason:string[]};
 draft:ConnChoice;current:boolean;editable:boolean;checking:boolean;error:string;scope:Record<string,number>;
 selected:string;selectedRelation?:string;component?:JointComp;inspector:ReactNode;
 onEdit:(f:(c:ConnChoice)=>ConnChoice)=>void;onPick:(s:string)=>void;onChoose:(s:string)=>void;
 onAddComp:(k:JointComp['k'])=>void;onAddVar:()=>void;onAddRule:()=>void;onDetail:()=>void;onAdvanced:()=>void;
 onMove:(id:string,dx:number,dy:number)=>void;onFit:(fit:EndFit,rule:GeometryConstraint)=>void;onDropFit:(id:string)=>void;
 rebuild:()=>void;verify:()=>void; unified?:boolean;treeQuery?:string;coreMode?:boolean;onCoreMode?:(value:boolean)=>void;selectedCut?:string;onCutSelect?:(id:string)=>void;onTrialLock?:(value:boolean)=>void;renderTree?:(coreNodes:ReactNode,readOnly:boolean)=>ReactNode;
};
const icons:Record<JointComp['k'],string>={plate:'▰',bolts:'⠿',angle:'∟',stiff:'◢'};
const names:Record<JointComp['k'],string>={plate:'פלטה',bolts:'ברגים',angle:'זוויתן',stiff:'צלעות'};
export function AssemblyPro(x:Props){
 const {p,m,j,draft,preview,current,editable,checking,scope}=x;
 const [sec,setSec]=useState(j.site.sec.profile),[main,setMain]=useState(j.site.main?.profile??''),[angle,setAngle]=useState(()=>!intentDomain(j.site)?faceJoint(j.site).slope:0),[scenario,setScenario]=useState<{model:Model;j:JointState;key:string;ok:boolean;reason:string[]}>(),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[showAudit,setShowAudit]=useState(false),[learn,setLearn]=useState(false),[suggestedRule,setSuggestedRule]=useState<GeometryConstraint>();
 const [localCore,setLocalCore]=useState(!!draft.coreCuts?.length||!!draft.coreDimensions),[localCut,setLocalCut]=useState(draft.coreCuts?.[0]?.id??''),[isolate,setIsolate]=useState(false),[review,setReview]=useState(false);
 const coreOpen=x.coreMode??localCore;
 const setCoreOpen=(next:boolean|((old:boolean)=>boolean))=>{const value=typeof next==='function'?next(coreOpen):next;if(x.onCoreMode)x.onCoreMode(value);else setLocalCore(value)};
 const cutId=x.selectedCut||localCut||draft.coreCuts?.[0]?.id||'';
 const setCutId=(id:string)=>{if(x.onCutSelect)x.onCutSelect(id);else setLocalCut(id)};
 const draftKey=JSON.stringify(draft),trial=scenario?.key===draftKey?scenario:undefined,shown=trial??preview,active=shown.j;
 useEffect(()=>{x.onTrialLock?.(!!trial||busy);return()=>x.onTrialLock?.(false)},[!!trial,busy,x.onTrialLock]);
 const canEdit=editable&&current&&!trial&&!checking&&!busy,b=active.b,assembly=b?.assemblyEvidence;
 const cut=b?.machiningEvidence.find(q=>q.id===cutId)||b?.machiningEvidence[0], applied=cut?.status==='solved'&&!!cut.resolution&&!!shown.model.byId.get(cut.resolution.target)?.machining?.some(q=>q.id===cut.id);
 function selectCut(id:string){setCutId(id);setIsolate(false);setReview(false);const q=b?.machiningEvidence.find(q=>q.id===id);if(q?.resolution)x.onPick(q.resolution.target)}
 const rules=useMemo(()=>b?constraintResults(b,active.params,draft):[],[b,active.params,draft]);
 const evidence=useMemo(()=>{try{return b?interfaceEvidence(b):undefined}catch{return undefined}},[b]);
 const visibleScope=useMemo(()=>{if(!trial)return scope;try{return {...recipeScope(active.site,active.params,draft),...compVars(active.site,active.params,draft),...(b?featureMetrics(b,draft):{})}}catch{return {}}},[trial,scope,active,b,draft]);
 const metrics=b?featureMetrics(b,draft):{};
 const plate=useMemo(()=>snapshotPlates(active).find(q=>active.id+'#'+q.key===x.selected),[active,x.selected]);
 const group=(draft.constraints??[]).filter(q=>isAssemblyMotion(q.relation?.motion)),ruleCount=rules.filter(q=>q.ok).length;
 const issues=trial?trial.reason:[...new Set([...preview.reason,...(x.error?[x.error]:[])])];
 const status=checking||!current&&!trial?'מתעדכן':shown.ok?'גאומטריה עברה שער':'טיוטה חסומה';
 function action(f:()=>void){setErr('');try{f();setScenario(undefined)}catch(e){setErr((e as Error).message)}}
 function blank(){action(()=>{if(!window.confirm('להתחיל מחבר ריק בטיוטה? ניתן לחזור באמצעות ביטול עריכה.'))return;x.onEdit(()=>({type:'custom',label:'מחבר חופשי חדש',params:{gap:10},comps:[],constraints:[]}));x.onChoose('')})}
 function addRule(q:GeometryConstraint){action(()=>{x.onEdit(c=>upsertRelation(c,q));setLearn(false);setSuggestedRule(undefined)})}
 function removeRule(id:string){action(()=>x.onEdit(c=>({...c,constraints:c.constraints?.filter(q=>q.id!==id)})))}
 async function testScenario(){
  if(busy||checking||!current)return;setBusy(true);setErr('');setScenario(undefined);
  const key=draftKey;await new Promise(r=>setTimeout(r,20));
  try{
   const local=!intentDomain(j.site)?intentLocal(p,m,j.id,{sec,main,angle}):localScenario(p,m,j.id,{sec,main}),q={...local.p,joints:{...local.p.joints,[j.id]:structuredClone(draft)}},model=derive(q,true),after=model.joints.get(j.id);
   if(!after?.b||after.type?.key!==draft.type||after.tuned)throw Error('אותו מחבר לא נבנה בדיוק בתרחיש');
   const reason=[...after.problems,...model.issues.filter(i=>i.severity==='error').map(i=>i.message)];
   if(!after.b.parts.length&&!after.b.bolts.length&&!after.b.welds.length)reason.push('אין רכיבי חיבור');
   setScenario({model,j:after,key,ok:reason.length===0,reason:[...new Set(reason)]});
  }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
 }
 const proposals=useMemo(()=>{
  const cp=x.component;if(!learn||!cp||!b||!eligibleComponent(draft,cp,'assemblyMounted'))return [];
  const ds=datumCatalog(b,surfaces(b)),as=ds.filter(d=>refOwner(d.ref)===cp.id&&(d.ref.kind==='surface'||d.ref.kind==='plateCenter'||d.ref.kind==='plateEdge')),bs=ds.filter(d=>d.part!==active.id+'#'+cp.id&&(d.ref.kind==='profileMid'||d.ref.kind==='worldPlane'||d.ref.kind==='surface'&&/^(sec|main)\./.test(d.ref.key)));
  const existing=draft.constraints??[],mode=existing.find(r=>r.relation?.drive===cp.id)?.relation?.motion??'assemblyMounted';if(!isAssemblyMotion(mode))return [];
  return as.flatMap(a=>bs.flatMap(z=>{const rel={a:a.ref,b:z.ref,type:'offset' as const,offset:0,linearTol:.05,angleTol:.05},r=measureRelation(rel,a,z);if(r.distance===undefined||Math.abs(r.distance)>350||existing.some(q=>q.relation&&JSON.stringify(q.relation.a)===JSON.stringify(a.ref)&&JSON.stringify(q.relation.b)===JSON.stringify(z.ref)))return [];
   if(a.kind==='plane'&&Math.abs(r.angle??0)>.01)return [];
   return[{a,z,offset:r.distance,score:Math.abs(r.distance)+(z.ref.kind==='worldPlane'?10:0),mode}];
  })).sort((a,z)=>a.score-z.score).slice(0,5);
 },[x.component,b,active.id,draft,learn]);
 return <section className={'ap-shell'+(coreOpen?' core-mode':'')+(x.unified?' studio-pro-body':'')}>
 {x.unified?<div className="ap-ribbon studio-pro-tools"><div className="studio-pro-identity"><b>{coreOpen?'עיבוד חומר ומידות מוצק':'הרכבה ואילוצים משותפים'}</b><small>{draft.label??draft.type}</small></div><div className="ap-tools"><button disabled={!editable||!!trial} onClick={()=>action(()=>{x.onEdit(()=>flangeClosureExample(p,j));x.onChoose('')})}><span>▦</span> דוגמת אגפים</button><button disabled={!editable||!!trial} onClick={()=>action(()=>{const c=slottedCoreExample(j);x.onEdit(()=>c);setCoreOpen(true);setCutId(c.coreCuts![0]!.id);setIsolate(false);x.onPick(j.site.sec.id)})}><span>⊏</span> דוגמת חריץ</button></div><div className="ap-ribbon-end"><span className={'ap-badge '+(checking||!current&&!trial?'pending':shown.ok?'ok':'bad')}><i/>{status}</span><button className="ap-darkbtn" disabled={checking||!editable||!!trial} onClick={x.rebuild}>חשב מחדש</button></div></div>:<div className="ap-ribbon">
  <div className="ap-ident"><span className="ap-product">KAYAN<span> / </span>הרכבה ועיבוד חומר</span><h2>{draft.label??'הרכבה ועיבוד חומר'}</h2><small dir="ltr">{j.id} &nbsp;·&nbsp; {active.site.sec.profile}{active.site.main?' / '+active.site.main.profile:''}</small></div>
  <div className="ap-tools"><button className="ap-new" disabled={!editable||!!trial} onClick={blank}><span>＋</span> מחבר חדש</button><div className="ap-tools-group">{(['plate','bolts','angle','stiff'] as const).map(k=><button key={k} disabled={!editable||!!trial} onClick={()=>{setLearn(false);x.onAddComp(k)}}><span aria-hidden>{icons[k]}</span>{names[k]}</button>)}</div><div className="ap-tools-group"><button disabled={!editable||!!trial} onClick={x.onAddVar}><span>ƒx</span> משתנה</button><button disabled={!editable||!!trial} onClick={x.onAddRule}><span>≥</span> משוואת תנאי</button></div><button disabled={!editable||!!trial} onClick={()=>action(()=>x.onEdit(()=>flangeClosureExample(p,j)))}><span>▦</span> דוגמת אגפים</button><button disabled={!editable||!!trial} onClick={()=>action(()=>{const c=slottedCoreExample(j);x.onEdit(()=>c);setCoreOpen(true);setCutId(c.coreCuts![0]!.id);setIsolate(false);x.onPick(j.site.sec.id)})}><span>⊏</span> דוגמת חריץ</button><button aria-pressed={coreOpen} onClick={()=>setCoreOpen(v=>!v)}><span>⟐</span> ליבת גאומטריה</button></div>
  <div className="ap-ribbon-end"><span className={'ap-badge '+(checking||!current&&!trial?'pending':shown.ok?'ok':'bad')}><i/>{status}</span><button className="ap-darkbtn" disabled={checking||!editable||!!trial} onClick={x.rebuild}>חשב מחדש</button></div>
 </div>}
 <div className="ap-main">
  {x.renderTree?x.renderTree(<>{draft.coreCuts?.length? <><h4>עיבוד חומר</h4>{draft.coreCuts.filter(q=>!x.treeQuery?.trim()||[q.id,q.label,q.target].join(' ').toLowerCase().includes(x.treeQuery.trim().toLowerCase())).map(q=><button key={q.id} className="ap-tree-part" aria-pressed={coreOpen&&cutId===q.id} onClick={()=>{setCoreOpen(true);selectCut(q.id)}}><span className="ap-part-icon core-feature">⊏</span><div><b>{q.label}</b><small dir="ltr">{q.id} · {q.target}</small></div></button>)}</>:null}</>,!!trial||busy):<aside className="ap-tree ap-panel">
   <div className="ap-panel-header"><h3>עץ המחבר</h3><span>{draft.comps?.length??0} רכיבים</span></div>
   <label className="ap-name">שם ההגדרה<input aria-label="שם ההרכבה" key={draft.label} defaultValue={draft.label??draft.type} disabled={!editable||!!trial} onBlur={e=>{const v=e.target.value.trim();if(v&&v!==draft.label)x.onEdit(c=>({...c,label:v}))}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
   <h4>אלמנטים קיימים</h4>
   {[active.site.main,active.site.sec].filter(Boolean).map((q,i)=><button key={q!.id} className="ap-tree-part member" aria-pressed={x.selected===q!.id} onClick={()=>x.onPick(q!.id)}><span className="ap-member-icon">I</span><div><b>{q!.id===active.site.sec.id?'אלמנט מחובר':'אלמנט נושא'}</b><small dir="ltr">{q!.profile}</small></div><span>{i===0?'':' '}</span></button>)}
   <h4>רכיבים שהוגדרו</h4>
   {!draft.comps?.length&&<p className="ap-muted">הוסף פלטה או רכיב מסרגל הכלים.</p>}
   {draft.comps?.map(q=>{const on=x.component?.id===q.id,global=group.some(r=>r.relation?.drive===q.id);return <button key={q.id} className="ap-tree-part" aria-pressed={on} onClick={()=>{x.onChoose('comp:'+q.id);setLearn(false)}}><span className={'ap-part-icon '+q.k}>{icons[q.k]}</span><div><b>{q.name}</b><small dir="ltr">{q.id} · {q.on}</small></div>{global&&<span title="משתתף בפתרון משותף" className="ap-linked">↔</span>}</button>})}
   {draft.coreCuts?.length? <><h4>עיבוד חומר</h4>{draft.coreCuts.map(q=><button key={q.id} className="ap-tree-part" aria-pressed={coreOpen&&cutId===q.id} onClick={()=>{setCoreOpen(true);selectCut(q.id)}}><span className="ap-part-icon core-feature">⊏</span><div><b>{q.label}</b><small dir="ltr">{q.id} · {q.target}</small></div></button>)}</>:null}
   <h4>משתנים ומשוואות <span>{draft.vars?.length??0}</span></h4>
   <div className="ap-vars">{draft.vars?.map(q=><button key={q.name} onClick={()=>x.onChoose(q.name)}><b>{q.label}</b><span dir="ltr">{q.name} = {String(q.expr)}</span><em dir="ltr">{num(visibleScope[q.name])}</em></button>)}</div>
   <h4>משוואות בקרה</h4>
   {draft.constraints?.filter(q=>!q.relation).map(q=><button key={q.id} className="ap-cond" onClick={()=>x.onChoose('rule:'+q.id)}>{q.label}<code>{String(q.expr)}</code></button>)}
   <div className="ap-tree-bottom"><button disabled={!editable||!!trial} onClick={x.onAdvanced}>שרטוט ורכיבים</button></div>
  </aside>}
  <main className="ap-center">
   <div className="ap-stats">
    <div className="ap-stat"><span>פלטות</span><b>{b?.plates.length??0}</b><small>{num(metrics['plate.grossKg'])} ק״ג ברוטו</small></div>
    <div className="ap-stat"><span>ברגים</span><b>{b?.bolts.length??0}</b><small>{b?.welds.length??0} רשומות ריתוך</small></div>
    <div className="ap-stat"><span>קשרים ודרישות</span><b>{ruleCount}<small> / {rules.length}</small></b><small>{group.length} אילוצים משותפים</small></div>
    <div className={'ap-stat ap-solver '+(assembly?.status==='blocked'?'bad':'')}><span>דרגה מקומית</span><b>{coreOpen&&b?.dimensionEvidence?b.dimensionEvidence.solve?b.dimensionEvidence.solve.rank+' / '+b.dimensionEvidence.solve.dof:'חסום':assembly?.solve?assembly.solve.rank+' / '+assembly.solve.dof:assembly?.status==='blocked'?'חסום':'–'}</b><small>{coreOpen&&b?.dimensionEvidence?'משוואות מידה בו־זמניות':assembly?.solve?assembly.solve.free+' דרגות חופש נותרו':group.length?'טרם נפתר':'ללא פתרון משותף'}</small></div>
   </div>
   {(err||issues.length>0&&!checking)&&<div className="ap-alert" role="alert"><strong>{trial?'תרחיש מבחן':'אבחון הטיוטה'}</strong><span>{err||issues.join(' · ')}</span></div>}
   {!current&&!trial&&<div className="ap-alert">המבטים מציגים את הבנייה הקודמת; ממתינים לחישוב ההגדרה החדשה.</div>}
   {trial&&<div className="ap-trialbar"><b>תצוגת תרחיש בלבד · לא משנה את הפרויקט</b><span dir="ltr">{sec} / {main}</span><button onClick={()=>setScenario(undefined)}>חזור לצומת האמיתי</button></div>}
   {coreOpen&&<div className="core-proof"><div><b>ליבת גאומטריה · מדידה ממוצק</b><small>חיסור חומר בפועל · ללא אישור ייצור</small></div>{applied&&<button aria-pressed={review} onClick={()=>setReview(v=>!v)}>{review?'חזור להרכבה':'תיק חלק מעובד'}</button>}{applied&&<button aria-pressed={isolate} onClick={()=>setIsolate(v=>!v)}>{isolate?'הצג הרכבה':'בודד חלק מעובד'}</button>}{applied&&cut?.measure&&<div className="core-proof-metrics"><span><b dir="ltr">{num(cut.measure.removed/1000)}</b> סמ״ק הוסרו</span><span><b>{cut.measure.fragments}</b> גושים מוסרים</span><span><b>{cut.measure.retained}</b> חלק נשאר</span>{cut.fit&&<span><b dir="ltr">{num(cut.fit.after)}</b> ממ״ק חפיפה</span>}<span><b dir="ltr">{num(cut.resolution?.depth)}</b> מ״מ עומק</span></div>}{b?.dimensionEvidence?.status==='solved'&&<div className="core-dim-strip" dir="ltr">{b.dimensionEvidence.variables.map(q=><span key={q.name}>{q.name} = <b>{num(q.value)} mm</b></span>)}<span>rank {b.dimensionEvidence.solve?.rank}/{b.dimensionEvidence.solve?.dof}</span></div>}{cut&&<small className={cut.status==='solved'?'arc-ok':'arc-bad'}>{cut.message}</small>}</div>}
   {review&&coreOpen&&applied&&shown.ok&&current&&cut?.resolution&&shown.model.byId.get(cut.resolution.target)?<PreviewPartReview member={shown.model.byId.get(cut.resolution.target)!}/>:<GeometryWorkspace coreCut={coreOpen&&applied?cut?.resolution:undefined} isolate={coreOpen&&isolate&&applied?cut?.resolution?.target:undefined} key={trial?'scenario':'real'} globalMode model={shown.model} j={active} draft={draft} selected={x.selected} editable={canEdit} onPick={x.onPick} onAdd={addRule} onTest={(q,signal)=>testRelation(p,m,j.id,draft,q,signal)} selectedRelation={x.selectedRelation} suggestedRelation={suggestedRule} onRemove={removeRule} onEditRule={id=>x.onChoose('rule:'+id)} onDetail={x.onDetail} onMove={x.onMove} onFit={x.onFit} onDropFit={x.onDropFit} scope={visibleScope}/>}
   <div className="ap-verify">
    <div className="ap-panel-header"><h3>ביקורת נמדדת</h3><button aria-pressed={showAudit} onClick={()=>setShowAudit(v=>!v)}>{showAudit?'הסתר פירוט':'פירוט בדיקות'}</button></div>
    <div className="ap-check-summary"><span className={shown.ok?'ap-tick':'ap-cross'}>{shown.ok?'✓':'!'}</span><b>{shown.ok?'שער בנייה נקי':'קיים חסם בנייה'}</b><span>· {rules.length} דרישות · {evidence?.bolts.length??0} עקיבות ברגים</span></div>
    {assembly&&<div className="ap-solve-detail"><b>{assembly.message}</b>{assembly.solve&&<><span>שארית מנורמלת {assembly.solve.residual.toExponential(2)} · {assembly.solve.iterations} איטרציות</span><table><thead><tr><th>רכיב</th><th>דרגות מותרות</th><th>תנועה מ״מ</th><th>סיבוב °</th></tr></thead><tbody>{assembly.bodies.map(q=><tr key={q.id}><td>{q.id}</td><td>{q.dof}</td><td>{num(q.shift)}</td><td>{num(q.angle)}</td></tr>)}</tbody></table></>}</div>}
    {showAudit&&<><table className="ap-audit-table"><thead><tr><th>דרישה</th><th>מצב</th><th>נמדד</th></tr></thead><tbody>{rules.map(q=><tr key={q.id}><td>{q.label}</td><td className={q.ok?'arc-ok':'arc-bad'}>{q.ok?'מתקיים':'נכשל'}</td><td>{q.detail}</td></tr>)}</tbody></table>{evidence&&<><h4>שכבות ברגים בפועל</h4><div className="ap-stack-list">{evidence.bolts.map(q=><div key={q.id}><bdi>{q.id}</bdi><div>{q.measured.map((m,i)=><span key={i} title={String(m.to-m.from)}>{m.part} · {num(m.to-m.from)}</span>)}</div><small className={q.status==='match'?'arc-ok':q.status==='mismatch'?'arc-bad':''}>{q.status==='match'?'תואם':q.status==='mismatch'?'פער':'לא נבדק'}</small></div>)}</div></>}
    <p className="ap-muted">לא נבדקו באופן מלא: עמידות, קשיחות, מגע וריתוך רציף, נגישות כלי עבודה, רצף הרכבה ואישור ייצור.</p></>}
   </div>
  </main>
  <aside className="ap-inspector ap-panel">
   <div className="ap-panel-header"><h3>מאפיינים</h3><span>{x.component?.id??'בחירה'}</span></div>
   {coreOpen?<CoreEditor draft={draft} j={active} selected={cutId} select={selectCut} disabled={!canEdit} onEdit={x.onEdit}/>:trial?<div className="ap-muted">העריכה נעולה בתרחיש מבחן. חזור לצומת האמיתי כדי לערוך.</div>:x.inspector}
   {!coreOpen&&plate&&!shown.model.byId.get(active.id+'#'+plate.key)?.machining?.length&&<div className="ap-plate-card"><h4>מתאר פלטה בפועל</h4><PlateDrawing plate={plate}/><div dir="ltr">{num(plate.width)} × {num(plate.height)} × {plate.t} mm</div><small>קדחים: {plate.holes.length} · שפה: {plate.edgeMin===undefined?'–':num(plate.edgeMin)+' mm'}</small></div>}
   {!coreOpen&&!!x.component&&canEdit&&<div className="ap-learn"><button aria-pressed={learn} onClick={()=>setLearn(v=>!v)}>זהה קשרים אפשריים מהרכיב</button>{learn&&<><small>הצעות לפי מרחק וכיוון נמדדים. אימוץ שומר על המידה הנוכחית; אין הוכחת מגע או התאמה.</small>{proposals.length?proposals.map((q,i)=><button className="ap-suggest" key={i} onClick={()=>{const id=uid('ac').replace(/[^A-Za-z0-9_]/g,'_'),offset=Math.round(q.offset*1000)/1000;setSuggestedRule({id,label:q.a.name+' / '+q.z.name,expr:relationSymbol(id,q.mode),relation:{a:q.a.ref,b:q.z.ref,offset,type:'offset',linearTol:.05,angleTol:.05,drive:x.component!.id,motion:q.mode}})}}><b>{q.z.name}</b><small>{q.a.name} · {num(q.offset)} מ״מ</small><span>+ הוסף קשר</span></button>):<small>אין הצעה בתחום הנתמך לרכיב זה.</small>}</>}</div>}
   <div className="ap-test"><div className="ap-panel-header"><h3>שימוש חוזר</h3></div><p>בדוק את אותה הגדרה על חתכים אחרים, ללא החלפת רכיבים.</p><label>מחובר<ProfileControl label="חתך מבחן מחובר" value={sec} disabled={busy||checking} onChange={pickedProfile=>{setSec(pickedProfile);setScenario(undefined)}} only={profileOptions(j.site.sec.profile)}/></label>{j.site.main&&<label>נושא<ProfileControl label="חתך מבחן נושא" value={main} disabled={busy||checking} onChange={pickedProfile=>{setMain(pickedProfile);setScenario(undefined)}} only={profileOptions(j.site.main.profile)}/></label>}
   {!intentDomain(j.site)&&<label>שיפוע °<input aria-label="שיפוע מבחן" type="number" min="-30" max="30" value={Number.isFinite(angle)?angle:''} onChange={e=>{setAngle(e.target.valueAsNumber);setScenario(undefined)}}/></label>}
   <button disabled={busy||checking||!current} onClick={()=>void testScenario()} className="ap-primary">{busy?'בונה תרחיש…':'בדוק שינוי חתך'}</button>{trial&&<button onClick={()=>setScenario(undefined)}>חזרה למקור</button>}</div>
   <div className="ap-footer-inspector"><button className="ap-primary" disabled={!current||!preview.ok||!editable||!!trial||checking} onClick={x.verify}>בדוק לשמירה בספרייה</button><small>שמירה והחלה ידרשו את שערי הבדיקה המקוריים.</small></div>
  </aside>
 </div>
 <div className="ap-bottom"><span><i/> {trial?'תרחיש מקומי ללא כוחות':'הגדרה מקומית · לא שונתה בפרויקט'}</span><span>mm / degree</span><span>אימות גאומטרי בלבד · אין אישור לייצור</span></div>
 </section>;
}
