import {useLayoutEffect,useState,useRef} from 'react'
import {get,openJoint,setUi,useStore,viewApi} from './store'
import {moveEnd} from './actions'
import {add,sub,scale,norm,dot,dist,type Vec3} from '../core/vec'
import type {Elem} from '../model/types'
import {ROLE_NAME,jointName} from '../connect/engine'
import {FAMILY_NAME} from '../connect/registry'
import {Cut19} from './Atelier'
import {dimensions18} from './control18'
import './select23.css'
const mm=(n:number)=>Number(n.toFixed(2))
function links(e:Elem){
 const u=norm(sub(e.b,e.a))
 return [...get().m.joints.values()].filter(j=>[j.site.sec,j.site.main,j.site.mate,j.site.sec2].some(v=>v?.id===e.id)).map(j=>({j,x:dot(sub(j.site.p,e.a),u)})).sort((a,b)=>a.x-b.x)
}
export function Identity23({e}:{e:Elem}){
 const mode=useStore(s=>s.ui.inspect23),count=links(e).length
 return <div className="identity23">
 <Cut19 mini name={e.profile}/><strong>{ROLE_NAME[e.role]}<small dir="ltr">{e.id}</small></strong>
 <button data-action="length" aria-pressed={mode==='length'} onClick={()=>setUi({inspect23:mode==='length'?undefined:'length'})}>אורך ציר　<b dir="ltr">{mm(dist(e.a,e.b))} mm</b>　✎</button>
 <button data-action="links" aria-pressed={mode==='links'} onClick={()=>setUi({inspect23:mode==='links'?undefined:'links'})}>צמתים ומחברים　<b>{count}</b></button>
 </div>
}
function Guide23({a,b,tag}:{a:Vec3;b:Vec3;tag:string}){
 const g=useRef<SVGGElement>(null)
 useLayoutEffect(()=>{
  const draw=()=>{const v=g.current,p=viewApi.screen;if(!v||!p)return
   const start=p(a),end=p(b)
   v.setAttribute('transform','translate('+end.x+','+end.y+')')
   v.children[0]?.setAttribute('d','M0 0L'+(start.x-end.x)+' '+(start.y-end.y))
  }
  viewApi.pointer23=draw;draw()
  return ()=>{if(viewApi.pointer23===draw)delete viewApi.pointer23}
 },[a,b])
 return <svg className="guide23"><g ref={g}><path stroke="#ec8112" strokeWidth="4" strokeDasharray="8 5"/><circle r="14" fill="#fbb44560" stroke="#e07a0b" strokeWidth="3"/><circle r="4" fill="#fb9b14"/><rect x="-24" y="-45" width="48" height="24" rx="5" fill="#13334a"/><text textAnchor="middle" fill="white" y="-28">{tag}</text></g></svg>
}
function Lens235({id}:{id:string}){
 const cv=useRef<HTMLCanvasElement>(null)
 useLayoutEffect(()=>{const timer=setTimeout(()=>{if(cv.current)viewApi.views19?.([cv.current])},90);return()=>clearTimeout(timer)},[id])
 return <canvas className="lens235" data-joint={id} data-scale="1" ref={cv}/>
}
export function Select23({e}:{e:Elem}){
 const {ui,p,busy,failed}=useStore(s=>s),nodes=links(e),length=dist(e.a,e.b)
 const [index,I]=useState(0),[fixed,F]=useState<'a'|'b'>('a'),[val,V]=useState(String(mm(length)))
 const close=()=>setUi({inspect23:undefined})
 const active=nodes[index]??nodes[0],o=p.objects.find(x=>x.id===e.objId)
 const free=p.elements.find(x=>x.id===e.id),n=Number(val),end=fixed==='a'?'b':'a'
 const valid=Number.isFinite(n)&&n>=50&&n<=1000000&&Math.abs(n-length)>.005
 const next=add(e[fixed],scale(norm(sub(e[end],e[fixed])),n))
 const canMove=free&&!p.splices[e.id]?.length&&dist(free.a,e.a)<.01&&dist(free.b,e.b)<.01
 const params=o?dimensions18(o,true).filter(x=>!x.gap&&(x.key.startsWith('width')||(['column','post'].includes(e.role)?['height','high'].includes(x.key):e.role==='rafter'?['left','right','slope','span'].includes(x.key):['height','span'].includes(x.key)||x.bay!==undefined))):[]
 const list=ui.inspect23==='links'
 return <>{!ui.slice22&&(list&&active?<Guide23 a={active.j.site.p} b={active.j.site.p} tag={'J'+(nodes.indexOf(active)+1)}/>:canMove&&valid?<Guide23 a={e[fixed]} b={next} tag={end.toUpperCase()}/>:null)}
 <aside className="inspect23" onKeyDown={ev=>{ev.stopPropagation();if(ev.key==='Escape')close()}}>
 <header><b>{list?'מחברים לאורך האלמנט':'עריכת אורך ציר'}</b><button onClick={close} aria-label="סגירת עריכת אלמנט">×</button></header>
 <section><div className="caption23"><b dir="ltr">{e.profile}</b><span dir="ltr">{mm(length)} mm</span></div>
 <svg className="line23" viewBox="0 0 300 56" direction="ltr">
 <path d="M16 17H284V31H16Z" fill="#9caebf" stroke="#425e73"/><path d="M16 20H284M16 29H284" stroke="#e3eff8" strokeWidth="2"/>
 {list?nodes.map(({j,x},i)=><circle key={j.id} cx={16+268*Math.min(1,Math.max(0,x/length))} cy="24" onMouseEnter={()=>I(i)} onClick={()=>I(i)} r={i===index?8:5} fill={i===index?'#ffad31':'#0b8c87'} stroke="#fff"/>):<circle cx={fixed==='a'?16:284} cy="24" r="7" fill="#07887f"/>}
 <text x="10" y="50">A</text><text x="279" y="50">B</text></svg>
 {list?<>{nodes.length?<><small>מרחק מוקרן מ־A במ״מ · לחיצה לעריכת הצומת</small>
 {active&&<Lens235 id={active.j.id}/>}<div className="joints23">{nodes.map(({j,x},i)=><button key={j.id} onMouseEnter={()=>I(i)} onFocus={()=>I(i)} aria-pressed={i===index} onClick={()=>openJoint(j.id)}><b dir="ltr">J{i+1}</b><span>{jointName(j)||FAMILY_NAME[j.family]}<small>{j.type?'עריכת מחבר':'בחירת מחבר'}</small></span><code dir="ltr">{mm(x)}</code></button>)}</div></>:<p>לא זוהו צמתים באלמנט הזה.</p>}</>:canMove?
 <form onSubmit={ev=>{ev.preventDefault();if(valid&&!busy&&!failed&&get().p===p)moveEnd(e.id,end,next)}}>
 <label>קצה קבוע　{(['a','b'] as const).map(k=><button type="button" key={k} aria-pressed={k===fixed} onClick={()=>F(k)}>{k.toUpperCase()}</button>)}</label>
 <label>אורך במ״מ<input type="number" min={50} step="any" autoFocus onFocus={ev=>ev.target.select()} value={val} onChange={ev=>V(ev.target.value)}/></label>
 <p>רק הקצה {end.toUpperCase()} יזוז. יש לבדוק מחדש את החיבורים לאלמנטים סמוכים.</p>
 <button disabled={!valid||busy||!!failed} type="submit">אישור שינוי</button></form>:
 <><small>{params.length?'האורך נגזר מהסככה. בחירת מידה תשנה את הגאומטריה המשותפת.':'האורך נגזר מהמבנה או מחלוקת הפרופיל. עריכה דרך הגדרות המקור.'}</small>
 {params.map(h=><button key={h.key} className="param23" onClick={()=>setUi({objId:o!.id,request20:{key:h.key,side:0,op:'edit'},mode18:'dims',slice22:undefined,solo:null,tool:null})}>{h.title}<b dir="ltr">{h.value}{h.key==='slope'?'%':' mm'}</b></button>)}</>}
 </section></aside></>
}
