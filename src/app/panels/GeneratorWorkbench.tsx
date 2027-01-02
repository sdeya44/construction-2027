import {ProfileControl} from '../ui/kit';
import {useEffect,useMemo,useState} from 'react';
import type {ConnChoice,DimensionDrive,FeatureDrive,GeometryConstraint,Val} from '../../model/types';
import type {JointState} from '../../connect/engine';
import {driveNodes,parameterScope,combinedDrives} from '../../connect/parametric';
import {evaluateGraph,references} from '../../core/equations';
import {evalExpr,type Vars} from '../../core/expr';
import {compVars} from '../../connect/comps';
import {featureId,featureMetrics,plateSize,weldOwner,localOwner,cutKey,constraintResults,recipeScope} from '../../connect/recipe';
import {detailKey,isStudio} from '../../connect/studio';
import {derive} from '../../connect/engine';
import {aroundJoint} from '../../connect/design';
import {catalogNames,tryProfile} from '../../profiles/library';
import {planUnifiedBatch} from '../batch';
import {withBasis} from '../../checks/code';
import {applyStudio,loadForm,probeConnector,useLink,openEditor,ask} from '../connector';
import {get,setUi,useStore} from '../store';
import * as A from '../actions';
import {Btn,Seg} from '../ui/kit';
import {CompsTab} from './StudioTabs';
import {uid} from '../../core/ids';

type Mode='parts'|'add'|'equations'|'checks';
const val=(s:string):Val=>/^-?\d+(\.\d+)?$/.test(s.trim())?Number(s):s.trim();
const round=(x:number)=>Number.isFinite(x)?String(Math.round(x*100)/100):'—';
const LABEL:Record<string,string>={width:'רוחב מקומי X',height:'גובה מקומי Y',dx:'הסטה X',dy:'הסטה Y',throat:'גרון ריתוך',offset:'הסטה בכיוון נורמל'};
type Feature={kind:FeatureDrive['kind'];key:string;name:string;id?:string;owner?:string;fields:{key:FeatureDrive['field'];value:number}[];info:string};

function features(j:JointState):Feature[]{
 const b=j.b;if(!b)return [];
 return [
  ...b.plates.map(p=>{const d=plateSize(p);return {kind:'plate' as const,key:p.key,name:p.desc,id:p.id,fields:[{key:'width' as const,value:d.width},{key:'height' as const,value:d.height}],info:`${round(d.width)} × ${round(d.height)} × ${p.t}`}}),
  ...b.bolts.map(p=>{const k=p.id.slice(j.id.length+1),editable=b.boltRefs.some(q=>q.key===k);return {kind:'bolt' as const,key:k,name:p.standard==='עוגן'?'עוגן':'בורג',id:p.id+'.S',owner:p.holesIn.map(id=>localOwner(b,id)).join('|'),fields:editable?[{key:'dx' as const,value:0},{key:'dy' as const,value:0}]:[],info:`M${p.d} · ${p.grip} mm`}}),
  ...b.welds.map(w=>({kind:'weld' as const,key:w.id.slice(j.id.length+1),name:'ריתוך',owner:weldOwner(b,w),fields:w.type==='fillet'?[{key:'throat' as const,value:w.a}]:[],info:`a=${w.a} · L=${round(w.length)}`})),
  ...b.cuts.map(c=>({kind:'cut' as const,key:cutKey(b,c),name:'חיתוך מישור',id:c.memberId,fields:c.saddle?[]:[{key:'offset' as const,value:0}],info:cutKey(b,c)})),
 ];
}
const names:Record<Feature['kind'],string>={plate:'פלטות',bolt:'ברגים ועוגנים',weld:'ריתוכים',cut:'חיתוכים'};
const scopeLabel=(k:string)=>({'sec.h':'גובה המחובר','sec.b':'רוחב המחובר','sec.tw':'עובי גוף המחובר','sec.tf':'עובי אגף המחובר','sec.r':'רדיוס המחובר','main.h':'גובה הנושא','main.b':'רוחב הנושא','main.tw':'עובי גוף הנושא','main.tf':'עובי אגף הנושא','main.r':'רדיוס הנושא','joint.angle':'זווית הצומת','raw':'מידה מקורית'} as Record<string,string>)[k]??k;

/** Click a measured reference, build an expression, view its output before saving. */
function ExpressionPad({expr,setExpr,scope,placeholder='sec.h + 40'}:{expr:string;setExpr:(v:string)=>void;scope:Vars;placeholder?:string}){
 const [search,setSearch]=useState('');
 const keys=Object.keys(scope).filter(k=>k.toLowerCase().includes(search.toLowerCase())||scopeLabel(k).includes(search)).slice(0,40);
 return <div className="rw-pad">
  <input className="txt rw-expression" aria-label="משוואה" dir="ltr" value={expr} placeholder={placeholder} onChange={e=>setExpr(e.target.value)}/>
  <div className="rw-operators" dir="ltr">{['+','−','×','÷','(',')','>=','<=','==','r5(','max(','min('].map(o=><button type="button" key={o} onClick={()=>setExpr(expr+ (o==='−'?'-':o))}>{o}</button>)}<button type="button" onClick={()=>setExpr('')}>⌫</button></div>
  <details open><summary>מקורות גאומטריים ופרמטרים</summary><input className="txt rw-search" placeholder="חיפוש מקור" aria-label="חיפוש מקור" value={search} onChange={e=>setSearch(e.target.value)}/>
   <div className="rw-sources">{keys.map(k=><button type="button" key={k} title={k} onClick={()=>setExpr(/^[-+]?\d+(\.\d+)?$/.test(expr.trim())?k:expr+k)}><span>{scopeLabel(k)}</span><bdi>{round(scope[k]!)} {k==='joint.angle'?'°':''}</bdi><code>{k}</code></button>)}</div>
  </details>
 </div>;
}
function DriveEditor({initial,scope,current,disabled,preview,onSave,onRemove}:{initial?:DimensionDrive;scope:Vars;current:number;disabled?:boolean;preview:(d:DimensionDrive)=>{value?:number;err?:string};onSave:(d:DimensionDrive)=>void;onRemove:()=>void}){
 const [expr,setExpr]=useState(String(initial?.expr??current)),[min,setMin]=useState(initial?.min===undefined?'':String(initial.min)),[max,setMax]=useState(initial?.max===undefined?'':String(initial.max)),[locked,setLocked]=useState(!!initial?.locked);
 const d:DimensionDrive={expr:val(expr),...(min.trim()?{min:val(min)}:{}),...(max.trim()?{max:val(max)}:{}),...(locked?{locked:true}:{})};
 const p=expr.trim()?preview(d):{err:'נדרש ערך או משוואה'};
 let refs:string[]=[];try{refs=references(d.expr)}catch{/* invalid preview */}
 return <div className="rw-editor">
  <div className="rw-mode"><span>ערך נוכחי <bdi>{round(current)}</bdi></span><label><input type="checkbox" checked={locked} onChange={e=>{setLocked(e.target.checked);if(e.target.checked)setExpr(String(p.value??current));}}/> נעילה למספר</label></div>
  <ExpressionPad expr={expr} setExpr={setExpr} scope={scope}/>
  <div className="rw-limits"><label>מינימום<input className="txt" aria-label="מינימום" dir="ltr" placeholder="ללא" value={min} onChange={e=>setMin(e.target.value)}/></label><label>מקסימום<input className="txt" aria-label="מקסימום" dir="ltr" placeholder="ללא" value={max} onChange={e=>setMax(e.target.value)}/></label></div>
  {refs.length>0&&<div className="rw-chain" dir="ltr">{refs.map(r=><span key={r}>{r}</span>)}<i>→</i><strong>{p.err?'?':round(p.value!)}</strong></div>}
  <div role="status" className={'rw-result '+(p.err?'invalid':'valid')}>{p.err??'תוצאה מחושבת: '+round(p.value!)}</div>
  <div className="chips"><Btn kind="main" disabled={disabled||!!p.err} onClick={()=>onSave(d)}>שמור משוואה</Btn>{initial&&<Btn kind="ghost" disabled={disabled} onClick={onRemove}>הסר משוואה</Btn>}</div>
 </div>;
}
function Graph({equations,scope,onPick}:{equations:Record<string,DimensionDrive>;scope:Vars;onPick:(key:string)=>void}){
 const r=evaluateGraph(scope,driveNodes(equations)),keys=Object.keys(equations);
 return <div className="rw-graph"><div className="rw-graph-header"><b>מפת תלות</b><small>{keys.length} משוואות · {r.edges.length} קשרים</small></div>
  {!keys.length?<p className="note">בחר מידה למטה והוסף קשר. הקשרים יופיעו כאן לפי מקורותיהם.</p>:keys.map(k=>{const id='p.'+k,dep=r.edges.filter(e=>e.to===id).map(e=>e.from);return <div key={k} className="rw-graph-line" dir="ltr"><div>{[...new Set(dep)].map(x=><button type="button" key={x} disabled={!x.startsWith('p.')||!equations[x.slice(2)]} onClick={()=>onPick(x.slice(2))}>{x}</button>)}{!dep.length&&<span>constant</span>}</div><svg viewBox="0 0 36 22" aria-hidden><path d="M1 11H33M26 5L33 11 26 17"/></svg><button type="button" className={r.errors[id]?'invalid':'target'} onClick={()=>onPick(k)}><b>{k}</b><small>{r.errors[id]?'שגיאה':round(r.values[id]!)}</small>{equations[k]?.locked&&<span>🔒</span>}</button></div>})}
 </div>;
}

export function GeneratorWorkbench({j,onCatalog}:{j:JointState;onCatalog:()=>void}){
 const p=useStore(s=>s.p),making=useStore(s=>s.ui.making?.id===j.id),partId=useStore(s=>s.ui.partId),busy=useStore(s=>s.busy),link=useLink(),[mode,setMode]=useState<Mode>('parts'),[query,setQuery]=useState(''),[sel,setSel]=useState(''),[field,setField]=useState<FeatureDrive['field']>('width'),[dim,setDim]=useState(''),[saving,setSaving]=useState(false);
 const c=A.current(j.id),cad=isStudio(c?.type),key=c?.studio?withBasis(p.basis,()=>detailKey(j.site,c.studio!)):'',form=link.forms[key],drives=(cad?c?.studio?.drives:c?.drives)??{},items=useMemo(()=>features(j),[j]);
 const selected=items.find(x=>x.kind+':'+x.key===sel),f=selected?.fields.find(x=>x.key===field);
 useEffect(()=>{if(cad)void probeConnector()},[cad]);
 useEffect(()=>{if(making)setMode('add')},[making]);
 useEffect(()=>{document.querySelector('.side .panel')?.scrollTo(0,0);if(mode==='equations'||mode==='checks')setUi({partId:null,put:null});},[mode]);
 useEffect(()=>{if(cad&&link.state==='on'&&!form&&!link.errors[j.id])void loadForm(j.id)},[cad,key,link.state,!!form]);
 useEffect(()=>{if(!partId)return;const q=items.find(x=>x.id===partId||x.kind==='bolt'&&partId.startsWith(j.id+'#'+x.key+'.'));if(q){setSel(q.kind+':'+q.key);setField(q.fields[0]?.key??'width');}},[partId]);
 const canEdit=!!c&&!busy&&!saving,params=useMemo(()=>{
  if(cad){const model=c?.studio?.model as {params?:Record<string,{v?:unknown}>}|undefined;return {...Object.fromEntries(Object.entries(model?.params??{}).flatMap(([k,v])=>typeof v.v==='number'?[[k,v.v]]:[])),...c?.studio?.params};}
  try{return j.type?{...j.type.defaults(j.site),...c?.params}:j.params;}catch{return j.params;}
 },[j,c,cad]);
 const graphDrives=!cad&&j.type?combinedDrives(j.type,c??undefined):drives;
 const scope=parameterScope(j.site,params),effective={...scope,...evaluateGraph(scope,driveNodes(graphDrives)).values};
 let featureEnv:Vars;try{featureEnv=recipeScope(j.site,j.params,c??undefined)}catch{featureEnv=parameterScope(j.site,j.params)}
 const metrics=j.b?featureMetrics(j.b):{},constraintScope={...featureEnv,...metrics};
 const dims=cad?(form?.params??[]).map(d=>({key:d.k,label:d.l,value:d.v})):j.type?.params.filter(d=>['mm','int','bolt'].includes(d.kind)).map(d=>({key:d.key,label:d.label,value:Number(j.params[d.key])}))??[];
 // Keep already-authored equations reachable even when a CAD parameter list is temporarily offline.
 for(const k of Object.keys(drives))if(!dims.some(d=>d.key===k))dims.push({key:k,label:k,value:effective['p.'+k]??0});
 const active=dims.find(x=>x.key===dim);
 const update=(f:(x:ConnChoice)=>ConnChoice)=>A.patchJoint(j.id,f);
 const storeDrive=async(k:string,d:DimensionDrive|null)=>{
  if(!c||!canEdit)return;
  const next={...drives};if(d)next[k]=d;else delete next[k];
  if(cad){if(!c.studio)return;setSaving(true);try{await applyStudio([j.id],{...c,studio:{...c.studio,drives:next}})}finally{setSaving(false)}}else update(x=>{const links={...x.links};delete links[k];return {...x,drives:next,links,locked:(x.locked??[]).filter(v=>v!==k)}});
 };
 const select=(x:Feature)=>{setSel(x.kind+':'+x.key);setField(x.fields[0]?.key??'width');if(x.id)setUi({partId:x.id});};
 const feature=selected&&f?{kind:selected.kind,key:selected.key,field:f.key,...(selected.owner?{owner:selected.owner}:{})}:null,featureRule=feature&&c?.featureDrives?.find(x=>featureId(x)===featureId(feature));
 const featureSave=(d:DimensionDrive|null)=>{if(!feature)return;update(x=>({...x,featureDrives:[...(x.featureDrives??[]).filter(v=>featureId(v)!==featureId(feature)),...(d?[{...feature,drive:d}]:[])]}));};
 // Raw value comes from the template before drive application. For existing drives raw is recorded during assembly.
 const raw=feature&&j.b?.featureRaw[featureId(feature)]!==undefined?j.b.featureRaw[featureId(feature)]!:f?.value??0;
 return <div className="recipe-workbench">
  <div className="rw-title"><div><small>עריכה ישירה</small><h3>{c?.label??j.type?.name??'בחר סוג מחבר'}</h3><p dir="ltr">{j.site.sec.profile}{j.site.main?' / '+j.site.main.profile:''}</p></div><div className="rw-head-actions"><button className="rw-library" type="button" onClick={onCatalog}>ספרייה</button>{cad&&<button className="rw-library" type="button" disabled={link.state!=='on'||!!Object.keys(drives).length||saving} onClick={()=>openEditor(j.id)}>מבנה מתקדם</button>}</div></div>
  <div className="rw-stats">{(['plate','bolt','weld','cut'] as const).map(k=><button type="button" key={k} onClick={()=>{setMode('parts');setQuery(names[k])}}><b>{items.filter(x=>x.kind===k).length}</b><small>{names[k]}</small></button>)}</div>
  <Seg label="מחולל פרמטרי" value={mode} onChange={v=>{setMode(v);setQuery('')}} options={[{v:'parts',label:'רכיבים'},{v:'add',label:'יצירה'},{v:'equations',label:'משוואות'},{v:'checks',label:'אילוצים'}]}/>
  {mode==='parts'&&<>
    <div className="rw-bar"><input className="txt" value={query} placeholder="חיפוש רכיב או מזהה" aria-label="חיפוש רכיב" onChange={e=>setQuery(e.target.value)}/><Btn small onClick={()=>setMode('add')}>+ רכיב</Btn></div>
    <div className="rw-tree">{(['plate','bolt','weld','cut'] as const).map(k=>{const list=items.filter(x=>x.kind===k&&[x.name,x.key,names[k]].join(' ').toLowerCase().includes(query.toLowerCase()));return list.length>0&&<details key={k} open={k==='plate'||!!query||selected?.kind===k}><summary>{names[k]} <span>{list.length}</span></summary>{list.map(x=><button type="button" className="rw-feature" key={x.key} aria-pressed={sel===x.kind+':'+x.key} onClick={()=>select(x)}><span><b>{x.name}</b><code>{x.key}</code></span><bdi>{x.info}</bdi>{c?.featureDrives?.some(q=>q.kind===x.kind&&q.key===x.key)&&<i>ƒx</i>}</button>)}</details>})}</div>
    {selected&&<section className="rw-feature-edit"><h4>{selected.name} <bdi>{selected.key}</bdi></h4>{!selected.fields.length?<p className="note">הרכיב הזה נשלט מתבנית החיבור. לשינוי עובי, כמות או מבנה השתמש במשוואות או בעריכת התבנית.</p>:<>
      <div className="chips">{selected.fields.map(x=><Btn key={x.key} small on={field===x.key} onClick={()=>setField(x.key)}>{LABEL[x.key]}</Btn>)}</div>
      {f&&<DriveEditor key={sel+field+JSON.stringify(featureRule?.drive)} initial={featureRule?.drive} current={featureRule?raw:f.value} scope={{...featureEnv,raw}} disabled={!canEdit} preview={d=>{const r=evaluateGraph({...featureEnv,raw},{result:d});return {value:r.values.result,err:r.errors.result}}} onSave={featureSave} onRemove={()=>featureSave(null)}/>}
      <p className="note">עריכה ישירה על הגאומטריה הקיימת מחייבת בדיקה מחדש של מגע, קדחים וחוזק. עובי פלטה וקוטר בורג נשלטים דרך התבנית או רכיב מותאם.</p>
    </>}</section>}
    {!!c?.featureDrives?.length&&<details className="rw-comps" open={!items.length||!!j.error}><summary>משוואות רכיבים שמורות ({c.featureDrives.length})</summary><div className="rw-sub">{c.featureDrives.map(q=><div className="rw-authored" key={featureId(q)}><button type="button" disabled={!items.some(v=>v.kind===q.kind&&v.key===q.key)} onClick={()=>{const x=items.find(v=>v.kind===q.kind&&v.key===q.key);if(x){select(x);setField(q.field)}}}><bdi>{q.key} · {LABEL[q.field]}</bdi><code>{q.drive.expr}</code></button><Btn small kind="danger" disabled={!canEdit} onClick={()=>update(x=>({...x,featureDrives:x.featureDrives?.filter(v=>featureId(v)!==featureId(q))}))}>הסר</Btn></div>)}</div></details>}
    {!items.length&&<p className="note">אין רכיבים. בחר תבנית או התחל מפרט חופשי.</p>}
  </>}
  {mode==='add'&&<><div className="rw-bar"><Btn kind="main" onClick={()=>{const old=get().p.joints[j.id]??null;if(c?.type!=='custom'&&!window.confirm('להחליף את הפרט הקיים בפרט חופשי? אפשר לבטל.'))return;A.setJoint([j.id],{type:'custom'});setUi({making:{id:j.id,before:old}})}} disabled={!canEdit||j.family==='cross'||j.family==='fly'||j.family==='hang'}>התחלה מפרט חופשי</Btn><Btn onClick={onCatalog}>בסיס מוכן</Btn></div><CompsTab j={j} ed={A.jointEditor(j.id)} place/></>}
  {mode==='equations'&&<>
    <Graph equations={graphDrives} scope={scope} onPick={setDim}/>
    {cad&&link.state!=='on'&&<p className="note">לחישוב תבנית CAD מחדש צריך להפעיל את השירות המקומי. ניתן לערוך רכיבים בפרטים שכבר חושבו.</p>}
    {cad&&link.errors[j.id]&&<p className="bad-t">{link.errors[j.id]}</p>}
    <label className="rw-dim-select">מידה להנעה<select aria-label="מידה להנעה" value={dim} onChange={e=>setDim(e.target.value)}><option value="">בחר מידה…</option>{dims.map(x=><option value={x.key} key={x.key}>{x.label} ({x.key}) · {round(x.value)}{drives[x.key]?' ƒx':''}</option>)}</select></label>
    {active&&<DriveEditor key={dim+JSON.stringify(graphDrives[dim])} initial={graphDrives[dim]} current={active.value} scope={effective} disabled={!canEdit||cad&&link.state!=='on'} preview={d=>{const r=evaluateGraph(scope,driveNodes({...graphDrives,[dim]:d}));const err=Object.entries(r.errors).map(([k,e])=>k+': '+e).join('; ');return {value:r.values['p.'+dim],err:err||undefined}}} onSave={d=>void storeDrive(dim,d)} onRemove={()=>void storeDrive(dim,null)}/>}
    <p className="note">משוואות חד־כיווניות. <bdi>sec.h</bdi> = גובה המחובר; <bdi>main.h</bdi> = גובה הנושא; <bdi>p.t</bdi> = פרמטר אחר. בפרטי CAD, ערכי ברירת מחדל שאינם מוצמדים אינם מקורות קבועים. צור משוואה/ערך עבורם תחילה.</p>
    <details className="rw-comps"><summary>משוואות רכיבים ומשתנים מותאמים</summary><ComponentEquations j={j}/></details>
  </>}
  {mode==='checks'&&<><ConstraintEditor j={j} c={c} scope={constraintScope} disabled={!canEdit}/><Perturbation j={j} c={c}/></>}

 </div>;
}

function ComponentEquations({j}:{j:JointState}){
 const c=A.current(j.id),scope=compVars(j.site,j.params,c??undefined),[target,setTarget]=useState(''),[expr,setExpr]=useState(''),[newName,setNewName]=useState('');
 const choices=[...(c?.vars??[]).map(v=>({id:'var:'+v.name,label:v.label||v.name,value:v.expr})),...(c?.comps??[]).flatMap(q=>Object.entries(q).filter(([k,v])=>['x','y','w','h','t','a','rot','snip','n','step','nx','ny','px','py','d','len','when'].includes(k)&&(typeof v==='number'||typeof v==='string')).map(([k,v])=>({id:'comp:'+q.id+':'+k,label:q.name+' '+q.id+'.'+k,value:v as Val})))];
 const selected=choices.find(q=>q.id===target);
 let result='',err='';if(expr.trim())try{result=round(evalExpr(val(expr),scope))}catch(e){err=(e as Error).message}
 const save=()=>{if(!target||!expr.trim()||err)return;A.patchJoint(j.id,x=>{const [kind,id,k]=target.split(':');if(kind==='var')return {...x,vars:x.vars?.map(q=>q.name===id?{...q,expr:val(expr)}:q)};return {...x,comps:x.comps?.map(q=>q.id===id?{...q,[k!]:val(expr)}:q)};});};
 return <div className="rw-sub"><select aria-label="רכיב או משתנה" value={target} onChange={e=>{setTarget(e.target.value);setExpr(String(choices.find(q=>q.id===e.target.value)?.value??''))}}><option value="">בחר שדה</option>{choices.map(q=><option key={q.id} value={q.id}>{q.label}</option>)}</select>{selected&&<><ExpressionPad expr={expr} setExpr={setExpr} scope={scope}/><div className={'rw-result '+(err?'invalid':'valid')}>{err||result}</div><Btn small kind="main" onClick={save} disabled={!!err||!expr.trim()}>עדכן שדה</Btn></>}
 <div className="rw-bar"><input className="txt" dir="ltr" placeholder="שם משתנה, e.g. clearance" value={newName} onChange={e=>setNewName(e.target.value)}/><Btn small disabled={!/^[A-Za-z_][A-Za-z0-9_]*$/.test(newName)||Object.keys(scope).some(k=>k.toLowerCase()===newName.toLowerCase())||newName.toLowerCase()==='pi'} onClick={()=>{A.patchJoint(j.id,x=>({...x,vars:[...x.vars??[],{name:newName,label:newName,expr:100}]}));setTarget('var:'+newName);setExpr('100');setNewName('')}}>+ משתנה</Btn></div></div>;
}
function ConstraintEditor({j,c,scope,disabled}:{j:JointState;c:ConnChoice|null;scope:Vars;disabled:boolean}){
 const [label,setLabel]=useState(''),[expr,setExpr]=useState(''),[id,setId]=useState<string|null>(null),rows=j.b?constraintResults(j.b,j.params,c??undefined):[];
 const reset=()=>{setId(null);setLabel('');setExpr('')};
 const check=()=>{try{return {state:evalExpr(val(expr),scope)===1?'מתקיים':'לא מתקיים',valid:true}}catch(e){return {state:(e as Error).message,valid:false}}};
 const preview=expr.trim()?check():{state:'בחר מקורות והגדר תנאי, לדוגמה sec.h <= 400',valid:false};
 const update=(q:GeometryConstraint|null)=>A.patchJoint(j.id,x=>({...x,constraints:[...(x.constraints??[]).filter(r=>r.id!==id),...(q?[q]:[])]}));
 return <div className="rw-constraints"><h4>כללים שהפרט חייב לקיים</h4>{(c?.constraints??[]).map(q=>{const r=rows.find(x=>x.id===q.id);return <button type="button" className="rw-constraint" key={q.id} onClick={()=>{setId(q.id);setLabel(q.label);setExpr(String(q.expr))}}><span className={r?.ok?'valid':'invalid'}>{r?.ok?'תקין':'חסום'}</span><b>{q.label}</b><code>{q.expr}</code></button>})}
 <div className="rw-editor"><input className="txt" aria-label="שם אילוץ" placeholder="שם הכלל, למשל רוחב פלטה מינימלי" value={label} onChange={e=>setLabel(e.target.value)}/><ExpressionPad expr={expr} setExpr={setExpr} scope={scope} placeholder="plate.count >= 1"/><div className={'rw-result '+(preview.state==='מתקיים'?'valid':'invalid')}>{preview.state}</div>
 <div className="chips"><Btn kind="main" disabled={disabled||!label.trim()||!preview.valid} onClick={()=>{update({id:id??uid('rule'),label:label.trim(),expr:val(expr)});reset()}}>שמור אילוץ</Btn>{id&&<><Btn kind="danger" small onClick={()=>{update(null);reset()}}>מחק אילוץ</Btn><Btn small onClick={reset}>חדש</Btn></>}</div></div>
 <p className="note">האילוץ אינו מזיז חלקים כדי לתקן עצמו. אם הוא נכשל, הפרט נחסם בבדיקת הגאומטריה. אפשר להוסיף תנאי גם כאשר הוא נכשל כדי לסמן מה נדרש לתקן.</p>
 {j.problems.length>0&&<div className="alert bad">{j.problems.map((p,i)=><p key={i}>{p}</p>)}</div>}
 </div>
}

/** Non-destructive geometry test at a different section, invoking the very same transaction. */
function Perturbation({j,c}:{j:JointState;c:ConnChoice|null}){
 const p=useStore(s=>s.p),[sec,setSec]=useState(j.site.sec.profile),[main,setMain]=useState(j.site.main?.profile??''),[running,setRunning]=useState(false),[result,setResult]=useState<{bad:string[];summary:string}|null>(null);
 const options=(n:string)=>{const f=tryProfile(n)?.family;return [...new Set([n,...catalogNames().find(g=>g.family===f)?.names??[]])]};
 const run=async()=>{if(!c)return;setRunning(true);setResult(null);try{
  const local=aroundJoint({...p,loads:{},forces:null},j),test={...local,elements:local.elements.map(e=>e.id===j.site.sec.id?{...e,profile:sec}:e.id===j.site.main?.id?{...e,profile:main}:e)};
  const model=derive(test);if(!model.joints.has(j.id))throw Error('לא זוהה אותו צומת עם החתכים החדשים');
  const r=await planUnifiedBatch(test,model,[j.id],c,isStudio(c.type)&&await probeConnector()?ask:undefined);
  const after=r.blockers.length?null:derive(r.next).joints.get(j.id);
  setResult({bad:r.blockers,summary:after?`${after.plates.length} פלטות, ${after.b?.bolts.length??0} ברגים. ${Object.entries(after.params).filter(([k,v])=>j.params[k]!==v).slice(0,6).map(([k,v])=>k+': '+j.params[k]+' → '+v).join(' · ')}`:'הבדיקה לא הושלמה'});
 }catch(e){setResult({bad:[(e as Error).message],summary:'חישוב לא הושלם'})}finally{setRunning(false)}};
 return <details className="rw-comps"><summary>בדיקת שינוי חתכים (ללא שינוי בפרויקט)</summary><div className="rw-sub"><label className="rw-dim-select">האלמנט המחובר<ProfileControl label="האלמנט המחובר" value={sec} only={options(j.site.sec.profile)} onChange={v=>{setSec(v);setResult(null)}}/></label>{j.site.main&&<label className="rw-dim-select">האלמנט הנושא<ProfileControl label="האלמנט הנושא" value={main} only={options(j.site.main.profile)} onChange={v=>{setMain(v);setResult(null)}}/></label>}<Btn kind="main" disabled={!c||running||sec===j.site.sec.profile&&main===(j.site.main?.profile??'')} onClick={()=>void run()}>{running?'בודק…':'בדוק חתכים חלופיים'}</Btn>{result&&<div className={'rw-result '+(result.bad.length?'invalid':'valid')}>{result.bad.length?result.bad.join(' · '):'הפרט נבנה בבדיקות הזמינות. '+result.summary}</div>}<p className="note">הבדיקה גאומטרית בלבד, ללא עומסים. אינה משנה את הפרויקט או מאשרת ייצור.</p></div></details>;
}
