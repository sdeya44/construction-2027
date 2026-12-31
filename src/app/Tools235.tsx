import {InPanel} from './shell/InPanel'
import {useLayoutEffect,useRef,useState} from 'react'
import {get,setUi,useStore,viewApi} from './store'
import {moveElements,turn235,moveEnd} from './actions'
import {add,scale,sub,dist,v3,type Vec3} from '../core/vec'
import {transform235} from './transform235'
import type {Elem} from '../model/types'
import './tools235.css'
const modes=['הזזה','העתקה','סיבוב','קצה']
const keys=['x','y','z'] as const
const mm=(v:number)=>+v.toFixed(3)
const close=()=>setUi({inspect23:undefined})
const center=(e:Elem)=>scale(add(e.a,e.b),.5)
export function Tools235({rows}:{rows:Elem[]}){
 const {busy,failed,p}=useStore(s=>s),first=rows[0]!
 const [mode,M]=useState(0),[offset,D]=useState(['0','0','0']),[angle,A]=useState('90'),[times,N]=useState('1'),[pivot,P]=useState('mid'),[axis,X]=useState('free'),[note,H]=useState(''),[copy,C]=useState(false),[allow,L]=useState(false)
 const root=useRef<HTMLDivElement>(null),line=useRef<SVGPathElement>(null),drag=useRef<{x:number;y:number;pt:Vec3}|null>(null)
 const d=v3(Number(offset[0]),Number(offset[1]),Number(offset[2])),rotate=mode===2,duplicate=mode===1||rotate&&copy,end=mode===3,key=pivot==='b'?'b':'a'
 const base=end?first[key]:pivot==='mid'?scale(rows.reduce((p,e)=>add(p,center(e)),v3()),1/rows.length):first[key]
 const n=mode===1?Number(times):1
 const countOK=Number.isInteger(n)&&n>=1&&n<=100&&rows.length*n<=5000
 const detached=!duplicate&&rows.some(e=>e.objId)
 const split=rows.some(e=>!p.elements.some(x=>x.id===e.id)&&!e.objId||/~\d+$/.test(e.id)||p.splices[e.id]?.length)
 const valid=countOK&&!split&&(rotate?Number.isFinite(+angle)&&+angle%360!==0:offset.every(s=>s.trim()&&Number.isFinite(+s)&&Math.abs(+s)<=1e6)&&dist(d,v3())>=1&&(!end||dist(add(base,d),first[key==='a'?'b':'a'])>=50))
 function change(m:number){M(m);P(m===3?'b':'mid');D(['0','0','0']);H('');L(false)}
 function apply(){
  if(!valid||busy||failed||get().p!==p||(detached&&!allow))return
  const ids=rows.map(e=>e.id)
  if(rotate)turn235(ids,base,+angle,copy)
  else if(end)moveEnd(first.id,key,add(base,d))
  else moveElements(ids,d,duplicate,n)
  close()
 }
 useLayoutEffect(()=>{
  const draw=()=>{
   const screen=viewApi.screen;if(!screen||!root.current)return
   const place=(name:string,p:Vec3)=>{
    const a=screen(p),el=root.current?.querySelector<HTMLElement>('[data-point="'+name+'"]')
    if(el)el.style.transform='translate('+a.x+'px,'+a.y+'px) translate(-50%,-50%)'
   }
   place('mid',base);place('a',first.a);place('b',first.b)
   let path=''
   if(valid)for(let i=1;i<=n;i++)for(const e of rows){
    const after=end?{...e,[key]:add(base,d)}:transform235(e,base,rotate?v3():scale(d,i),rotate?+angle:0)
    const a=screen(after.a),b=screen(after.b)
    path+='M'+a.x+' '+a.y+'L'+b.x+' '+b.y
   }
   line.current?.setAttribute('d',path)
  }
  viewApi.pointer23=draw;draw()
  return ()=>{if(viewApi.pointer23===draw)delete viewApi.pointer23}
 })
 function grip(name:'a'|'b'|'mid'){
  return <button data-point={name} key={name} onPointerDown={e=>{
   if(e.button!==0)return
   if(name!=='mid'){change(3);P(name)}
   const pt=name==='mid'?base:first[name]
   drag.current={x:e.clientX,y:e.clientY,pt};e.currentTarget.setPointerCapture(e.pointerId)
  }} onPointerMove={e=>{
   const start=drag.current,screen=viewApi.screen;if(!start||!screen)return
   const a=screen(start.pt),dx=e.clientX-start.x,dy=e.clientY-start.y
   const snap=e.shiftKey?null:viewApi.snap20?.(a.x+dx,a.y+dy,e.altKey)
   let q=v3(),msg=''
   if(snap){q=sub(snap.p,start.pt);msg=snap.name}
   else{
    const step=e.shiftKey?1:10
    const dir=keys.map(k=>{const b=screen(add(start.pt,{...v3(),[k]:1000}));return {x:b.x-a.x,y:b.y-a.y}})
    if(axis==='free'){
     const [i,j]=[dir[0]!,dir[1]!],det=i.x*j.y-i.y*j.x
     if(Math.abs(det)<1){H('בחרו ציר או שנו מבט');return}
     q=v3(1000*(dx*j.y-dy*j.x)/det,1000*(dy*i.x-dx*i.y)/det,0)
    }else{
     const i=dir['xyz'.indexOf(axis)]!,l=i.x*i.x+i.y*i.y
     if(l<1){H('הציר ניצב למסך');return}
     q[axis as keyof Vec3]=1000*(dx*i.x+dy*i.y)/l
    }
    for(const k of keys)q[k]=step*Math.round(q[k]/step)
    msg=step+' mm'
   }
   if(axis!=='free'){for(const k of keys)if(axis!==k)q[k]=0;msg+=' · '+axis.toUpperCase()}
   D(keys.map(k=>String(mm(q[k]))));H(msg)
  }} onPointerCancel={()=>drag.current=null} onPointerUp={()=>drag.current=null}>{name==='mid'?'✥':name.toUpperCase()}</button>
 }
 return <><div className="handles235" ref={root}><svg><path ref={line}/></svg>
 {!rotate&&!end&&(rows.length>1||pivot==='mid')&&grip('mid')}{rows.length===1&&!rotate&&grip('a')}{rows.length===1&&!rotate&&grip('b')}</div>
 <InPanel><aside className="inspect23 tool235" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close()}}>
 <header><strong>עריכה מדויקת · {rows.length} בבחירה</strong><button onClick={close}>×</button></header>
 <section><div className="modes235">{modes.map((name,i)=>i!==3||rows.length===1?<button key={name} aria-pressed={mode===i} onClick={()=>change(i)}>{name}</button>:null)}</div>
 <form onSubmit={e=>{e.preventDefault();apply()}}>
 <label>{end?'קצה להזזה':'נקודת ייחוס'}<select value={pivot} onChange={e=>P(e.target.value)}>{!end&&<option value="mid">מרכז הבחירה</option>}<option value="a">A · ראשון</option><option value="b">B · ראשון</option></select></label>
 {rotate?<><label>סביב Z במעלות<input type="number" step="any" value={angle} onChange={e=>A(e.target.value)}/></label><label>שמירת המקור<input type="checkbox" checked={copy} onChange={e=>C(e.target.checked)}/></label></>:<>
 <small>גרירת ידית · Alt לפאה · Shift לדיוק ללא הצמדה</small>
 <div className="modes235" dir="ltr">{['free',...keys].map(k=><button key={k} type="button" onClick={()=>X(k)} aria-pressed={axis===k}>{k==='free'?'XY + Snap':k.toUpperCase()}</button>)}</div>
 {keys.map((k,i)=><label key={k} dir="ltr">Δ {k.toUpperCase()} · mm<input aria-label={'delta '+k} type="number" step="any" value={offset[i]} onChange={e=>D(offset.map((v,j)=>i===j?e.target.value:v))}/></label>)}
 {mode===1&&<label>עותקים במרווח קבוע<input type="number" min={1} max={100} value={times} onChange={e=>N(e.target.value)}/></label>}
 {note&&<b>{note}</b>}</>}
 {split?<p>יש לבחור אלמנטים שלמים ללא חלוקת ייצור.</p>:detached?<label className="warn235"><input type="checkbox" checked={allow} onChange={e=>L(e.target.checked)}/>אישור ניתוק הבחירה ממחולל המבנה והפיכתה לאלמנטים חופשיים</label>:<small>{duplicate?'עותקים חופשיים ללא העתקת הגדרות מחבר ועומסים.':'האלמנטים הסמוכים נשארים במקומם.'}</small>}
 <button disabled={!valid||busy||!!failed||detached&&!allow} type="submit">אישור {modes[mode]}　↵</button>
 </form></section></aside></InPanel></>
}
