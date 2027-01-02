import {dist} from '../../core/vec'
import type {Elem} from '../../model/types'
import type {Scene3} from './scene'

// Project the two design nodes each frame. The displayed value is the
// unprojected model axis, independent of zoom and machining operations.
export function projectAxis(svg:SVGSVGElement|null,scene:Scene3,elem:Elem|undefined){
 if(!svg||!elem)return
 const a=scene.px(elem.a),b=scene.px(elem.b),dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
 const w=svg.parentElement!.clientWidth,h=svg.parentElement!.clientHeight
 if(!(d>90)||[a,b].some(p=>p.z < -1||p.z>1||p.x<0||p.y<0||p.x>w||p.y>h)){svg.style.display='none';return}
 svg.style.display='block'
 const x=(a.x+b.x)/2,y=(a.y+b.y)/2
 const u=dx/d,v=dy/d,sign=(x-w/2)*(-v)+(y-h/2)*u<0?-1:1
 const offset=(k:number)=>({x:x-k*v*sign,y:y+k*u*sign})
 const k=(elem.role==="rafter"?[-64,100,52,-52]:[34,-34,52,-52]).find(k=>{const q=offset(k);return q.x>87&&q.x<w-87&&q.y>76&&q.y<h-44&&[a,b].every(p=>p.x-k*v*sign>5&&p.x-k*v*sign<w-5&&p.y+k*u*sign>6&&p.y+k*u*sign<h-5)})
 if(!k){svg.style.display='none';return}
 const ox=-k*v*sign,oy=k*u*sign
 const A=a.x+ox,B=a.y+oy,C=b.x+ox,D=b.y+oy
 const tick=(i:number,j:number)=>'M'+(i-5*(u+v))+' '+(j-5*(v-u))+'l'+10*(u+v)+' '+10*(v-u)
 svg.children[0]!.setAttribute('d',`M${a.x} ${a.y}L${A} ${B}L${C} ${D}L${b.x} ${b.y}`+tick(A,B)+tick(C,D))
 let turn=Math.atan2(dy,dx)*180/Math.PI;if(turn>=89.5)turn-=180;if(turn< -90.5)turn+=180
 svg.children[1]!.setAttribute('transform',`translate(${x+ox},${y+oy}) rotate(${turn.toFixed(1)})`)
 // אותו סגנון כמו שאר המידות: מ״מ, על הקו ובזווית שלו
 const text=svg.querySelector('text')!,label=String(+dist(elem.a,elem.b).toFixed(1))
 if(text.textContent!==label){text.textContent=label;const n=label.length*7.4+12,r=svg.querySelector('rect')!;r.setAttribute('width',String(n));r.setAttribute('x',String(-n/2))}
}
