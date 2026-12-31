import {useLayoutEffect,useRef,useState} from 'react'
import {derive} from '../connect/engine'
import {computeFabrication} from '../fab/marks'
import type {Elem,StructObj} from '../model/types'
import {get,viewApi,setUi,useStore,fabrication} from './store'
import {add,scale} from '../core/vec'
export function Floating235({e}:{e:Elem}){
 const ref=useRef<HTMLDivElement>(null)
 useLayoutEffect(()=>{
  function place(){
   const t=ref.current,p=viewApi.screen
   if(!p||!t||!t.parentElement)return
   const q=p(scale(add(e.a,e.b),.5)),w=t.parentElement.clientWidth,h=t.parentElement.clientHeight
   const y=q.y<135?q.y+50:q.y-80
   t.hidden=q.x<0||q.x>w||y<5||y>h-200
   t.style.transform='translate('+Math.round(Math.min(w-t.offsetWidth-8,Math.max(8,q.x-t.offsetWidth/2)))+'px,'+Math.round(y)+'px)'
  }
  viewApi.pointer23=place;place()
  return()=>{if(viewApi.pointer23===place)delete viewApi.pointer23}
 },[e])
 return <div ref={ref} className="floating235">
 <button onClick={()=>setUi({inspect23:'transform'})}>✥ הזזה וסיבוב</button>
 <button onClick={()=>setUi({inspect23:'links'})}>מחברים</button>
 <button onClick={()=>{setUi({solo:[e.id],objId:null});viewApi.zoom?.()}}>בידוד</button>
 </div>
}
export function Compare235({o,next}:{o:StructObj;next:StructObj}){
 const {p,busy,failed}=useStore(s=>s)
 const [result,R]=useState<string[]>([])
 function compare(){
  if(get().p!==p||!p.objects.includes(o)||busy||failed)return
  try{
   const updated={...p,objects:p.objects.map(t=>t===o?next:t)}
   const m=derive(updated),before=fabrication(),after=computeFabrication(updated,m)
   const kg=(f:typeof after)=>f.parts.reduce((sum,v)=>sum+v.weight,0)
   const old=new Map(before.parts.map(r=>[r.id,r.signature]))
   const changed=after.parts.filter(r=>old.has(r.id)&&old.get(r.id)!==r.signature).length
   const nodes=(d:typeof m)=>[...d.joints.values()].filter(j=>j.type).length
   const delta=kg(after)-kg(before)
   R(['משקל חלקים מחושב '+kg(before).toFixed(1)+' ← '+kg(after).toFixed(1)+' ק״ג','הפרש '+(delta>0?'+':'')+delta.toFixed(1)+' ק״ג','מחברים מוגדרים '+nodes(get().m)+' ← '+nodes(m),'חלקים '+before.parts.length+' ← '+after.parts.length+' · '+changed+' השתנו באותו מזהה','מכלולים '+before.assemblies.length+' ← '+after.assemblies.length,'שגיאות במודל המוצע '+m.issues.filter(x=>x.severity==='error').length])
  }catch{R(['חישוב ההשוואה לא הושלם. יש לבדוק את המודל.'])}
 }
 return result.length?<div className="compare235">{result.map(t=><div key={t}>{t}</div>)}<small>אומדן לפני אישור · אינו שחרור לייצור</small></div>:<button type="button" className="compare235" disabled={busy||!!failed} onClick={compare}>השוואת משקל, מחברים וייצור</button>
}
