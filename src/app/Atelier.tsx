import {useState,useEffect,useRef} from 'react'
import {applyTheme,savedTheme} from './panels/Dialogs'
import {get,setUi,viewApi,useStore} from './store'
import {tryProfile} from '../profiles/library'
export function Theme19(){
 const [theme,set]=useState(savedTheme)
 useEffect(()=>{const update=()=>set(savedTheme());window.addEventListener('themechange',update);return ()=>window.removeEventListener('themechange',update)},[])
 return <div className="tone19">{(['dark','light'] as const).map((k,i)=><button key={k} title={i?'פנינה':'גרפיט'} aria-label={i?'פנינה':'גרפיט'} aria-pressed={theme===k} onClick={()=>applyTheme(k)}><i/><span>{i?'פנינה':'גרפיט'}</span></button>)}</div>
}
export function Views19(){
 const box=useRef<HTMLDivElement>(null),{m,ui}=useStore(s=>s)
 useEffect(()=>{
  const root=box.current;if(!root)return
  let frame=0
  const draw=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>viewApi.views19?.(Array.from(root.querySelectorAll('canvas'))))}
  const ro=new ResizeObserver(draw);ro.observe(root);window.addEventListener('themechange',draw);draw()
  return ()=>{ro.disconnect();cancelAnimationFrame(frame);window.removeEventListener('themechange',draw)}
 },[m,ui.sel,ui.show,ui.view,ui.solo,ui.objId,ui.roles18])
 return <div className="views19" ref={box}>{(['front','top','side'] as const).map((key,i)=><div key={key}>
 <button title="הגדלה במבט הראשי" onClick={()=>viewApi.look?.(key)}><b>0{i+2}</b>{['חזית','תכנית גג','מבט צד'][i]}<span>↗</span></button>
 <canvas data-projection={key} aria-label={['חזית','תכנית גג','צד'][i]} title="לחיצה לבחירה · Ctrl להוספה או הסרה" onClick={e=>{
 const c=e.currentTarget,r=c.getBoundingClientRect(),id=viewApi.hit19?.(c,(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
 if(!id||!get().m.elems.some(x=>x.id===id))return
 const s=ui.sel;setUi({sel:e.ctrlKey||e.metaKey?s.includes(id)?s.filter(x=>x!==id):[...s,id]:[id],objId:null,tool:null,mode18:undefined})
 }}/></div>)}</div>
}
export function Split19({axis}:{axis:'left'|'right'|'height'}){
 const key='--'+axis+'19'
 return <div className={'split19 '+axis} title="גרירה לשינוי גודל · לחיצה כפולה לאיפוס" onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onDoubleClick={e=>e.currentTarget.closest('main')?.style.removeProperty(key)} onPointerMove={e=>{
 const el=e.currentTarget,root=el.closest('main');if(!root||!el.hasPointerCapture(e.pointerId))return
 const b=root.getBoundingClientRect(),vertical=axis==='height'
 const value=vertical?b.bottom-e.clientY:axis==='right'?b.right-e.clientX:e.clientX-b.left
 const lo=vertical?125:axis==='right'?302:220,hi=vertical?b.height*.42:Math.min(b.width*.29,495)
 root.style.setProperty(key,Math.round(Math.max(lo,Math.min(hi,value)))+'px')
 }}/>
}
export function Cut19({name,mini=false}:{name:string;mini?:boolean}){
 const p=tryProfile(name),[flat,F]=useState(false)
 if(!p)return null
 const {outline:{outer,holes},props:{b,h}}=p
 const scale=Math.min(100/b,114/h),L=flat?0:75,skew=flat?0:.26
 const xy=({u,v}:typeof outer[number],z=0)=>[89+u*scale+z,106-v*scale+u*scale*skew-z*.42].join(',')
 const path=(z:number)=>[outer,...holes].map(pts=>'M'+pts.map(pt=>xy(pt,z)).join('L')+'Z').join('')
 const sides=[outer,...holes].flatMap(pts=>pts.map((a,i)=>({a,b:pts[(i+1)%pts.length]!}))).sort((a,b)=>(a.a.u+a.b.u-a.a.v-a.b.v)-(b.a.u+b.b.u-b.a.v-b.b.v))
 const svg=<svg role="img" aria-label={'חתך '+name} viewBox={mini?'24 8 195 185':flat?'10 16 158 170':'0 0 232 191'}>
 {!flat&&<><path d={path(L)} fill="#678195" fillRule="evenodd"/>{sides.map(({a,b},i)=><path key={i} d={'M'+[xy(a),xy(a,L),xy(b,L),xy(b)].join('L')+'Z'} fill={'hsl(211,20%,'+(61+23*Math.cos(Math.atan2(b.v-a.v,b.u-a.u)))+'%)'} stroke="#284056" strokeWidth=".45"/>)}</>}
 <path d={path(0)} fill="var(--accent)" stroke="var(--accent)" strokeWidth={mini?3:.55} fillRule="evenodd"/>
 </svg>
 return mini?svg:<div className="cut19"><button className="profile19" title="החלפת מבט חתך" onClick={()=>F(!flat)}>{svg}<span>{flat?'3D':'2D'}</span></button><div><strong dir="ltr">{name}</strong><small>רוחב × גובה במ״מ</small><b dir="ltr">{b} × {h}</b>{p.dims.tw&&p.dims.tf?<small>גוף {p.dims.tw} · אגף {p.dims.tf}</small>:p.dims.t?<small>עובי {p.dims.t} מ״מ</small>:null}</div></div>
}
