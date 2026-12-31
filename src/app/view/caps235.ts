import * as T from 'three'
import {actualSection} from '../../geometry/kernel'
import {v3} from '../../core/vec'
import type {Member} from '../../model/types'
import type {Slice22} from './detail22'
export function capPoints(m:Member,c:Slice22){
 const axes=[v3(1),v3(0,1),v3(0,0,1)],i='xyz'.indexOf(c.axis)
 const n=axes[i]!,x=axes[(i+1)%3]!,y=axes[(i+2)%3]!
 const {loops,area}=actualSection(m,{origin:v3(),n,x,y},c.at)
 if(!loops.length||area<.0001)return []
 const path=new T.ShapePath()
 for(const loop of loops){
  loop.forEach(([u,v],j)=>j?path.lineTo(u,v):path.moveTo(u,v))
  path.currentPath?.closePath()
 }
 const pts:number[]=[],a=c.at+(c.flip?-.015:.015)
 let sum=0
 for(const shape of path.toShapes(true)){
  const {shape:outer,holes}=shape.extractPoints(1)
  const tris=T.ShapeUtils.triangulateShape(outer,holes),all=[...outer,...holes.flat()]
  for(const tri of tris){
   const [p,q,r]=tri.map(t=>all[t]!) as [T.Vector2,T.Vector2,T.Vector2]
   sum+=Math.abs((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x))/2
   for(const v of [p,q,r])pts.push(a*n.x+v.x*x.x+v.y*y.x,a*n.y+v.x*x.y+v.y*y.y,a*n.z+v.x*x.z+v.y*y.z)
  }
 }
 if(Math.abs(sum-area)>Math.max(.01,area*1e-5))throw Error('שטח החתך אינו תואם למוצק')
 return pts
}
export function caps235(group:T.Group,ranges:{box:T.Box3;m:Member}[],c:Slice22){
 const pts:number[]=[];let failed=0
 for(const {box,m} of ranges){
  if(box.min[c.axis]>=c.at||box.max[c.axis]<=c.at)continue
  try{for(const v of capPoints(m,c))pts.push(v)}catch{failed++}
 }
 if(pts.length){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  group.add(new T.Mesh(g,new T.MeshBasicMaterial({color:0xf9a138,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})))
 }
 return failed
}
