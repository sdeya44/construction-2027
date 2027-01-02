import {useState} from 'react';
import type {ConnChoice,CoreCut,CoreDatum,CoreDimensions,Val} from '../../model/types';
import type {JointState} from '../../connect/engine';
import {uid} from '../../core/ids';
import {getProfile} from '../../profiles/library';
const num=(n:number|undefined)=>n===undefined?'–':Number(n.toFixed(3)).toLocaleString('en-US');
const cutNames={fit:'חריץ לפי פלטה',box:'חיסור מלבני',round:'קדח עגול',polygon:'חיסור פוליגונלי'};
const ident=(prefix:string)=>uid(prefix).replace(/[^A-Za-z0-9_]/g,'_');
const read=(v:string):Val=>v.trim()&&Number.isFinite(Number(v))?Number(v):v;
type Edit=(f:(c:ConnChoice)=>ConnChoice)=>void;
const dimSeed=():CoreDimensions=>({unknowns:[{name:'size1',seed:100,min:10,max:500}],equations:[{id:'eq1',left:'size1',right:'h+20',tolerance:.001}]});
function Field({label,value,on,disabled}:{label:string;value:Val;on:(v:Val)=>void;disabled?:boolean}){return <label>{label}<input aria-label={label} dir="ltr" value={String(value)} disabled={disabled} onChange={e=>on(read(e.target.value))}/></label>}
function CutForm({op,j,disabled,save,remove}:{op:CoreCut;j:JointState;disabled:boolean;save:(q:CoreCut)=>void;remove:()=>void}){
 const [q,setQ]=useState<CoreCut>(()=>structuredClone(op));
 const plateKeys=j.b?.plates.map(p=>({key:p.key,label:p.desc??p.key}))??[];
 const targets=[{key:'sec',label:'מחובר · '+j.site.sec.profile},...(j.site.main?[{key:'main',label:'נושא · '+j.site.main.profile}]:[]),...plateKeys];
 const changeShape=(kind:CoreCut['shape']['kind'])=>{
  const common={id:q.id,label:cutNames[kind],target:q.target,family:q.family};
  if(kind==='fit'){setQ({...common,datum:{kind:'plate',owner:plateKeys.find(p=>p.key!==q.target)?.key??''},shape:{kind:'fit',gap:1,margin:1},pieces:2});return}
  const datum:CoreDatum=q.datum.kind==='plate'&&q.datum.owner?q.datum:{kind:'memberStart',owner:'sec',plane:'uv'};
  const shape=kind==='box'?{kind,w:30,h:20,depth:30} as const:kind==='round'?{kind,d:18,depth:30} as const:{kind:'polygon' as const,pts:[[-15,-10],[15,-10],[0,15]] as [Val,Val][],depth:30};
  setQ({...common,datum,offset:[0,0,0],rotation:0,shape});
 };
 const setDatum=(d:CoreDatum)=>{if(q.shape.kind==='fit'){if(d.kind==='plate')setQ({...q,datum:d} as CoreCut)}else setQ({...q,datum:d} as CoreCut)};
 const shp=q.shape;
 const patch=(v:Record<string,unknown>)=>setQ({...q,shape:{...q.shape,...v}} as CoreCut);
 return <fieldset className="core-fields" disabled={disabled}>
 <label>שם פעולה<input aria-label="שם פעולת חיתוך" value={q.label} onChange={e=>setQ({...q,label:e.target.value})}/></label>
 <label>סוג פעולה<select aria-label="סוג פעולת חיתוך" value={q.shape.kind} onChange={e=>changeShape(e.target.value as CoreCut['shape']['kind'])}>{Object.entries(cutNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>חלק לחיסור<select aria-label="חלק לחיסור" value={q.target} onChange={e=>{const target=e.target.value,family=target==='sec'?getProfile(j.site.sec.profile).family:target==='main'&&j.site.main?getProfile(j.site.main.profile).family:undefined;setQ({...q,target,family})}}>{!targets.some(t=>t.key===q.target)&&<option value={q.target}>{q.target} (חסר)</option>}{targets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
 <label>ייחוס גאומטרי<select aria-label="ייחוס פעולת חיתוך" value={q.datum.kind==='plate'?'p:'+q.datum.owner:q.datum.kind+':'+q.datum.owner} onChange={e=>{const [k,owner]=e.target.value.split(':');setDatum(k==='p'?{kind:'plate',owner:owner!}:{kind:k as 'memberStart'|'memberEnd',owner:owner as 'sec'|'main',plane:'uv'})}}>
 {q.datum.kind==='plate'&&!plateKeys.some(p=>p.key===q.datum.owner)&&<option value={'p:'+q.datum.owner}>בחר פלטה קיימת</option>}
 {plateKeys.map(p=><option key={p.key} value={'p:'+p.key}>{p.label} · מישור הפלטה</option>)}
 {shp.kind!=='fit'&&(['sec',...(j.site.main?['main']:[])] as const).flatMap(owner=>(['memberStart','memberEnd'] as const).map(k=><option key={k+owner} value={k+':'+owner}>{owner==='sec'?'מחובר':'נושא'} · {k==='memberStart'?'תחילת חלק':'סוף חלק'}</option>))}</select></label>
 {q.datum.kind!=='plate'&&<label>מישור מקומי<select value={q.datum.plane} onChange={e=>setDatum({...q.datum,plane:e.target.value as 'uv'|'xu'|'xv'} as CoreDatum)}><option value="uv">UV · חתך רוחבי</option><option value="xu">XU · לאורך הרוחב</option><option value="xv">XV · לאורך הגובה</option></select></label>}
 {'offset' in q&&<><div className="core-three">{q.offset.map((v,i)=><Field key={i} label={['X מקומי','Y מקומי','Z מקומי'][i]!} value={v} on={v=>{const a=[...q.offset] as [Val,Val,Val];a[i]=v;setQ({...q,offset:a})}}/>)}</div><Field label="סיבוב °" value={q.rotation} on={v=>setQ({...q,rotation:v})}/></>}
 {shp.kind==='fit'?<><Field label="מרווח לכל צד (מ״מ)" value={shp.gap} on={v=>patch({gap:v})}/><Field label="תוספת למתאר (מ״מ)" value={shp.margin} on={v=>patch({margin:v})}/></>:<>
 <div className="core-two">{shp.kind==='box'&&<><Field label="רוחב חיסור" value={shp.w} on={v=>patch({w:v})}/><Field label="גובה חיסור" value={shp.h} on={v=>patch({h:v})}/></>}{shp.kind==='round'&&<Field label="קוטר" value={shp.d} on={v=>patch({d:v})}/>}<Field label="עומק חיסור" value={shp.depth} on={v=>patch({depth:v})}/></div>
 {shp.kind==='polygon'&&<div className="core-poly"><b>קודקודים במישור</b>{shp.pts.map((p,i)=><div key={i} className="core-vertex">{p.map((v,k)=><input key={k} aria-label={'קודקוד '+(i+1)+' '+(k?'Y':'X')} dir="ltr" value={String(v)} onChange={e=>patch({pts:shp.pts.map((p,j)=>j===i?p.map((v,l)=>l===k?read(e.target.value):v):p)})}/>)}<button disabled={shp.pts.length<=3} onClick={()=>patch({pts:shp.pts.filter((_,j)=>j!==i)})}>×</button></div>)}<button disabled={shp.pts.length>=64} onClick={()=>patch({pts:[...shp.pts,[0,0]]})}>+ קודקוד</button></div>}</>}
 <label>מספר גושי חומר שיוסרו<select aria-label="גושים מוסרים צפויים" value={q.pieces??''} onChange={e=>setQ({...q,pieces:e.target.value?Number(e.target.value):undefined} as CoreCut)}>{shp.kind!=='fit'&&<option value="">ללא ציפייה</option>}{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
 <div className="core-actions"><button className="ap-primary" onClick={()=>save(q)}>החל פעולה</button><button className="core-danger" onClick={remove}>הסר</button></div>
 <small>ערך מספרי או ביטוי, למשל h/2. מיקום נמדד מחדש מהייחוס בכל בנייה.</small>
 </fieldset>;
}
function DimensionsForm({value,j,disabled,onEdit}:{value?:CoreDimensions;j:JointState;disabled:boolean;onEdit:Edit}){
 const [d,setD]=useState(()=>structuredClone(value??dimSeed()));const ev=j.b?.dimensionEvidence;
 return <div className="core-dim"><fieldset className="core-fields" disabled={disabled}>
 <div className="core-section-head"><b>מידות לפתרון</b><button disabled={d.unknowns.length>=12} onClick={()=>{let i=1;while(d.unknowns.some(q=>q.name==='size'+i))i++;setD({...d,unknowns:[...d.unknowns,{name:'size'+i,seed:100,min:10,max:500}]})}}>+ מידה</button></div>
 {d.unknowns.map((q,i)=>{const update=(p:Partial<typeof q>)=>setD({...d,unknowns:d.unknowns.map((v,k)=>k===i?{...q,...p}:v)});return <div key={i} className="core-dim-row"><div className="core-name-row"><input dir="ltr" aria-label={'שם מידה '+(i+1)} value={q.name} onChange={e=>update({name:e.target.value})}/><button onClick={()=>setD({...d,unknowns:d.unknowns.filter((_,k)=>k!==i)})}>×</button></div><div className="core-three">{(['seed','min','max'] as const).map((k,n)=><Field key={k} label={['התחלה','מינימום','מקסימום'][n]!} value={q[k]} on={v=>update({[k]:v})}/>)}</div>{ev?.variables.find(v=>v.name===q.name)&&<span className="core-value" dir="ltr">{q.name} = {num(ev.variables.find(v=>v.name===q.name)?.value)} mm</span>}</div>})}
 <div className="core-section-head"><b>משוואות בו־זמניות</b><button disabled={d.equations.length>=40} onClick={()=>setD({...d,equations:[...d.equations,{id:ident('eq'),left:d.unknowns[0]?.name??'size1',right:'h',tolerance:.001}]})}>+ משוואה</button></div>
 {d.equations.map((q,i)=>{const update=(p:Partial<typeof q>)=>setD({...d,equations:d.equations.map((v,k)=>k===i?{...q,...p}:v)});return <div key={q.id} className="core-eq-row"><div className="core-equation" dir="ltr"><input aria-label={'צד שמאל '+(i+1)} value={String(q.left)} onChange={e=>update({left:read(e.target.value)})}/><b>=</b><input aria-label={'צד ימין '+(i+1)} value={String(q.right)} onChange={e=>update({right:read(e.target.value)})}/></div><div className="core-name-row"><label>סבילות<input aria-label={'סבילות '+(i+1)} dir="ltr" type="number" min=".000001" max="1" step=".001" value={Number.isFinite(q.tolerance)?q.tolerance:''} onChange={e=>update({tolerance:e.target.valueAsNumber})}/></label><button onClick={()=>setD({...d,equations:d.equations.filter((_,k)=>k!==i)})}>×</button></div></div>})}
 <div className="core-actions"><button className="ap-primary" onClick={()=>onEdit(c=>({...c,coreDimensions:d}))}>פתור משוואות</button>{value&&<button className="core-danger" onClick={()=>onEdit(c=>({...c,coreDimensions:undefined}))}>הסר מערכת</button>}</div>
 </fieldset>{ev&&<div className={'core-evidence '+(ev.status==='blocked'?'bad':'')}><b>{ev.message}</b>{ev.solve&&<span>דרגה {ev.solve.rank}/{ev.solve.dof} · שארית {ev.solve.residual.toExponential(2)}</span>}{ev.equations.map(q=><span key={q.id} dir="ltr">{q.id}: {num(q.left)} = {num(q.right)}</span>)}</div>}</div>;
}
export function CoreEditor({draft,j,selected,select,disabled,onEdit}:{draft:ConnChoice;j:JointState;selected:string;select:(id:string)=>void;disabled:boolean;onEdit:Edit}){
 const [tab,setTab]=useState<'cut'|'dim'>('cut');
 const [newCut,setNewCut]=useState<CoreCut>();
 const op=draft.coreCuts?.find(q=>q.id===selected),active=newCut??op;
 function add(){const p=j.b?.plates[0]?.key;const id=ident('cut'),q:CoreCut={id,label:'חיסור מלבני',target:'sec',family:getProfile(j.site.sec.profile).family,datum:p?{kind:'plate',owner:p}:{kind:'memberStart',owner:'sec',plane:'xv'},offset:[30,0,0],rotation:0,shape:{kind:'box',w:30,h:20,depth:100}};setNewCut(q);select('');setTab('cut')}
 if(draft.type!=='custom')return <div className="core-editor"><b>ליבת גאומטריה</b><p>פתח מחבר חופשי או דוגמת חריץ כדי להגדיר פעולות.</p></div>;
 return <div className="core-editor"><div className="core-tabs"><button aria-pressed={tab==='cut'} onClick={()=>setTab('cut')}>עיבוד חומר</button><button aria-pressed={tab==='dim'} onClick={()=>setTab('dim')}>משוואות מידה</button></div>
 {tab==='dim'?<DimensionsForm key={JSON.stringify(draft.coreDimensions)} value={draft.coreDimensions} j={j} disabled={disabled} onEdit={onEdit}/>:<>
 <div className="core-section-head"><b>פעולות חיסור</b><button disabled={disabled} onClick={add}>+ פעולה</button></div>
 {(draft.coreCuts??[]).map(q=><button className="core-operation" key={q.id} aria-pressed={!newCut&&selected===q.id} onClick={()=>{setNewCut(undefined);select(q.id)}}><span>{q.label}</span><small dir="ltr">{q.id} · {q.target}</small></button>)}
 {active?<CutForm key={JSON.stringify(active)} op={active} j={j} disabled={disabled} save={q=>{onEdit(c=>({...c,coreCuts:c.coreCuts?.some(v=>v.id===q.id)?c.coreCuts.map(v=>v.id===q.id?q:v):[...c.coreCuts??[],q]}));setNewCut(undefined);select(q.id)}} remove={()=>{if(newCut){setNewCut(undefined);return}onEdit(c=>({...c,coreCuts:c.coreCuts?.filter(q=>q.id!==active.id).length?c.coreCuts.filter(q=>q.id!==active.id):undefined}));select('')}}/>:<small>בחר פעולה קיימת או הוסף חיסור חדש.</small>}
 </>}
 </div>
}
