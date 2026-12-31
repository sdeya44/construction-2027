import {useRef,useState} from 'react'
import {viewApi} from './store'
import type {Handle18} from './control18'
import {add,sub,norm,scale,dist,dot,v3} from '../core/vec'
export function anchor(h:Handle18){return h.key==='left'?h.p:h.end}
export function Grip20({h,open}:{h:Handle18;open:(n:number)=>void}){
 const drag=useRef<{x:number;y:number}|null>(null)
 const [tip,T]=useState<{n:number;x:number;y:number;name:string}|null>(null)
 function move(e:React.PointerEvent){
  const start=drag.current,p=viewApi.screen
  if(!start||!p)return
  const origin=anchor(h),a=p(origin),axis=h.run||h.key==='height'?v3(0,0,1):dist(h.p,h.end)>.001?norm(sub(origin,h.key==='left'?h.end:h.p)):h.key==='left'?v3(-1,0,0):v3(1,0,0)
  const b=p(add(origin,scale(axis,1000))),dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy
  if(l2<1)return
  const x=e.clientX-start.x,y=e.clientY-start.y
  let n=h.value+1000*(x*dx+y*dy)/l2,step=e.shiftKey?1:50,name=step+' מ״מ'
  n=Math.round(n/step)*step
  const hit=viewApi.snap20?.(a.x+x,a.y+y,e.altKey)
  if(hit&&!e.shiftKey&&hit.name!=='רשת'){
   const d=dot(sub(hit.p,origin),axis)
   if(e.altKey||Math.hypot(dx*d/1000-x,dy*d/1000-y)<9){n=+(h.value+d).toFixed(2);name=hit.name}
  }
  n=Math.max(h.min,Math.min(h.max,n))
  const q=p(add(origin,scale(axis,n-h.value)))
  T({n,x:q.x-a.x,y:q.y-a.y,name})
 }
 function clear(){drag.current=null;T(null)}
 return <span role="button" aria-label={'גרירת '+h.title} tabIndex={0} data-grip={h.key} className="grip20" title={h.title+' · גרירה בקפיצות 50 מ״מ · Shift לדיוק · Alt לפאה'}
 onKeyDown={e=>{if(e.key==='Enter')open(h.value);if(e.key==='Escape')clear();e.stopPropagation()}}
 onPointerDown={e=>{if(e.button!==0)return;e.stopPropagation();e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY}}}
 onPointerMove={move} onPointerCancel={clear} onPointerUp={e=>{if(!drag.current)return;e.stopPropagation();open(tip?.n??h.value);clear()}}>
 {tip&&<><i style={{width:Math.hypot(tip.x,tip.y),transform:'rotate('+Math.atan2(tip.y,tip.x)+'rad)'}}/><b style={{left:tip.x,top:tip.y}}>{tip.n} · {tip.name}</b></>}
 </span>
}
