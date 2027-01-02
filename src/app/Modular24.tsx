import {Placement26,startCampus} from "./Placement26"
import {bounds,cell,defaultOpening,editCell,impact,type Opening} from '../structures/storeys'
import shaft from '../../examples/Shaft25.k27?raw'
import {createPortal} from 'react-dom'
import {CadIcon} from './ui'
import {useState,useRef,useEffect,useMemo} from 'react'
import {catalogNames} from '../profiles/library'
import {commit,get,setUi,subscribe,useStore,viewApi} from './store'
import {layout,level,peers,regenerate,revise,type Layout} from '../structures/modular'
import type {Project} from '../model/types'
import {parseProject} from './files'
import card from '../../examples/Cardington24.k27?raw'
import './modular24.css'

export function Modular24(){
 const [open,O]=useState(false),[wings,G]=useState(false),s=useStore(x=>x)
 return <><button className="entry24 rsmall" disabled={s.busy||!!s.ui.dialog||!!s.ui.tool} onClick={()=>{G(!!s.p.objects.length);O(true)}}><CadIcon name="grid" size={17}/><span>אזורים</span></button>
 {s.p.modular24&&!!s.p.objects.length&&<button className="entry24 rsmall" disabled={s.busy||!!s.ui.dialog||!!s.ui.tool} onClick={()=>{G(false);O(true)}}><CadIcon name="list" size={17}/><span>קומות</span></button>}
 {open&&createPortal(wings?<Placement26 base={s.p} close={()=>O(false)}/>:<Workspace base={s.p} close={()=>O(false)}/>,document.body)}</>
}
const keys=['x','y','z'] as const
type Dim=typeof keys[number]
function Workspace({base,close}:{base:Project;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const t=ref.current!;t.showModal();return()=>t.close()},[])
 const empty=!base.elements.length&&!base.objects.length&&!base.grid.x.length&&!base.grid.y.length&&!base.grid.levels.length
 const [p,P]=useState(base),[d,D]=useState(()=>layout(base)),[floor,F]=useState(0),[brush,B]=useState(2)
 const [dim,M]=useState<[Dim,number]>(['z',0]),[id,I]=useState(''),[family,A]=useState('IPE'),[profile,R]=useState(''),[range,T]=useState([0,0])
 const [auto,H]=useState(base.autoConnect),[paint,W]=useState(empty||!!p.modular24)
 const [op,Op]=useState('height'),[last,Last]=useState(0),[opening,U]=useState(defaultOpening)
 const [message,Msg]=useState(''),[accepted,Accept]=useState<Project>()
 const [history,Hist]=useState<Layout[]>([])
 function draw(x:number,y:number){
  if(!paint)return
  try{
   const next=editCell(d,x,y,floor,Math.max(floor,last),op==='height'?brush:op==='opening'?opening:op==='remove'?'remove':'add')
   Hist([...history.slice(-39),d]);change(next)
  }catch(err){Msg(String(err).replace('Error: ',''))}
 }
 const catalog=useMemo(()=>catalogNames().filter(c=>['IPE','HEB','HEA','HEM','RHS','SHS','UPN'].includes(c.family)),[])
 const result=useMemo(()=>{
  try{
   let q=regenerate(p,d,"preview")
   const chosen=q.elements.find(e=>e.id===id)
   const count=chosen?peers(q,chosen,range[0],range[1]).length:0
   if(profile&&chosen)q=revise(q,chosen,range[0],range[1],profile)
   const members=q.elements.filter(e=>level(e,q.grid)===floor)
   const before=new Map(base.elements.map(e=>[e.id,e]))
   const changed=q.elements.filter(e=>{const a=before.get(e.id);return !a||a.profile!==e.profile||['a','b'].some(k=>JSON.stringify(a[k as 'a'])!==JSON.stringify(e[k as 'a']))}).length
   return {q,chosen,count,members,changed,...impact(base,q.elements,get().m.sites.values())}
  }catch(e){return {q:undefined,chosen:undefined,count:0,members:undefined,changed:0,removed:[],blocks:[],affected:[],error:String(e).replace('Error: ','')}}
 },[d,p,floor,profile,id,range,base])
 const {q,chosen,members}=result
 function clear(){Msg("");I('');R('')}
 function switchLevel(i:number){Last(i);F(i);M(['z',i]);clear()}
 function change(next:Layout){D(next);clear()}
 function resize(k:Dim,delta:number){
  const a=d[k].slice()
  if(delta>0)a.push(a.at(-1)??4000);else a.pop()
  const n={...d,[k]:a}
  n.cells=n.y.map((_,j)=>n.x.map((_,i)=>Math.min(n.z.length,d.cells[j]?.[i]??1)))
  n.rules=Object.fromEntries(Object.entries(d.rules??{}).filter(([id])=>{
   const [x,y,k]=id.split(':').map(Number)
   return k<n.cells[y]?.[x]
  }))
  n.cells.forEach((row,y)=>row.forEach((h,x)=>{
   while(h&&n.rules?.[cell(x,y,h-1)]==='skip'){delete n.rules[cell(x,y,h-1)];row[x]=--h}
  }))
  Hist([]);change(n);B(Math.min(brush,n.z.length));switchLevel(Math.min(floor,n.z.length-1))
 }
 const removed=result.removed??[],blocked=result.blocks??[]
 const gated=!!message||!!blocked.length||!!removed.length&&accepted!==q
 function apply(){
  if(gated||!q||get().p!==base||get().busy)return
  const stop=subscribe(()=>{if(!get().busy){stop();requestAnimationFrame(()=>viewApi.fit?.())}})
  commit(()=>({...q,autoConnect:auto,approval:null,forces:null}))
  setUi({ws:'model',sel:[],objId:null,solo:null,jointId:null,view:{k:'3d'}})
  close()
 }
 const sum=(a:number[])=>a.reduce((s,n)=>s+(n||0),0)
 const w=sum(d.x),h=sum(d.y),scale=Math.min(690/Math.max(1,w),360/Math.max(1,h))
 const X=(i:number)=>80+sum(d.x.slice(0,i))*scale,Y=(j:number)=>415-sum(d.y.slice(0,j))*scale
 const names={x:'מפתח לרוחב',y:'מפתח לאורך',z:'גובה קומה'}
 const [k,i]=dim
 const field=<label>{names[k]} {i+1} · מ״מ<input type="number" value={d[k][i]||''} onChange={e=>{const a=d[k].slice();a[i]=Number(e.target.value);D({...d,[k]:a})}}/></label>
 return <dialog className="mod24" ref={ref} dir="rtl" onCancel={close} onKeyDown={e=>e.stopPropagation()}>
 <header><strong>▦　מבנה מודולרי　 /　{p.meta.name}</strong><button onClick={close}>סגירה ✕</button></header>
 <div className="body24"><aside>
 {empty&&p===base&&<button onClick={()=>{if(get().p===base){startCampus(base);close()}}}>טעינת דוגמה • שלושה אגפים</button>}
 {empty&&p===base&&<button onClick={()=>{
 const sample=parseProject(shaft)
 D(layout(sample));Hist([]);Op('opening');switchLevel(1);W(true)
 }}>דוגמה • פיר בשלוש קומות</button>}
 {empty&&p===base&&<button onClick={()=>{const c=parseProject(card);const next={...base,meta:c.meta,settings:{...base.settings,steel:c.settings.steel},elements:c.elements,grid:c.grid};P(next);D(layout(next));W(false);H(false);switchLevel(1)}}>טעינת דוגמת קרדינגטון ↗</button>}
 {empty&&p===base&&keys.map(a=><div key={a} className="row24"><span>{a==='z'?'קומות':'מפתחים '+a.toUpperCase()}　{d[a].length}</span><button disabled={d[a].length<=1} onClick={()=>resize(a,-1)}>−</button><button disabled={d[a].length>=40} onClick={()=>resize(a,1)}>＋</button></div>)}
 {!!d.cells.length&&<><div className="row24"><button aria-pressed={paint} onClick={()=>{clear();W(true)}}>ציור אגפים</button><button aria-pressed={!paint} onClick={()=>W(false)}>חתכים</button></div>
 {paint&&<><label>פעולה בלחיצה על תא<select value={op} onChange={e=>{Op(e.target.value);Msg('')}}>
 <option value="height">גובה אגף מלא</option><option value="opening">פתח ממוסגר / פיר</option><option value="add">הוספה או סגירת פתח</option><option value="remove">הסרת קורות קומה</option></select></label>
 {op==='height'?<small>קובע רצף מהקרקע ומאפס חריגים בתא.</small>:<label>מקומה {floor+1} עד קומה<select value={last} onChange={e=>{Last(+e.target.value);Msg('')}}>{d.z.map((_,n)=>n>=floor&&<option key={n} value={n}>{n+1}</option>)}</select></label>}
 {op==='opening'&&<><div className="opening25">{(['width','length','dx','dy'] as (keyof Opening)[]).map((key,t)=><label key={key}>{['רוחב','אורך','היסט X','היסט Y'][t]}<input type="number" value={opening[key]} onChange={e=>{U({...opening,[key]:+e.target.value});Msg('')}}/></label>)}</div><small>מידות בין צירים במ״מ. היסט ממרכז התא. לחצו בתכנית להטמעה.</small></>}
 {history.length>0&&<button onClick={()=>{const prev=history.at(-1)!;change({...d,rules:prev.rules,cells:prev.cells});Hist(history.slice(0,-1))}}>↶ ביטול סימון אחרון</button>}</>}
 {paint&&op==='height'&&<label>מספר קומות בתא שנלחץ<select value={brush} onChange={e=>B(+e.target.value)}>{[0,...d.z.map((_,n)=>n+1)].map(n=><option key={n} value={n}>{n?n+' קומות':'תא ריק'}</option>)}</select></label>}</>}
 {!!d[k].length&&field}
 {chosen&&<><b dir="ltr">{chosen.id} · {chosen.profile}</b>
 <label>משפחת פרופילים<select value={family} onChange={e=>{A(e.target.value);R('')}}>{catalog.map(c=><option key={c.family}>{c.family}</option>)}</select></label>
 <label>חתך חדש<select value={profile} onChange={e=>R(e.target.value)}><option value="">ללא שינוי</option>{catalog.find(c=>c.family===family)?.names.map(n=><option key={n}>{n}</option>)}</select></label>
 <div className="row24">{['מקומה','עד קומה'].map((s,t)=><label key={s}>{s}<select value={range[t]} onChange={e=>T(t?[range[0],+e.target.value]:[+e.target.value,range[1]])}>{d.z.map((_,n)=><option key={n} disabled={t?n<floor:n>floor} value={n}>{n+1}</option>)}</select></label>)}</div>
 <small>התאמות לפי מיקום וחתך מקור • {result.count}</small></>}
 {p!==base&&<small>שחזור חלקי לצורכי בדיקה. ללא כוחות תכן או ייצוב מלא.</small>}
 <button onClick={()=>{P(base);D(layout(base));Hist([]);Op("height");B(2);switchLevel(0);H(base.autoConnect);W(empty||!!base.modular24)}}>איפוס טיוטה</button>
 </aside><article>
 <div className="row24" dir="ltr">{d.z.map((v,n)=><button key={n} aria-pressed={floor===n} onClick={()=>switchLevel(n)}>L{n+1}　+{(sum(d.z.slice(0,n+1))/1000).toFixed(3)}<small>　{v} mm</small></button>)}</div>
 <p>{paint?'בחרו קומה ולחצו על תא • כתום מסמן פתח, אפור מסמן מפלס חסר. לחצו על מידה לעריכה.':'לחצו על קורה או עמוד להחלפת חתך. בחירה אחרת מבטלת שינוי חתך שטרם הוחל.'}</p>
 <svg viewBox="0 0 810 470" direction="ltr">
 {d.y.map((dy,j)=>d.x.map((dx,l)=>{
 const n=d.cells[j]?.[l]??0
 return <g key={l+':'+j} data-cell={l+'-'+j} onClick={()=>draw(l,j)}>
 <rect x={X(l)} y={Y(j+1)} width={Math.max(0,dx*scale)} height={Math.max(0,dy*scale)} stroke="#b8cbd6" fill={!paint||!n?'#f8fafc':n<=floor||d.rules?.[cell(l,j,floor)]==='skip'?'#dbe3eb':'hsl(176 46% '+(95-35*n/d.z.length)+'%)'}/>
 </g>
 }))}
 {q&&members&&<g pointerEvents={paint?'none':'auto'}>{[...members].sort((a,b)=>Number(a.role==='column')-Number(b.role==='column')).map(e=>{
 const x=(v:number)=>80+(v-q.grid.x[0].pos)*scale,y=(v:number)=>415-(v-q.grid.y[0].pos)*scale
 const c=e.id.startsWith('M24-O')&&e.id!==id?'#b85415':e.id===id?'#ee7319':e.role==='column'?'#122c46':e.profile.startsWith('HEA')?'#be7920':'#437b94'
 return <g key={e.id} onClick={()=>{I(e.id);T([floor,floor]);R('');A(catalog.find(v=>v.names.includes(e.profile))?.family??'IPE')}}><title>{e.id+' '+e.profile}</title>
 {e.role==='column'?<rect x={x(e.a.x)-6} y={y(e.a.y)-6} width="12" height="12" fill={c}/>:<line x1={x(e.a.x)} y1={y(e.a.y)} x2={x(e.b.x)} y2={y(e.b.y)} stroke={c} strokeWidth={e.id===id?7:4}/>}</g>
 })}</g>}
 {paint&&d.cells.flatMap((row,j)=>row.map((n,l)=>{
 const rule=d.rules?.[cell(l,j,floor)]
 if(rule&&rule!=='skip'){
  const r=bounds(d.x[l],d.y[j],rule)
  const left=X(l)+r.a*scale,top=Y(j)-r.d*scale
  return <g key={j+':'+l} pointerEvents="none"><rect x={left} y={top} width={Math.max(0,rule.width*scale)} height={Math.max(0,rule.length*scale)} fill="#fff4de" stroke="#c66317" strokeWidth={3}/><path d={`M${left},${top}l${rule.width*scale},${rule.length*scale}m0,${-rule.length*scale}l${-rule.width*scale},${rule.length*scale}`} stroke="#daa364" fill="none"/><title>{rule.width} × {rule.length}</title></g>
 }
 const cx=(X(l)+X(l+1))/2,cy=(Y(j)+Y(j+1))/2
 return <g key={j+':'+l} pointerEvents="none"><circle cx={cx} cy={cy} r={14} fill="#fff" stroke="#498e9a"/><text x={cx} y={cy+5}>{rule==='skip'?'×':op==='height'?n||'+':n>floor?'✓':'+'}</text></g>
 }))}
 {d.x.map((v,n)=><text key={n} x={(X(n)+X(n+1))/2} y={447} onClick={()=>M(['x',n])}>{v}</text>)}
 {d.y.map((v,n)=><text key={n} x={39} y={(Y(n)+Y(n+1))/2+4} onClick={()=>M(['y',n])}>{v}</text>)}
 </svg>
 {message&&<div role="alert">{message} <button onClick={()=>Msg('')}>סגירה</button></div>}
 {!!removed.length&&<div className="review25">
 <details><summary>מיועדים להסרה • {removed.length} אלמנטים • {base.autoConnect?(result.affected?.length+" צמתים מושפעים"):"מחברים כבויים"} • פירוט</summary>
 {removed.map(e=><div key={e.id} dir="ltr">{e.id}　{e.profile}　L{level(e,base.grid)+1}</div>)}</details>
 {blocked.length?<strong role="alert">הפעולה חסומה • {blocked.slice(0,4).join(' / ')}</strong>:<label><input type="checkbox" checked={accepted===q} onChange={e=>Accept(e.target.checked?q:undefined)}/> אישור הסרת {removed.length} אלמנטים</label>}
 </div>}
 {result.error?<strong role="alert">{result.error}</strong>:<div>בקומה {members?.length} אלמנטים　 •　 במבנה {q?.elements.length}　 •　 נוספו או השתנו {result.changed}</div>}
 </article></div>
 <footer><label><input type="checkbox" checked={auto} onChange={e=>H(e.target.checked)}/> חישוב מחברים אוטומטי</label><small>החלה מאפסת אישור וכוחות מחושבים • מידות במ״מ</small><button disabled={gated||!q||get().p!==base||(!result.changed&&auto===base.autoConnect&&JSON.stringify(d)===JSON.stringify(layout(base)))} onClick={apply}>החלה במודל ↗</button></footer>
 </dialog>
}
