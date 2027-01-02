import * as T from 'three'
import {HW} from '../../connect/builder'
import type {Model} from '../../connect/engine'
import type {Member} from '../../model/types'
import type {Vec3} from '../../core/vec'
const V=(a:Vec3)=>new T.Vector3(a.x,a.y,a.z)
export function hardware22(group:T.Group,planes:T.Plane[],m:Model,visible:Member[],welds:boolean){
 const ids=new Set(visible.map(e=>e.id)),rings:T.Matrix4[]=[],beads:T.Matrix4[]=[]
 const z=new T.Vector3(0,0,1)
 for(const c of m.connections){
  for(const b of c.bolts){
   const hw=HW[b.d]
   if(!hw||!ids.has(b.id+'.N')||b.rod)continue
   const dir=V(b.axis).normalize(),p=V(b.p).addScaledVector(dir,b.standard==='עוגן'?-hw.w:b.grip)
   rings.push(new T.Matrix4().compose(p,new T.Quaternion().setFromUnitVectors(z,dir),new T.Vector3(hw.D/2,hw.D/2,hw.w)))
  }
  if(welds)for(const w of c.welds){
   if(!w.between.every(id=>ids.has(id)))continue
   for(const seg of w.seam?.length?w.seam:[{a:w.from,b:w.to}]){
    const p=V(seg.a),d=V(seg.b).sub(p),l=d.length()
    if(l<.01||!Number.isFinite(l)||!(w.a>0))continue
    beads.push(new T.Matrix4().compose(p,new T.Quaternion().setFromUnitVectors(z,d.normalize()),new T.Vector3(w.a,w.a,l)))
   }
  }
 }
 function instances(g:T.BufferGeometry,matrices:T.Matrix4[],color:string){
  const mat=new T.MeshStandardMaterial({color,roughness:.36,metalness:.65,clippingPlanes:planes})
  const mesh=new T.InstancedMesh(g,mat,matrices.length)
  matrices.forEach((v,i)=>mesh.setMatrixAt(i,v));mesh.frustumCulled=false;group.add(mesh)
 }
 if(rings.length){
  const s=new T.Shape(),hole=new T.Path()
  s.absarc(0,0,1,0,2*Math.PI,false);hole.absarc(0,0,.56,0,2*Math.PI,true);s.holes.push(hole)
  instances(new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false,curveSegments:18}),rings,'#dde3e8')
 }
 if(beads.length)instances(new T.CylinderGeometry(1,1,1,10).rotateX(Math.PI/2).translate(0,0,.5),beads,'#cf9044')
}
export type Slice22={axis:'x'|'y'|'z';at:number;flip:boolean;sheet:boolean}
export function section22(group:T.Group,box:T.Box3,cut:Slice22,mesh:T.Mesh|null){
 const {axis,at}=cut,n=new T.Vector3();n[axis]=cut.flip?1:-1
 const plane=new T.Plane(n,-n[axis]*at)
 const center=box.getCenter(new T.Vector3()),s=box.getSize(new T.Vector3())
 center[axis]=at
 const g=new T.PlaneGeometry((axis==='x'?s.z:s.x)+400,(axis==='y'?s.z:s.y)+400)
 g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),n))
 g.translate(center.x,center.y,center.z)
 if(cut.sheet){
  group.add(new T.Mesh(g,new T.MeshBasicMaterial({color:0x11a3bb,opacity:.09,transparent:true,side:T.DoubleSide,depthWrite:false})))
  group.add(new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({color:0x1689a3})))
 }else g.dispose()
 const pos=mesh?.geometry.getAttribute('position'),lines:number[]=[]
 if(pos){
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),p=new T.Vector3()
  function edge(u:T.Vector3,v:T.Vector3){
   if((u[axis]<at)===(v[axis]<at))return
   p.lerpVectors(u,v,(at-u[axis])/(v[axis]-u[axis])).addScaledVector(n,-.2)
   lines.push(p.x,p.y,p.z)
  }
  for(let i=0;i<pos.count;i+=3){
   a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+1);c.fromBufferAttribute(pos,i+2)
   edge(a,b);edge(b,c);edge(c,a)
  }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(lines,3))
 group.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:0xff7c0c})))
 return plane
}
