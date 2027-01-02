import {useState,useEffect,useRef,useMemo} from 'react'
import {v3,add,type Vec3} from '../core/vec'
import {at,bind,gridWarnings,campus,corners,GRID,local,modularFrame,resolvePlacement,turn,type Binding,type Frame} from '../structures/placement'
import type {Project,StructObj} from '../model/types'
import {buildStructure,generatorOf} from '../structures'
import {withParam} from './actions'
import {get,commit,setUi,subscribe,viewApi} from './store'

const labels={SW:'שמאל למטה',SE:'ימין למטה',NW:'שמאל למעלה',NE:'ימין למעלה'}
const mm=(v:number)=>Number(v.toFixed(2))
function diagram(base:Project,p:Project,id:string,select:(id:string)=>void){
 const grid=modularFrame(p)
 const zones=p.objects.map(o=>({id:o.id,name:o.name,f:local(o),b:o.placement26}))
 if(grid)zones.unshift({id:GRID,name:'רשת תאים',f:grid,b:undefined})
 const vertices=(f:Frame)=>[at(f,'SW'),at(f,'SE'),at(f,'NE'),at(f,'NW')]
 const previous=base.objects.map(o=>vertices(local(o))).filter((v,i)=>v.some((pt,k)=>{
  const o=p.objects.find(a=>a.id===base.objects[i].id)
  if(!o)return false
  const next=vertices(local(o))[k]
  return Math.hypot(next.x-pt.x,next.y-pt.y)>.01
 }))
 const pts=[...zones.flatMap(z=>vertices(z.f)),...previous.flat()],xs=pts.map(v=>v.x),ys=pts.map(v=>v.y)
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
 const s=Math.min(682/Math.max(1,w),355/Math.max(1,h))
 const X=(v:Vec3)=>380+s*(v.x-x-w/2),Y=(v:Vec3)=>212-s*(v.y-y-h/2)
 function line(a:Vec3,b:Vec3,key:string){return <line key={key} x1={X(a)} y1={Y(a)} x2={X(b)} y2={Y(b)} stroke="#678da2" strokeWidth="1"/>}
 return <svg viewBox="0 0 760 424" className="map26">
 {zones.map(z=>{
  const v=vertices(z.f),f=z.f,world=(x:number,y:number)=>add(f.origin,turn(v3(x,y),f.rot))
  const active=z.id===id,c=active?'#007872':z.b?'#b85b16':'#21496c'
  const cx=(X(v[0])+X(v[2]))/2,cy=(Y(v[0])+Y(v[2]))/2
  return <g key={z.id} data-zone={z.id} onClick={()=>{if(z.id!==GRID)select(z.id)}} style={{cursor:'pointer'}}>
  <polygon points={v.map(a=>X(a)+','+Y(a)).join(' ')} fill={c} fillOpacity={active?.16:.06} stroke={c} strokeWidth={active?3:2}/>
  {f.x.map(a=>line(world(a,f.y[0]),world(a,f.y.at(-1)!),'x'+a))}
  {f.y.map(a=>line(world(f.x[0],a),world(f.x.at(-1)!,a),'y'+a))}
  {v.map((a,j)=><circle key={j} cx={X(a)} cy={Y(a)} r="4" fill={c}/>)}
  <rect rx="4" x={cx-62} y={cy-17} width="124" height="34" fill={c}/>
  <text x={cx} y={cy+5} style={{fill:'white',fontSize:14}}>{z.name.slice(0,16)}</text></g>
 })}
 {previous.map((v,i)=><polygon key={'old'+i} points={v.map(a=>X(a)+','+Y(a)).join(' ')} stroke="#596673" strokeDasharray="7 5" strokeWidth={1.8} fill="none" pointerEvents="none"/>)}
 {zones.map(z=>{
  const b=z.b,f=zones.find(a=>a.id===b?.parent)?.f
  if(!b||!f)return null
  const a=at(f,b.to),t=at(z.f,b.from)
  return <g key={z.id} pointerEvents="none" stroke="#db6515" fill="#fff5e2" strokeWidth="3">
   <line x1={X(a)} y1={Y(a)} x2={X(t)} y2={Y(t)}/>{[a,t].map((pt,i)=><circle key={i} cx={X(pt)} cy={Y(pt)} r="6"/>)}
  </g>
 })}
 {zones.filter(z=>z.id===id).map(z=>{
 const obj=p.objects.find(t=>t.id===id)
 if(!obj||typeof obj.params.span!=='number'||!generatorOf(obj.gen).params.some(k=>k.key==='span'))return null
 const a=at(z.f,'NW'),b=at(z.f,'NE')
 const x=(X(a)+X(b))/2,y=(Y(a)+Y(b))/2
 return <g key="span" onClick={()=>document.querySelector<HTMLInputElement>('.mod24 input[aria-label="מפתח במ״מ"]')?.select()} style={{cursor:'pointer'}}>
 <rect x={x-42} y={y-13} width="84" height="26" rx="5" fill="white" stroke="#007872" strokeWidth="1.5"/>
 <text x={x} y={y+5} style={{fontSize:14}}>✎ {obj.params.span}</text></g>
 })}
 </svg>
}
export function Placement26({base,close}:{base:Project;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const t=ref.current!;t.showModal();return()=>t.close()},[])
 const [draft,D]=useState(base),[id,I]=useState(base.objects[0]?.id??''),[auto,A]=useState(base.autoConnect)
 const r=useMemo(()=>{
  try{return {q:resolvePlacement(draft),error:''}}
  catch(e){return {q:draft,error:(e as Error).message}}
 },[draft])
 const q=r.q,o=q.objects.find(t=>t.id===id)!,b=o.placement26
 const pool=q.objects.filter(t=>t.id!==id).map(t=>({id:t.id,name:t.name,f:local(t)}))
 const mf=modularFrame(q);if(mf)pool.unshift({id:GRID,name:'רשת תאים',f:mf})
 function patch(next:StructObj){D({...q,objects:q.objects.map(t=>t.id===id?next:t)})}
 function link(d:Partial<Binding>){if(b)patch({...o,placement26:{...b,...d}})}
 function parent(k:string){
  const f=pool.find(t=>t.id===k)?.f
  patch({...o,placement26:f?bind(o,f,k,'SW','SE'):undefined})
 }
 const field=(name:string,value:number,change:(v:number)=>void)=><label key={name}>{name}<input type="number" aria-label={name} key={id+name+String(b?.parent)} step="any" value={mm(value)} onChange={e=>{if(e.target.value!=='')change(Number(e.target.value))}}/></label>
 const dim=generatorOf(o.gen).params.find(d=>d.key==='span'&&typeof o.params.span==='number')
 const warnings=gridWarnings(q)
 const diff=q.objects.map(t=>{
  const old=base.objects.find(v=>v.id===t.id)
  return {t,old,dx:t.origin.x-(old?.origin.x??0),dy:t.origin.y-(old?.origin.y??0),dz:t.origin.z-(old?.origin.z??0)}
 })
 const err=r.error||q.objects.some(t=>{
  const d=generatorOf(t.gen).params.find(a=>a.key==='span'),v=t.params.span
  return d&&typeof v==='number'&&(v<(d.min??0)||v>(d.max??Infinity))
 })&&'מפתח מחוץ לתחום המחולל'||''
 function apply(){
  if(err||get().p!==base||get().busy)return
  const stop=subscribe(()=>{if(!get().busy){stop();requestAnimationFrame(()=>viewApi.fit?.())}})
  commit(()=>({...q,autoConnect:auto,forces:null,approval:null}))
  setUi({ws:'model',sel:[],solo:null,objId:null,view:{k:'3d'}});close()
 }
 return <dialog className="mod24" dir="rtl" ref={ref} onCancel={close} onKeyDown={e=>e.stopPropagation()}>
 <header><strong>אגפים מקושרים　 /　 תכנית צירים</strong><button onClick={close}>סגירה ✕</button></header>
 <div className="body24"><aside>
 <label>אגף לעריכה<select value={id} onChange={e=>I(e.target.value)}>{q.objects.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>עיגון אל<select value={b?.parent??''} onChange={e=>parent(e.target.value)}><option value="">עצמאי במרחב</option>{pool.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 {b&&<>{(['to','from'] as const).map(k=><label key={k}>{k==='to'?'פינה באגף המארח':'פינה באגף הנבחר'}<select value={b[k]} onChange={e=>link({[k]:e.target.value})}>{corners.map(c=><option key={c} value={c}>{c} · {labels[c]}</option>)}</select></label>)}
 <button onClick={()=>link({offset:v3()})}>הצמד פינות • אפס היסט</button></>}
 <div className="opening25">{(['x','y','z'] as const).map(k=>field((b?'היסט ':'מוצא ')+k.toUpperCase(),(b?.offset??o.origin)[k],v=>b?link({offset:{...b.offset,[k]:v}}):patch({...o,origin:{...o.origin,[k]:v}})))}
 {field(b?'זווית יחסית °':'סיבוב °',b?.yaw??o.rot,v=>b?link({yaw:v}):patch({...o,rot:v}))}</div>
 {dim&&field('מפתח במ״מ',Number(o.params.span),v=>{
  const original=base.objects.find(t=>t.id===id)??o
  const updated=withParam(original,'span',v,q.settings.stockLength)
  patch({...o,params:updated.params,axes:updated.axes})
 })}
 <small>שיוך וניתוק שומרים מיקום. ההיסט נמדד בצירים המקומיים של המארח. פינות נקבעות לפי גבול הצירים, ללא זיזים.</small>
 <button onClick={()=>{D(base);I(base.objects[0].id);A(base.autoConnect)}}>איפוס טיוטה</button>
 </aside><article>
 <b>בחרו אגף בשרטוט　 •　 כתום מסמן עיגון • קו מקווקו מציג מיקום קודם</b>
 {diagram(base,q,id,I)}
 {!!warnings.length&&<div className="review25">חפיפה בהיטל הצירים • {warnings.slice(0,4).join(' • ')}. יש לבדוק גובה ומרווח פיזי.</div>}
 {err&&<strong role="alert">{err}</strong>}
 <div className="delta26">{diff.map(({t,old,dx,dy,dz})=><button key={t.id} onClick={()=>I(t.id)} aria-pressed={id===t.id}>{t.name}　<bdi dir="ltr">{!old?'חדש':dx||dy||dz?'Δ '+[dx,dy,dz].map(mm).join(', '):old.rot!==t.rot?'↻ '+mm(t.rot)+'°':old.params!==t.params?'שינוי מידות':'ללא תזוזה'}</bdi></button>)}</div>
 <small>שינוי במוצא האגף במ״מ לעומת תחילת העריכה (X, Y, Z) • {q.objects.reduce((n,t)=>n+buildStructure(t,q.settings.stockLength).elems.length,0)} מוטות מחוללים לפני חריגים. ההצמדה אינה מאחדת עמודים ואינה קובעת תמיכה הנדסית.</small>
 </article></div>
 <footer><label><input type="checkbox" checked={auto} onChange={e=>A(e.target.checked)}/> חישוב מחברים אוטומטי</label><small>החלה מאפסת אישור וכוחות מחושבים</small><button disabled={!!err||base===draft&&auto===base.autoConnect||base!==get().p} onClick={apply}>החלה במודל ↗</button></footer>
 </dialog>
}
export function startCampus(base:Project){
 const p=campus(base)
 const stop=subscribe(()=>{if(!get().busy){stop();requestAnimationFrame(()=>viewApi.fit?.())}})
 commit(()=>p);setUi({ws:'model',sel:[],objId:null,solo:null,view:{k:'3d'}})
}
