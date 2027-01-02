import type {StructObj} from '../model/types'
import {v3,type Vec3} from '../core/vec'
import {transverse,parseLayout} from '../structures/shed-layout'
import {Reader} from '../structures/kit'
import {sec} from '../profiles/sec'
import {divide} from '../structures/kit'
import {purlinDistances} from '../structures/shed-layout'
import {get,resultOn} from './store'
import {shed,roofRows} from '../structures/shed'
export type Handle18={key:string;title:string;value:number;min:number;max:number;p:Vec3;end:Vec3;offset:number;bay?:number;run?:number;gap?:{side:'L'|'R';index:number;rows:number[];length:number;cos:number;width:number}}
export function dimensions18(o:StructObj,multi=false){
 const handles:Handle18[]=[]
 if(o.gen!=='shed')return handles
 const reader=new Reader(o,shed.params),parsed=parseLayout(o.params.layout)
 if(parsed.error||(!multi&&reader.num('nspan')!==1))return handles
 const {left,right}=parsed.layout,bays=reader.spans('bays'),W=reader.num('span'),h=reader.num('height'),s=reader.num('slope'),mono=reader.str('roof')==='mono'
 const count=reader.num('nspan'),widths=transverse(W,count,parsed.layout),width=widths.reduce((a,b)=>a+b,0)
 const t=o.rot*Math.PI/180,pt=(x:number,y:number,z:number)=>v3(o.origin.x+x*Math.cos(t)-y*Math.sin(t),o.origin.y+y*Math.cos(t)+x*Math.sin(t),o.origin.z+z)
 const roof=(x:number)=>pt(x,0,h+(mono?x:Math.min(x,width-x,W/2))*s/100)
 const put=(key:string,title:string,value:number,min:number,max:number,p:Vec3,end:Vec3,offset:number,bay?:number)=>handles.push({key,title,value,min,max,p,end,offset,bay})
 put('span',count>1?'מפתח 1':'מפתח',W,3000,60000,pt(0,0,0),pt(W,0,0),-46)
 let xx=W
 for(let i=1;i<count;i++){const v=widths[i]!;put('width'+i,'מפתח '+(i+1),v,3000,60000,pt(xx,0,0),pt(xx+v,0,0),-46);xx+=v}
 put('height','גובה בציר הראשון',h,2200,20000,pt(0,0,0),roof(0),-70)
 put('left','קונזולה שמאל',left,0,6000,roof(-left),roof(0),62)
 put('right','קונזולה ימין',right,0,6000,roof(width),roof(width+right),62)
 put('slope','שיפוע',s,2,60,roof(0),roof(mono?width:W/2),60)
 let y=0
 bays.forEach((b,i)=>{put('bay'+i,'מרווח '+(i+1),b,1500,12000,pt(0,y,0),pt(0,y+b,0),42,i);y+=b})
 const run=mono?width:W/2
 put('high',mono?'גובה צד גבוה':'גובה רכס',+(h+run*s/100).toFixed(3),h+run*.02,h+run*.6,pt(run,0,0),roof(run),65)
 handles[handles.length-1]!.run=run
 if(count>1)return handles
 const posts=reader.bool('gable')?divide(0,W,reader.num('postStep')).slice(1,-1):[]
 const cos=1/Math.hypot(1,s/100),sp=sec(reader.str('purlin'))
 for(const side of ['L','R'] as const){
  if(mono&&side==='R')continue
  const dir=side==='L'?1:-1,a=dir===1?0:W,X={a:dir===1?-left:W+right,b:mono?W+right:run}
  const {px,error}=roofRows(reader,parsed.layout,{a,b:run,key:side},X,posts)
  if(error)continue
  const rows=px.map(x=>Math.abs(x-X.a)/cos),length=Math.abs(X.b-X.a)/cos
  const center=(x:number)=>pt(x-dir*s/100*cos*sp.h/2,bays.reduce((a,b)=>a+b,0),h+(mono?x:Math.min(x,width-x,W/2))*s/100+cos*sp.h/2)
  for(let i=1;i<px.length;i++){
   const prev=rows[i-1]!,limit=(rows[i+1]??(length+sp.b/2))-sp.b-prev
   put('gap'+side+i,'פטות '+i+'–'+(i+1),+(rows[i]!-prev).toFixed(2),sp.b,Math.floor(limit*100)/100,center(px[i-1]!),center(px[i]!),dir*50)
   handles[handles.length-1]!.gap={side,index:i,rows,length,cos,width:sp.b}
  }
 }
 return handles
}
export function parameter18(o:StructObj,h:Handle18,n:number,all=false):[string,number|string|number[]]{
 if(!Number.isFinite(n)||n<h.min||(!all&&n>h.max))throw Error('מידה מחוץ לתחום')
 if(h.run)return ['slope',+((n-new Reader(o,shed.params).num('height'))*100/h.run).toFixed(8)]
 if(h.gap){
  const {side,index,rows,length,cos,width}=h.gap
  const cfg=parseLayout(o.params.layout).layout
  const stations=rows.map((r,i)=>all?rows[0]!+i*n:i===index?rows[i-1]!+n:r)
  const spec={...cfg.purlins[side],mode:'manual' as const,measure:'slope' as const,start:'eave' as const,first:0,last:0,stations:stations.map(x=>+x.toFixed(6)).join(' ')}
  const check=purlinDistances(spec,length,cos,width)
  if(check.error||spec.stations.length>=2000)throw Error(check.error||'רשימת תחנות ארוכה מדי')
  cfg.purlins[side]=spec
  return ['layout',JSON.stringify(cfg)]
 }
 if(h.key.startsWith('width')){
  const r=new Reader(o,shed.params),l=parseLayout(o.params.layout).layout
  l.widths=transverse(r.num('span'),r.num('nspan'),l).slice(1)
  l.widths[Number(h.key.slice(5))-1]=n
  return ['layout',JSON.stringify(l)]
 }
 if(h.bay!==undefined){const a=[...new Reader(o,shed.params).spans('bays')];a[h.bay]=n;return ['bays',a]}
 if(h.key==='left'||h.key==='right'){
 const data=parseLayout(o.params.layout)
 if(data.error)throw Error(data.error)
 return ['layout',JSON.stringify({...data.layout,[h.key]:n})]
 }
 return [h.key,n]
}

// One dimension owner for the desktop 3D model.
type P=import('../model/types').Project;type U=import('./store').Ui
const open3d=(ui:U)=>!(ui.slice22||ui.ws==='sheets'||ui.lib||ui.tool||ui.view.k!=='3d'||ui.jointId||ui.partId)
/** שרשראות צירים לקריאה, למבנה שאין לו מידות סככה לעריכה */
export function gridPlan(p:P,ui:U){return open3d(ui)&&!resultOn(get())&&!ui.mode18&&ui.show.grid&&ui.show.axisDims!==false&&!livePlan(p,ui)&&p.objects.length+p.elements.length>0}
export function livePlan(p:P,ui:U){
 if(!open3d(ui))return false
 if(ui.mode18==='dims')return true
 return !resultOn(get())&&!ui.mode18&&ui.show.grid&&ui.show.axisDims!==false&&p.objects.length===1&&dimensions18(p.objects[0]!,true).length>0
}
