import {Split19} from './Atelier'
import { useState,useMemo } from 'react'
import {Section17} from './Desk17'
import { ROLE_NAME,jointName } from '../connect/engine'
import {dist} from '../core/vec'
import {setUi,useStore,viewApi,openJoint} from './store'
import type {Elem} from '../model/types'
const clean=(v:string)=>v.toLowerCase().replace(/[\s×x*/_\-]/g,'')
export function Navigator({close,properties}:{close:()=>void;properties:()=>void}){
 const m=useStore(s=>s.m),u=useStore(s=>s.ui)
 const [q,query]=useState(''),[expanded,expand]=useState<string|null>(null)
 const groups=useMemo(()=>{
  const map=new Map<string,Elem[]>()
  for(const e of m.elems){
   const key=ROLE_NAME[e.role]+' '+e.profile
   if(!clean(key+' '+e.id).includes(clean(q)))continue
   if(!map.has(key))map.set(key,[])
   map.get(key)!.push(e)
  }
  return [...map]
 },[m,q])
 const pick=(ids:string[])=>{properties();setUi({sel:ids,objId:null,solo:null,tool:null})}
 const sel=new Set(u.sel)
 const links=sel.size===1?[...m.joints].filter(([,j])=>[j.site.sec,j.site.sec2,j.site.main,j.site.mate].some(e=>e&&sel.has(e.id))):[]
 return <aside className="nav161" aria-label="סייר המבנה">
 <Split19 axis="left"/><div className="navtitle"><b>סייר המבנה</b><button onClick={close} aria-label="סגירת סייר">×</button></div>
 <input aria-label="חיפוש במבנה" type="search" value={q} onChange={e=>query(e.target.value)} placeholder="חיפוש פרופיל, תפקיד או מזהה" onKeyDown={e=>{if(e.key==='Enter'&&groups.length)pick(groups.flatMap(([,es])=>es.map(e=>e.id)))}}/>
 <div className="ncount">אלמנטים לפי חתך <b>{groups.reduce((s,[,es])=>s+es.length,0)}</b></div>
 <div className="ntree">
 {!groups.length&&<button onClick={()=>query('')}>אין תוצאות · ניקוי חיפוש</button>}
 {groups.map(([key,es])=>{
 const e=es[0]!,active=es.filter(v=>sel.has(v.id)).length
 const show=expanded===key
 return <div key={key}><div className="nrow" data-active={!!active}>
 <button aria-expanded={show} aria-label={'רשימת '+key} onClick={()=>expand(show?null:key)}>{show?'⌄':'‹'}</button>
 <button className="ngroup" title="בחירת כל האלמנטים בקבוצה" onClick={()=>{expand(key);pick(es.map(v=>v.id))}}><Section17 mini name={e.profile}/><span>{ROLE_NAME[e.role]}<strong dir="ltr">{e.profile}</strong></span><b>{es.length}</b></button></div>
 {show&&es.map(v=><button key={v.id} className="nitem" title={v.id} aria-pressed={sel.has(v.id)} onClick={ev=>pick(ev.ctrlKey||ev.metaKey?sel.has(v.id)?u.sel.filter(x=>x!==v.id):[...u.sel,v.id]:[v.id])}><span dir="ltr">{v.id}</span><small dir="ltr">{(dist(v.a,v.b)/1000).toFixed(3)} m</small></button>)}</div>})}
 </div>
 {links.length>0&&<div className="nlinks">מחברים באלמנט<div>{links.map(([id,j],i)=><button key={id} title={id} onClick={()=>{properties();openJoint(id)}}>{u.mode18==="nodes"&&<b>{String(i+1).padStart(2,"0")}</b>}{jointName(j)||"צומת"}<small dir="ltr">{id}</small></button>)}</div></div>}
 <div className="nbottom"><div>נבחרו {u.sel.length}<button disabled={!sel.size&&!u.solo} onClick={()=>{pick([]);viewApi.fit?.()}}>ניקוי בחירה</button></div>
 <div><button disabled={!sel.size} onClick={()=>viewApi.zoom?.()}>תקריב</button><button disabled={!sel.size&&!u.solo} onClick={()=>{if(u.solo){setUi({solo:null});viewApi.fit?.()}else{setUi({solo:u.sel});viewApi.zoom?.()}}}>{u.solo?'הצגת הכול':'בידוד הבחירה'}</button></div></div>
 </aside>
}
export function Welcome({open}:{open:()=>void}){
 return <div className="hero161">
 <div><b dir="ltr">KAYAN STEEL　 /　 ONE 26.0</b><h1>יצירת מבנה</h1><p>בחרו תבנית כדי להתחיל בתכנון או פתחו פרויקט שמור.</p><button onClick={open}>פתיחת פרויקט קיים　↖</button></div>
 <svg viewBox="0 0 380 170" fill="none" aria-hidden>
 {Array.from({length:6},(_,i)=><g key={i} transform={'translate('+i*32+' '+(48-i*8)+')'} stroke={i?'#8dd4e2':'#f4fffe'} strokeWidth={i?1.2:2.2}><path d="M20 80V12L98 -5 191 38V112M20 80l171 32M20 35l22-28M191 62l-22-34M20 12l171 26" /><path d="M20 80l171-42M20 12l171 100" strokeDasharray="3 4" opacity=".35"/></g>)}
 {[[20,80],[20,12],[59,3],[98,-5],[144,16],[191,38],[191,112]].map(([x,y],i)=><path key={i} d={'M'+x+' '+(y!+48)+'l160-40'} stroke="#56e5cf" strokeWidth="1.4"/>)}
 </svg></div>
}
