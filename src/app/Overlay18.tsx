import {Floating235} from './More235'
import {Tools235} from './Tools235'
import {Identity23,Select23} from './Select23'
import {Context22} from './Cad22'
import {Grip20,anchor} from './Grip20'
import {Preview20} from './Preview20'
import {useState,useRef,useLayoutEffect} from 'react'
import {openJoint,setUi,useStore,viewApi} from './store'
import {jointName} from '../connect/engine'
import {FAMILY_NAME} from '../connect/registry'
import {livePlan,dimensions18,type Handle18} from './control18'
import {editElements} from './actions'
import {launch21} from './Menu21'
import type {Steel} from '../model/types'
import type {Vec3} from '../core/vec'
import {dist} from '../core/vec'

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
type Label={key:string;title:string;p:Vec3;end:Vec3;offset:number;handle?:Handle18;node?:string}
export function Overlay18(){
 const {ui,m,p,busy,failed}=useStore(s=>s)
 const sel=m.elems.filter(e=>ui.sel.includes(e.id))
 const owner=ui.objId||sel[0]?.objId,obj=p.objects.find(o=>o.id===owner)||(p.objects.length===1?p.objects[0]:undefined)
 const compact=!ui.inspect23&&!ui.mode18&&livePlan(p,ui),dims=ui.mode18==='dims'||compact
 const marks:Label[]=dims?(obj?dimensions18(obj,true).filter(h=>!compact||(!sel.length?!['left','right','slope'].includes(h.key):sel.some(e=>e.role==='purlin'?!!h.gap:e.role==='column'?h.bay!==undefined||h.key.startsWith('width')||['span','height','high'].includes(h.key):e.role==='rafter'?h.bay===undefined:!['left','right','slope'].includes(h.key)))):[]).map(h=>({...h,title:h.gap?String(h.value):(h.key==='height'?'גובה ציר':h.title)+'  '+h.value+(h.key==='slope'?'%':''),handle:h})):
 [...m.joints.values()].filter(j=>!sel.length||[j.site.sec,j.site.main,j.site.sec2,j.site.mate].some(x=>x&&ui.sel.includes(x.id))).map((j,i)=>({key:j.id,title:String(i+1).padStart(2,'0'),p:j.site.p,end:j.site.p,offset:30,node:jointName(j)||FAMILY_NAME[j.family]}))
 const box=useRef<HTMLDivElement>(null),[active,A]=useState('')
 const [initial,I]=useState<number>(),[preset,P]=useState<typeof ui.request20>()
 useLayoutEffect(()=>{
  if(!ui.request20)return
  if(obj&&ui.mode18==='dims'){I(undefined);P(ui.request20);A(obj.id+'/'+ui.request20.key)}
  setUi({request20:undefined})
 },[ui.request20,obj,ui.mode18])
 const picked=marks.find(x=>obj?.id+'/'+x.key===active)?.handle
 useLayoutEffect(()=>{
  const root=box.current;if(!root||(!ui.mode18&&!compact))return

  const place=()=>{

   if(!viewApi.screen)return
   const w=root.clientWidth,h=root.clientHeight
   const pts=marks.map(m=>[viewApi.screen!(m.p),viewApi.screen!(m.end)] as const)
   const bottom=h-(root.parentElement?.querySelector<HTMLElement>('.dock23')?.offsetHeight??0)
   const used:{x:number;y:number;bw:number}[]=[]

   pts.forEach(([a,b],i)=>{
    const el=root.children[i] as HTMLElement,btn=el.querySelector('button')!,path=el.querySelector('path')!,tag=marks[i]!
    const bw=tag.handle?.gap?56:dims?134:42
    const grip=el.querySelector<HTMLElement>('.grip20')
    if(grip&&tag.handle){
     const u=viewApi.screen!(anchor(tag.handle))
     grip.style.transform='translate('+u.x+'px,'+u.y+'px) translate(-50%,-50%)'
    }
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2
    const invalid=[a,b].some(q=>Math.abs((q as {z?:number}).z??0)>1)||x<0||x>w||y<0||y>h
    if(invalid){el.hidden=true;return}
    let dx=b.x-a.x,dy=b.y-a.y
    if(Math.hypot(dx,dy)<1){dx=1;dy=0}
    const d=Math.hypot(dx,dy),ox=dy/d*tag.offset,oy=-dx/d*tag.offset
    let tx=Math.min(w-bw/2-6,Math.max(bw/2+6,x+ox)),ty=Math.min(bottom-62,Math.max(85,y+oy))
    const free=(x:number,y:number)=>!used.some(v=>Math.abs(x-v.x)<(bw+v.bw)/2+4&&Math.abs(y-v.y)<33)
    let found=false
    for(const shift of [0,34,-34,68,-68,102,-102,136,-136]){
     for(const side of (tag.handle?.gap?[0]:[0,bw+5,-bw-5])){
      if(tx+side<bw/2||tx+side>w-bw/2||ty+shift<80||ty+shift>bottom-52||!free(tx+side,ty+shift))continue
      tx+=side;ty+=shift;found=true;break
     }if(found)break
    }
    el.hidden=!found;if(!found)return
    used.push({x:tx,y:ty,bw})
    btn.style.transform='translate('+tx+'px,'+ty+'px) translate(-50%,-50%)'
    path.setAttribute('d',dims&&dist(tag.p,tag.end)>0?`M${a.x} ${a.y}l${ox} ${oy}L${b.x+ox} ${b.y+oy}L${b.x} ${b.y}M${x+ox} ${y+oy}L${tx} ${ty}`:`M${x} ${y}L${tx} ${ty}`)
    const dots=el.querySelectorAll('circle')
    ;[a,b].forEach((pt,k)=>{dots[k]!.setAttribute('cx',String(pt.x));dots[k]!.setAttribute('cy',String(pt.y))})
   })
  }
  viewApi.project18=place
  place();return ()=>{if(viewApi.project18===place)viewApi.project18=undefined}
 },[m,ui.mode18,ui.sel,ui.objId,obj,ui.view,ui.tool,compact,busy,failed])
 if(ui.tool||ui.view.k!=='3d')return null
 const overlay=ui.mode18||compact?<>
 <div className={'marks18 '+(dims?'dimensions':'nodes')} ref={box}>{marks.map(t=><div key={t.key}><svg><path/><circle r="3"/><circle r="3"/></svg><button disabled={busy||!!failed} aria-label={t.handle?.gap?t.handle.title+' · '+t.title+' מ״מ לאורך השיפוע':undefined} data-key={t.key} data-hint={t.node} title={t.handle?.gap?t.handle.title+' · מ״מ לאורך השיפוע':t.node?t.node+' · '+t.key:t.title} onClick={()=>{if(dims){P(undefined);I(undefined);A(obj?.id+'/'+t.key)}else{setUi({mode18:undefined});openJoint(t.key)}}}>{t.title}</button>{!compact&&t.handle&&t.key!=='slope'&&!busy&&!failed&&<Grip20 h={t.handle} open={n=>{P(undefined);I(n);A(obj?.id+'/'+t.key)}}/>}</div>)}</div>
 {picked&&obj&&<Preview20 preset={preset} initial={initial} key={picked.key+obj.id+initial+preset?.op+preset?.side} obj={obj} h={picked} close={()=>A('')}/>}
 {!compact&&<div className="notice18">{dims?(marks.length?'גרירת ידית או לחיצה על מידה · Shift דיוק · Alt פאה':'בחרו סככה'):(sel.length?'צמתים בבחירה · מספור זמני':'צמתים במודל · מספור זמני')+' · '+marks.length}<button onClick={()=>setUi({mode18:undefined})}>סיום ×</button></div>}</>:null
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
