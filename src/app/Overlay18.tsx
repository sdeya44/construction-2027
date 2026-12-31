import {Floating235} from './More235'
import {Tools235} from './Tools235'
import {Identity23,Select23} from './Select23'
import {Context22} from './Cad22'
import {Grip20,anchor} from './Grip20'
import {Preview20} from './Preview20'
import {useState,useRef,useMemo,useLayoutEffect} from 'react'
import {openJoint,setUi,useStore,viewApi} from './store'
import {jointName} from '../connect/engine'
import {FAMILY_NAME} from '../connect/registry'
import {livePlan,gridPlan,dimensions18} from './control18'
import {editElements} from './actions'
import {launch21} from './Menu21'
import type {Steel} from '../model/types'
import type {Vec3} from '../core/vec'
import {buildDims,gridBubbles,gridDims,placeDims,type Dim} from './view/dims3d'
import {effectiveGrid} from '../model/grid'

export function Mode18(){
 const {ui,p,m}=useStore(s=>s)
 const owner=ui.objId||m.elems.find(e=>ui.sel.includes(e.id))?.objId
 const obj=p.objects.find(o=>o.id===owner)||(p.objects.length===1?p.objects[0]:undefined)
 const ok=obj&&dimensions18(obj,true).length>0
 const set=(mode18:'dims'|'nodes')=>{
 const off=ui.mode18===mode18
 setUi({mode18:off?undefined:mode18,tool:null,solo:null,view:{k:'3d'}})
 if(!off)setTimeout(()=>viewApi.fit?.(),60)
 }
 return <div className="mode18">
 <button data-mode="dims" disabled={!ok} title={ok?'עריכת מידות הפרמטרים על המודל':'יש לבחור סככה'} aria-pressed={ui.mode18==='dims'} onClick={()=>set('dims')}><svg viewBox="0 0 24 24"><path d="M3 4v16M21 4v16M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4"/></svg>מידות וגרירה</button>
 <button data-mode="nodes" aria-pressed={ui.mode18==='nodes'} onClick={()=>set('nodes')}><svg viewBox="0 0 24 24"><path d="M3 21V3h7v18zM10 6h11v9H10M14 4v13M6 6v1m0 5v1m0 5v1"/></svg>צמתים</button>
 <button data-mode="roles" aria-pressed={!!ui.roles18} onClick={()=>setUi({roles18:!ui.roles18})}><svg viewBox="0 0 24 24"><path fill="#458bbf" d="M2 3h9v8H2z"/><path fill="#f4b04c" d="M13 3h9v8h-9z"/><path fill="#23afa3" d="M2 13h9v8H2z"/><path fill="#ab84d2" d="M13 13h9v8h-9z"/></svg>צבעי רכיבים</button>
 </div>
}
type Label={key:string;title:string;p:Vec3;node:string}
/** מה מוצג כשאלמנט נבחר. אורכו שלו מוצג לידו, ולכן מידות גובה אינן חוזרות כאן. */
const forElement=(e:{role:string},d:Dim)=>e.role==='purlin'?!!d.handle?.gap:e.role==='rafter'?['span','left','right','slope'].includes(d.key)||d.key.startsWith('width'):
 !d.handle||d.handle.bay!==undefined||d.key==='span'||d.key.startsWith('width')
export function Overlay18(){
 const {ui,m,p,busy,failed}=useStore(s=>s)
 const sel=m.elems.filter(e=>ui.sel.includes(e.id))
 const owner=ui.objId||sel[0]?.objId,obj=p.objects.find(o=>o.id===owner)||(p.objects.length===1?p.objects[0]:undefined)
 const live=livePlan(p,ui),compact=!ui.inspect23&&!ui.mode18&&(live||gridPlan(p,ui)),edit=ui.mode18==='dims',dims=edit||compact
 const lines=useMemo<Dim[]>(()=>{
  if(!dims)return []
  if(!edit&&!live)return gridDims(effectiveGrid(p))
  const all=obj?buildDims(obj,!edit):[]
  // בתצוגה הרגילה: בלי בחירה מוצגות מידות המבנה, ועם בחירה מה ששייך אליה
  return edit?all:all.filter(d=>sel.length?sel.some(e=>forElement(e,d)):!['left','right','slope'].includes(d.key))
 },[dims,edit,live,obj,p,m,ui.sel])
 /** סימוני הצירים, כדי שמידה לא תכסה אותם */
 const bubbles=useMemo(()=>dims?gridBubbles(effectiveGrid(p)):[],[dims,p])
 const marks:Label[]=dims?[]:[...m.joints.values()].filter(j=>!sel.length||[j.site.sec,j.site.main,j.site.sec2,j.site.mate].some(x=>x&&ui.sel.includes(x.id))).map((j,i)=>({key:j.id,title:String(i+1).padStart(2,'0'),p:j.site.p,node:jointName(j)||FAMILY_NAME[j.family]}))
 const box=useRef<HTMLDivElement>(null),[active,A]=useState('')
 const [initial,I]=useState<number>(),[preset,P]=useState<typeof ui.request20>()
 useLayoutEffect(()=>{
  if(!ui.request20)return
  if(obj&&ui.mode18==='dims'){I(undefined);P(ui.request20);A(obj.id+'/'+ui.request20.key)}
  setUi({request20:undefined})
 },[ui.request20,obj,ui.mode18])
 const picked=lines.find(x=>obj?.id+'/'+x.key===active)?.handle
 useLayoutEffect(()=>{
  const root=box.current;if(!root||(!ui.mode18&&!compact))return

  const place=()=>{

   if(!viewApi.screen)return
   const w=root.clientWidth,h=root.clientHeight
   const bottom=h-(root.parentElement?.querySelector<HTMLElement>('.dock23')?.offsetHeight??0)
   if(dims){
    placeDims(lines,viewApi.screen,w,bottom,edit,bubbles).forEach((q,i)=>{
     const el=root.children[i] as HTMLElement|undefined;if(!el)return
     el.hidden=!q;if(!q)return
     const [line,ext]=el.querySelectorAll('path');line!.setAttribute('d',q.line);ext!.setAttribute('d',q.ext)
     el.querySelector<HTMLElement>('.num18')!.style.transform=`translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) translate(-50%,-50%) rotate(${q.angle.toFixed(1)}deg)`
     const grip=el.querySelector<HTMLElement>('.grip20'),d=lines[i]!
     if(grip&&d.handle){const u=viewApi.screen!(anchor(d.handle));grip.style.transform='translate('+u.x+'px,'+u.y+'px) translate(-50%,-50%)'}
    })
    return
   }
   const used:{x:number;y:number}[]=[]
   marks.forEach((tag,i)=>{
    const el=root.children[i] as HTMLElement,btn=el.querySelector('button')!,a=viewApi.screen!(tag.p),bw=42
    if(Math.abs((a as {z?:number}).z??0)>1||a.x<0||a.x>w||a.y<0||a.y>h){el.hidden=true;return}
    const tx=Math.min(w-bw/2-6,Math.max(bw/2+6,a.x))
    let ty=Math.min(bottom-62,Math.max(85,a.y-30)),x=tx,found=false
    for(const shift of [0,34,-34,68,-68,102,-102,136,-136]){for(const side of [0,bw+5,-bw-5]){
     const nx=tx+side,ny=ty+shift
     if(nx<bw/2||nx>w-bw/2||ny<80||ny>bottom-52||used.some(v=>Math.abs(nx-v.x)<bw+4&&Math.abs(ny-v.y)<33))continue
     x=nx;ty=ny;found=true;break
    }if(found)break}
    el.hidden=!found;if(!found)return
    used.push({x,y:ty})
    btn.style.transform='translate('+x+'px,'+ty+'px) translate(-50%,-50%)'
    el.querySelector('path')!.setAttribute('d',`M${a.x} ${a.y}L${x} ${ty}`)
    const dot=el.querySelector('circle')!;dot.setAttribute('cx',String(a.x));dot.setAttribute('cy',String(a.y))
   })
  }
  viewApi.project18=place
  place();return ()=>{if(viewApi.project18===place)viewApi.project18=undefined}
 },[m,ui.mode18,ui.sel,ui.objId,obj,ui.view,ui.tool,compact,busy,failed,lines,bubbles])
 if(ui.tool||ui.view.k!=='3d')return null
 const open=(d:Dim)=>{
  // מידה מקובצת: כל המרווחים בצד נערכים יחד; חלק מהם נפתח לעריכה פרטנית
  if(d.run&&!d.run.whole){setUi({mode18:'dims',tool:null});return}
  I(undefined);P(d.run?{key:d.key,side:0,op:'all'}:undefined);A(obj?.id+'/'+d.key)
 }
 const overlay=ui.mode18||compact?<>
 <div className={'marks18 '+(dims?'dimensions':'nodes')} ref={box}>{dims?lines.map(d=><div key={d.key}><svg><path/><path className="ext18"/></svg>{d.handle?<button className="num18" dir="ltr" disabled={busy||!!failed} data-key={d.key} aria-label={d.title} title={d.title+(d.run&&!d.run.whole?' · לחיצה מציגה כל מרווח':' · לחיצה לעריכה')} onClick={()=>open(d)}>{d.text}</button>:<span className="num18" dir="ltr" data-key={d.key} title={d.title}>{d.text}</span>}{edit&&d.handle&&d.key!=='slope'&&!busy&&!failed&&<Grip20 h={d.handle} open={n=>{P(undefined);I(n);A(obj?.id+'/'+d.key)}}/>}</div>)
 :marks.map(t=><div key={t.key}><svg><path/><circle r="3"/></svg><button disabled={busy||!!failed} data-key={t.key} data-hint={t.node} title={t.node+' · '+t.key} onClick={()=>{setUi({mode18:undefined});openJoint(t.key)}}>{t.title}</button></div>)}</div>
 {picked&&obj&&<Preview20 preset={preset} initial={initial} key={picked.key+obj.id+initial+preset?.op+preset?.side} obj={obj} h={picked} close={()=>A('')}/>}
 {!compact&&<div className="notice18">{dims?(lines.length?'גרירת ידית או לחיצה על מידה · Shift דיוק · Alt פאה':'בחרו סככה'):(sel.length?'צמתים בבחירה · מספור זמני':'צמתים במודל · מספור זמני')+' · '+(dims?lines.length:marks.length)}<button onClick={()=>setUi({mode18:undefined})}>סיום ×</button></div>}</>:null
 if(ui.mode18||!sel.length)return overlay
 const prof=sel.every(e=>e.profile===sel[0]!.profile)?sel[0]!.profile:''
 const steel=sel.every(e=>(e.material??p.settings.steel)===(sel[0]!.material??p.settings.steel))?sel[0]!.material??p.settings.steel:''
 return <>{overlay}{!ui.inspect23&&!ui.solo&&!ui.slice22&&!picked&&sel.length===1&&<Floating235 e={sel[0]!}/>}{ui.inspect23==='transform'?<Tools235 key={sel.map(e=>e.id).join(',')} rows={sel}/>:sel.length===1&&ui.inspect23&&<Select23 key={sel[0]!.id+JSON.stringify([sel[0]!.a,sel[0]!.b])} e={sel[0]!}/>}<div className={'quick18 '+(sel.length===1?'dock23':'')}>
 {sel.length===1&&<Identity23 e={sel[0]!}/>}
 <button className="open235" onClick={()=>setUi({inspect23:'transform',slice22:undefined})}>✥ עריכה מדויקת</button>
 <b>{sel.length===1?'חתך':sel.length+' נבחרו'}</b>
 <button type="button" dir="ltr" aria-label="חתך הבחירה" className="pp-b" disabled={busy||!!failed} onClick={()=>launch21('profile')}>{prof||'בחירת פרופיל'}</button>
 <select aria-label="פלדת הבחירה" dir="ltr" value={steel} disabled={busy||!!failed} onChange={e=>editElements(ui.sel,{material:e.target.value as Steel})}>{!steel&&<option disabled value="">מעורב</option>}{['S235','S275','S355'].map(x=><option key={x}>{x}</option>)}</select>
 {sel.length===1&&<Context22 key={sel[0]!.id} id={sel[0]!.id}/>}
 <button onClick={()=>setUi({sel:[],solo:null})} aria-label="ניקוי בחירה">×</button>
 </div></>
}
