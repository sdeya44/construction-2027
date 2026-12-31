import {stamp} from '../../core/source'
import {useState,useEffect,useMemo,type PointerEvent} from 'react'
import {makeDim,renderDims,type ReviewDim} from '../../drawing/manual151'
import {sheetToSvg} from '../../drawing/svg'
import {sheetsToPdf} from '../../drawing/pdf'
import {assertRelease} from '../../release'
import type {SheetRef} from '../../drawing/set'
import type {Project} from '../../model/types'
import {commit,undo,redo,useStore} from '../store'
import {deliver} from '../deliver'

export function usePlateMeasure(p:Project,r:SheetRef|undefined,enabled:boolean,blocked:boolean){
 const sheet=useMemo(()=>{if(!enabled||r?.kind!=='part')return;try{return r.make()}catch{return}},[enabled,r])
 const v=sheet?.plateView
 const [axis,setAxis]=useState<0|1>(0),[active,start]=useState(false),[a,setA]=useState(''),[b,setB]=useState(''),[msg,say]=useState(''),[moving,move]=useState<ReviewDim>(),[writing,write]=useState(false)
 const [off,setOff]=useState(0)
 const canUndo=useStore(s=>s.canUndo),canRedo=useStore(s=>s.canRedo)
 function reset(){setA('');setB('');move(undefined);say('');setOff(0);start(false)}
 useEffect(reset,[r?.id,enabled,p])
 if(!sheet||!v||!r)return null
 const all=p.reviewDims??[],here=all.filter(t=>t.part===v.part||t.mark===v.mark)
 const dims=here.filter(t=>t!==moving)
 const result=renderDims(sheet,dims)
 const add=(d:ReviewDim)=>{commit(q=>({...q,reviewDims:[...(q.reviewDims??[]).filter(t=>t!==moving),d]}));reset()}
 function remove(d:ReviewDim){commit(q=>({...q,reviewDims:q.reviewDims?.filter(t=>t!==d)}));reset()}
 const name=(id:string)=>v.anchors.find(x=>x.id===id)?.label??'ייחוס חסר'
 function pick(id:string){
  say('')
  if(!a||b){setA(id);setB('');move(undefined);return}
  try{
   makeDim(v!,a,id,axis,10)
   if(dims.some(t=>t.axis===axis&&((t.a===a&&t.b===id)||(t.b===a&&t.a===id))))throw Error('המידה כבר קיימת בשכבת הביקורת')
   setB(id)
  }catch(e){say((e as Error).message)}
 }
 function offset(e:PointerEvent<HTMLDivElement>){
  const el=e.currentTarget.querySelector('svg')!,mat=el.getScreenCTM()
  if(!mat)return 0
  const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse()),coords=v!.anchors.map(x=>x.paper[1-axis])
  const cursor=axis?point.x:sheet!.h-point.y,lo=Math.min(...coords),hi=Math.max(...coords)
  return Math.round((cursor<lo?cursor-lo:cursor>hi?cursor-hi:0)*2)/2
 }
 function down(e:PointerEvent<HTMLDivElement>){
  if(!active)return false
  if(blocked||writing||e.button!==0)return true
  const hit=(e.target as Element).closest('[data-pin]')?.getAttribute('data-pin')
  if(hit!=null&&!b){pick(v!.anchors[+hit].id);return true}
  if(!a||!b){say('בחרו נקודה מסומנת על המבט');return true}
  try{
   const d=makeDim(v!,a,b,axis,offset(e))
   if(Math.abs(d.offset)>120)throw Error('יש לבחור מיקום קרוב יותר')
   const test=renderDims(sheet!,[...dims,d])
   if(test.errors.length)throw Error(test.errors[0])
   add(d)
  }catch(e){say((e as Error).message)}
  return true
 }
 const hover=(e:PointerEvent<HTMLDivElement>)=>{if(active&&b){setOff(offset(e));say('')}}
 let value='',preview:typeof result.extra=[],bad=''
 if(a&&b)try{
  const d=makeDim(v,a,b,axis,off)
  value=d.value+' מ״מ'
  if(off){
   const test=renderDims(sheet,[...dims,d])
   if(!test.errors.length&&Math.abs(off)<=120)preview=test.extra.slice(result.extra.length)
   else bad=test.errors[0]||'מחוץ לטווח'
  }
 }catch{bad='בחרו מחדש'}
 const layer=(ents:typeof result.extra,color:string)=>{
  const s=sheetToSvg({...sheet,ents,title:{...sheet.title,logo:undefined}})
  return '<g class="manual151">'+s.slice(s.indexOf('/>',s.indexOf('<rect'))+2,s.lastIndexOf('</svg>')).replace(/(stroke|fill)="rgb\([^)]+\)"/g,'$1="'+color+'"')+'</g>'
 }
 const pins=active?v.anchors.map((x,i)=>{
  const selected=x.id===a||x.id===b
  return '<circle data-pin="'+i+'" cx="'+x.paper[0]+'" cy="'+(sheet.h-x.paper[1])+'" r="'+(selected?2.5:1.95)+'" stroke="white" stroke-width=".55" fill="'+(selected?'#e67824':i<4?'#137f99':'#2a59cf')+'"><title>'+x.label+'</title></circle>'
 }).join(''):''
 const svg=sheetToSvg(sheet).replace('</svg>',layer(result.extra,'#006b86')+layer(preview,'#c2540a')+pins+'</svg>')
 async function pdf(){
  write(true);say('')
  try{await deliver('draft',()=>r!.id+'-review.pdf','application/pdf',rel=>{
   assertRelease(rel,sheet!)
   if(rel.kind!=='draft'||result.errors.length||active||!dims.length)throw Error('בדקו את שכבת הביקורת')
   const sh=stamp({...sheet!,ents:sheet!.ents.slice()},rel.p,sheet!)
   sh.ents.push(...result.extra,{k:'text',layer:'TEXT',p:{x:sh.w/2,y:sh.h-7},s:'מידות ביקורת בלבד • לא לייצור',h:3,align:'center',bold:true})
   return sheetsToPdf(rel,[sh],{title:'ביקורת מידות '+r!.id})
  })}catch(e){say((e as Error).message)}finally{write(false)}
 }
 const tools=<div className="measure151">
 <div><strong>מידות ביקורת</strong>
 {([0,1] as const).map(k=><button key={k} disabled={blocked||writing} aria-pressed={active&&axis===k} onClick={()=>{reset();setAxis(k);start(true)}}>{k?'↕ אנכית':'↔ אופקית'}</button>)}
 {active&&<button onClick={reset}>ביטול בחירה</button>}
 <button disabled={blocked||writing||!canUndo} onClick={undo} title="ביטול הפעולה האחרונה בפרויקט">ביטול פעולה</button>
 <button disabled={blocked||writing||!canRedo} onClick={redo}>חזרה</button>
 <button disabled={blocked||writing||active||!!result.errors.length||!dims.length} onClick={pdf}>PDF עם מידות</button></div>
 <div role="status">{msg||bad||(!active?'בחרו כיוון להוספת מידה. השכבה נשמרת בפרויקט ומופיעה רק ב־PDF עם מידות.':!a?'1 / 3  בחרו מרכז קדח בכחול או פינת מעטפת בטורקיז':!b?'2 / 3  '+name(a)+'  ·  בחרו נקודה שנייה':'3 / 3  '+name(a)+' ← '+name(b)+'  ·  '+value+'  ·  לחצו מחוץ לפלטה למיקום')}</div>
 {result.errors.map((e,i)=><strong key={i}>{e}</strong>)}
 {here.map((t,i)=><div key={i} className="picked151"><span>{t.axis?'↕':'↔'} {t.value} מ״מ　{name(t.a)} ← {name(t.b)}</span>
 <button disabled={blocked||writing||!!result.errors.length} onClick={()=>{reset();setAxis(t.axis);setA(t.a);setB(t.b);move(t);start(true)}}>הזזה</button>
 <button disabled={blocked||writing} onClick={()=>remove(t)}>הסרה</button></div>)}
 </div>
 return {tools,svg,down,hover,active}
}
