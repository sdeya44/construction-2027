import {add,cross,dot,len,norm,scale,type Vec3} from '../core/vec'
import type {DerivedModel,ResolvedCoreCut} from '../model/types'
import {boltsThrough,ventHoles,type MarkedPart} from './marks'
import {spans} from '../geometry/walls'
import {localFrame} from '../geometry/frame'
import {machinedSolid,machiningMeasures,shopVolume} from '../geometry/kernel'
import {memberSolid,slotsRegisteredOf} from '../geometry/solid'
import {getMaterial} from '../profiles/materials'

const N=64
export function drillContour(d:number):[number,number][]{
 if(!Number.isFinite(d)||d<=0)throw Error('קוטר חסר')
 return Array.from({length:N},(_,i)=>[Math.cos(2*Math.PI*i/N)*d/2,Math.sin(2*Math.PI*i/N)*d/2])
}
type Bore={id:string;d:number;at:Vec3;axis:Vec3;depth:number;volume:number}
function resolve(m:DerivedModel,p:MarkedPart){
 const q=m.byId.get(p.memberId)!
 const raw=q.machining?.length?machinedSolid(q):memberSolid(q)
 const bores:Bore[]=[],warnings:string[]=[]
 try{
  if(m.parts.filter(x=>x.memberId===p.memberId).length!==1)throw Error('איבר מפוצל מוצג בשלמותו')
  if(p.holes.length&&slotsRegisteredOf(q)?.length)throw Error('חריץ קצה דורש בדיקה נפרדת')
  const bolts=boltsThrough(m,q.id),vents=ventHoles(q,m),frame=localFrame(q)
  const ops:ResolvedCoreCut[]=[]
  for(const h of p.holes){
   if(h.slot)throw Error('קדח אובלי אינו נתמך בתצוגת הקידוח')
   const vent=h.boltId.startsWith('VENT.')?vents[Number(h.boltId.slice(5))-1]:undefined
   const candidates=bolts.filter(b=>b.id===h.boltId)
   const b=candidates.length===1?candidates[0]:undefined
   const source=vent??b
   if(!source||Math.abs(len(source.axis)-1)>.0001||h.d!==(vent?.d??b?.hole))throw Error('ייחוס קדח שגוי או חסר')
   const n=norm(source.axis),layers=spans(q,source.p,n)
   // Limit the drill to the target wall. Never extend it across a profile gap.
   const hits=layers.filter(t=>vent?t.t0<.1&&t.t1>0:b!.grip>0?t.t0>=-.05&&t.t1<=b!.grip+.05:true)
   if(hits.length!==1)throw Error('לא זוהתה דופן יחידה לקדח '+h.boltId)
   const {t0,t1}=hits[0],depth=t1-t0,origin=add(source.p,scale(n,(t0+t1)/2))
   const x=norm(cross(n,Math.abs(dot(n,frame.ex))<.9?frame.ex:frame.u)),y=cross(n,x)
   if(!(depth>.01))throw Error('עומק חומר חסר')
   ops.push({id:h.boltId,jointId:b?.connId??q.id,target:q.id,kind:'round',origin,x,y,n,contour:drillContour(h.d),depth:depth+(vent?Math.min(h.d,...layers.filter(t=>t!==hits[0]).map(t=>Math.min(Math.abs(t.t0-t1),Math.abs(t.t1-t0)))):.1),pieces:1})
   bores.push({id:h.boltId,d:h.d,at:origin,axis:n,depth,volume:0})
  }
  const copy=ops.length?{...q,machining:[...(q.machining??[]),...ops]}:q
  const before=shopVolume(q),after=shopVolume(copy)
  const rows=ops.length?machiningMeasures(copy).slice(-ops.length):[]
  rows.forEach((r,i)=>{
   const z=bores[i],expected=N*Math.sin(2*Math.PI/N)*z.d*z.d*z.depth/8
   if(!Number.isFinite(r.removed)||Math.abs(r.removed-expected)>Math.max(.1,expected*.002))warnings.push(r.id+' · נפח הגריעה שונה מגליל מלא ב־'+(100*Math.abs(r.removed-expected)/expected).toFixed(2)+'%')
   z.volume=r.removed
  })
  if(!Number.isFinite(after)||after<=0||Math.abs(before-after-bores.reduce((s,x)=>s+x.volume,0))>Math.max(.1,before*1e-8))throw Error('מאזן נפח לא תקין')
  return {solid:ops.length?machinedSolid(copy):raw,before,after,bores,net:warnings.length?null:after*getMaterial(p.material).density/1e9,issue:warnings.join(' • ')}
 }catch(e){return {solid:raw,bores:[] as Bore[],issue:(e as Error).message,before:null,after:null,net:null}}
}
const cache=new WeakMap<DerivedModel,WeakMap<MarkedPart,ReturnType<typeof resolve>>>()
export function shopPart(m:DerivedModel,p:MarkedPart){
 let index=cache.get(m);if(!index){index=new WeakMap();cache.set(m,index)}
 const hit=index.get(p);if(hit)return hit
 const x=resolve(m,p);index.set(p,x);return x
}
