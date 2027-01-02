import {useState,useMemo,useCallback,useEffect} from 'react'
import {sheetSet,setPdf,type SheetRef} from '../../drawing/set'
import {sheetToSvg} from '../../drawing/svg'
import {shopPart} from '../../fab/shop16'
import type {traceAssembly} from '../../fab/one'
import type {MarkedPart} from '../../fab/marks'
import {useStore,fabrication,shownInput,useWhy} from '../store'
import {deliver} from '../deliver'
import {OneView} from '../view/OneView'
import {stamp} from '../../core/source'

type Pack=ReturnType<typeof traceAssembly>
export function linkedSheets(refs:SheetRef[],pack:Pack){
 const parts=new Set(pack.parts.map(p=>'P-'+p.mark)),connections=new Set(pack.joints.map(c=>c.id))
 return refs.filter(x=>parts.has(x.id)||x.id==='A-'+pack.assembly.mark||x.joints?.some(k=>connections.has(k)))
}
export function Workshop16({pack,item,pick,sheet}:{pack:Pack;item:MarkedPart;pick:(id:string)=>void;sheet:(id:string)=>void}){
 const m=useStore(s=>s.m),project=useStore(shownInput),why=useWhy('draft')
 const f=fabrication(),[layout,setLayout]=useState(0),[sel,setSel]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('')
 useEffect(()=>{setSel(x=>x.startsWith('P-')&&x!=='P-'+item.mark?'':x);document.querySelector('.rail16 [aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[item.id,item.mark])
 const group=useMemo(()=>linkedSheets(sheetSet(project,m,f),pack),[project,m,f,pack])
 const id='P-'+item.mark,partRef=group.find(x=>x.id===id),assRef=group.find(x=>x.kind==='assembly')
 const preview=group.find(x=>x.id===sel)??partRef
 const svg=useMemo(()=>{try{return preview?sheetToSvg(preview.make()):''}catch{return ''}},[preview])
 const details=pack.parts.map(t=>shopPart(m,t)),part=shopPart(m,item)
 const unknown=details.filter(x=>x.issue).length,qty=pack.parts.reduce((s,x)=>s+x.holes.length,0)
 const count=details.reduce((s,x)=>s+x.bores.length,0)
 const unattached=pack.joints.filter(j=>!group.some(x=>x.joints?.includes(j.id))).length
 const stock=Math.max(project.settings.stockLength,...project.settings.stockLengths)
 const over=pack.parts.filter(t=>!t.profile.startsWith('PL')&&t.length>stock+.001)
 async function pdf(){
  setBusy(true);setErr('')
  try{
   await deliver('draft',()=>pack.assembly.mark+'-Review.pdf','application/pdf',rel=>{
    if(rel.p!==project||rel.kind!=='draft')throw Error('יש לרענן את התצוגה')
    const review=group.map(x=>stamp({...x,make:()=>{
      const s=x.make()
      s.ents.push({k:'text',p:{x:s.w/2,y:s.h-7},h:3,bold:true,layer:'TEXT',align:'center',s:'תיק ביקורת בלבד • לא לייצור • '+pack.assembly.mark})
      return s
    }},project,x))
    return setPdf(rel,review)
   })
  }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
 }
 const select=useCallback((x:string)=>{pick(x);setSel('')},[pick])
 const change=(x:string)=>{const t=pack.parts.find(y=>'P-'+y.mark===x);if(t&&t.mark!==item.mark)pick(t.id);setSel(x);if(layout===0)setLayout(1)}
 const net=details.reduce((s,t)=>s+(t.net??0),0)
 return <>
 <div className="w16bar"><div>{['מודל','מודל ושרטוט','שרטוט'].map((n,k)=><button key={k} onClick={()=>setLayout(k)} aria-pressed={layout===k}>{n}</button>)}</div>
 <span>קדחים בגוף <b dir="ltr">{count} / {qty}</b></span>
 <span>נטו גאומטרי <b>{unknown?'חלקי':net.toFixed(2)+' ק״ג'}</b></span>
 <span>{group.length} גיליונות</span></div>
 {!!(unknown||over.length||unattached)&&<div className="warn16">
 {!!unknown&&<span>{unknown} חלקים לבדיקה · אין סיכום נטו</span>}
 {!!over.length&&<span>חריגה ממלאי {stock} מ״מ · {over.map(t=>t.mark+' (+'+(t.length-stock).toFixed(2)+')').join(', ')}</span>}
 {!!unattached&&<span>{unattached} חיבורים ללא גיליון פרט משויך</span>}
 </div>}
 <div className={'body16 layout'+layout}>
 {layout!==2&&<OneView key={pack.assembly.id} model={m} pack={pack} active={item.id} pick={select}/>}
 {layout!==0&&<div className="preview16"><select aria-label="גיליונות המכלול" value={preview?.id??''} onChange={e=>change(e.target.value)}>{group.map(t=><option key={t.id} value={t.id}>{t.id} · {t.title}</option>)}</select>
 {svg?<button className="paper16" aria-label="פתיחת גיליון במרכז השרטוטים" onClick={()=>preview&&sheet(preview.id)} dangerouslySetInnerHTML={{__html:svg}}/>:<p>הגיליון אינו זמין</p>}
 <small>לחצו על הגיליון להגדלה ולעריכה · כמויות הסימונים הן לכל הפרויקט</small></div>}
 </div>
 <div className="rail16">{pack.parts.map(t=><button key={t.id} onClick={()=>select(t.id)} aria-pressed={item.id===t.id}><b dir="ltr">{t.mark}</b> {t.profile}</button>)}</div>
 <div className="measure16"><b dir="ltr">{item.mark}</b><span>אורך {+item.length.toFixed(3)} מ״מ</span>
 <span>קדחים {part.bores.length}/{item.holes.length}</span>
 {part.issue?<strong>{part.issue}</strong>:<><span>נפח שנגרע בקידוח {((part.before!-part.after!)/1000).toFixed(2)} סמ״ק</span><span>נטו {part.net!.toFixed(3)} ק״ג</span></>}
 </div>
 <div className="oneFoot">
 {partRef&&<button onClick={()=>change(partRef.id)}>חלק · {item.mark}</button>}
 {assRef&&<button onClick={()=>change(assRef.id)}>מכלול · {pack.assembly.mark}</button>}
 {group.some(x=>x.kind==='joint')&&<button onClick={()=>change(group.find(x=>x.kind==='joint')!.id)}>פרטי חיבור</button>}
 <button className="pack16" disabled={busy||!!why||!group.length} title={why||'גיליונות משויכים בלבד'} onClick={pdf}>{busy?'מפיק…':'PDF לביקורת · '+group.length}</button></div>
 {err&&<div role="alert">{err}</div>}
 </>
}
