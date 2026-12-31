import {add,sub,rotateAxis,v3,norm,dot,type Vec3} from '../core/vec'
import type {Elem} from '../model/types'
export function transform235(e:Elem,base:Vec3,d:Vec3,angle:number){
 const z=v3(0,0,1),rot=(p:Vec3)=>rotateAxis(p,z,angle*Math.PI/180)
 const pt=(p:Vec3)=>add(add(base,rot(sub(p,base))),d)
 if(!angle)return {...e,a:add(e.a,d),b:add(e.b,d)}
 const axis=norm(sub(e.b,e.a)),up=e.up??z
 const ref=Math.abs(dot(axis,up))>.999?(Math.abs(axis.z)>.9?v3(1):z):up
 return {...e,a:pt(e.a),b:pt(e.b),up:rot(ref)}
}
