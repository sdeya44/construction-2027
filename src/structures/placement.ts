import type {Project,StructObj} from '../model/types'
import {buildStructure,defaultParams,generatorOf} from './index'
import {v3,add,sub,type Vec3} from '../core/vec'

export const corners=['SW','SE','NW','NE'] as const
export type Corner=typeof corners[number]
export type Binding={version:1,parent:string,from:Corner,to:Corner,offset:Vec3,yaw:number}
export const GRID='@modular'
export type Frame={x:number[],y:number[],origin:Vec3,rot:number}
export function turn(v:Vec3,a:number){
 const t=a*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
 return v3(c*v.x-s*v.y,s*v.x+c*v.y,v.z)
}
export function at(f:Frame,k:Corner){
 return add(f.origin,turn(v3(k.endsWith('E')?f.x[f.x.length-1]:f.x[0],k.startsWith('N')?f.y[f.y.length-1]:f.y[0]),f.rot))
}
const sorted=(a:number[])=>[...new Set(a.length?a:[0])].sort((x,y)=>x-y)
export function modularFrame(p:Project):Frame|undefined{
 if(!p.modular24||!p.grid.x.length||!p.grid.y.length)return
 return {x:sorted(p.grid.x.map(a=>a.pos)),y:sorted(p.grid.y.map(a=>a.pos)),rot:0,origin:v3()}
}
const cache=new WeakMap<StructObj,Frame>()
export function local(o:StructObj):Frame{
 const old=cache.get(o);if(old)return old
 // Get axes before projection to the world. A single-axis generator anchors on its origin.
 const g=buildStructure({...o,rot:0,origin:v3()}).grid
 const f={x:sorted(g.x),y:sorted(g.y),origin:o.origin,rot:o.rot}
 cache.set(o,f)
 return f
}
function valid(v:Vec3){return v&&[v.x,v.y,v.z].every(Number.isFinite)}
export function bind(o:StructObj,parent:Frame,id:string,from:Corner,to:Corner):Binding{
 const d=sub(at(local(o),from),at(parent,to))
 return {version:1,parent:id,from,to,offset:turn(d,-parent.rot),yaw:o.rot-parent.rot}
}
export function resolvePlacement(p:Project):Project{
 if(!p.objects.some(o=>o?.placement26!==undefined))return p
 const index=new Map(p.objects.map(o=>[o.id,o]))
 if(index.size!==p.objects.length||index.has(GRID))throw Error('מזהה אגף כפול או שמור')
 const done=new Map<string,StructObj>(),path=new Set<string>()
 function visit(id:string):StructObj{
  const solved=done.get(id);if(solved)return solved
  const o=index.get(id)
  if(!o)throw Error('האגף המקושר חסר. נתקו את הקשר לפני מחיקת האגף.')
  if(path.has(id))throw Error('תלות מעגלית בין אגפים • '+[...path,id].map(k=>index.get(k)?.name).join(' ← '))
  if(!valid(o.origin)||!Number.isFinite(o.rot))throw Error('מיקום אגף לא תקין')
  path.add(id)
  const b=o.placement26
  let out=o
  if(b!==undefined){
   if(!b||b.version!==1||!corners.includes(b.from)||!corners.includes(b.to)||!Number.isFinite(b.yaw)||!valid(b.offset)||typeof b.parent!=='string')throw Error('הגדרת קשר פגומה • '+o.name)
   const parent=b.parent===GRID?modularFrame(p):local(visit(b.parent))
   if(!parent)throw Error('רשת התאים המקושרת חסרה')
   const rot=parent.rot+b.yaw
   const place=add(at(parent,b.to),turn(b.offset,parent.rot))
   const origin=sub(place,at({...local(o),rot,origin:v3()},b.from))
   if(!valid(origin)||!Number.isFinite(rot))throw Error('לא ניתן לחשב את מיקום האגף')
   const d=sub(origin,o.origin)
   if(Math.hypot(d.x,d.y,d.z)>1e-7||o.rot!==rot)out={...o,origin,rot}
  }
  path.delete(id);done.set(id,out);return out
 }
 const objects=p.objects.map(o=>visit(o.id))
 return objects.every((o,i)=>o===p.objects[i])?p:{...p,objects,forces:null,approval:null}
}
// Commands originating outside the link editor may not silently drag a linked child.
export function settleEdit(before:Project,next:Project){
 const map=new Map(before.objects.map(o=>[o.id,o]))
 for(const o of next.objects){
  const old=map.get(o.id)
  if(old&&o.placement26&&old.placement26===o.placement26&&
    (old.rot!==o.rot||old.origin.x!==o.origin.x||old.origin.y!==o.origin.y||old.origin.z!==o.origin.z)){
   const target=resolvePlacement(next).objects.find(a=>a.id===o.id)!
   if(target!==o)throw Error('אגף מקושר • שנו את ההיסט או נתקו את הקשר בחלון אזורים')
  }
 }
 const q=resolvePlacement(next)
 if(before.objects.some(o=>o.placement26)||q.objects.some(o=>o.placement26)){
  if(q.objects.length!==before.objects.length||q.objects.some(o=>{
   const old=map.get(o.id)
   return !old||old.rot!==o.rot||old.origin.x!==o.origin.x||old.origin.y!==o.origin.y||old.origin.z!==o.origin.z||old.params!==o.params
  }))return {...q,approval:null,forces:null}
 }
 return q
}
export function campus(p:Project){
 function obj(id:string,name:string,gen:string,x:number,y:number,params:StructObj['params']):StructObj{
  return {id,name,gen,origin:v3(x,y,0),rot:0,params:{...defaultParams(generatorOf(gen)),...params}}
 }
 const hall=obj('hall','אולם ייצור','shed',0,0,{span:18000,bays:[6000,6000],height:6500})
 const office=obj('office','משרדים','building',19500,0,{bx:[5000],by:[6000,6000],levels:[3600,3200],braced:false})
 office.placement26=bind(office,local(hall),hall.id,'SW','SE')
 const fixed=obj('fixed','גלריה עצמאית','platform',0,-10000,{bx:[6000,6000],by:[5000],height:3800})
 return {...p,objects:[hall,office,fixed],autoConnect:false}
}

// Plan-only SAT on the four grid corners. Does not infer a physical collision or support.
export function intersectGrid(a:Frame,b:Frame){
 const poly=(f:Frame)=>corners.map(c=>at(f,c))
 const A=poly(a),B=poly(b)
 if([a,b].some(f=>f.x.length<2||f.y.length<2))return false
 for(const angle of [a.rot,a.rot+90,b.rot,b.rot+90]){
  const n=turn(v3(1,0,0),angle)
  const dot=(p:Vec3)=>p.x*n.x+p.y*n.y
  const x=A.map(dot),y=B.map(dot)
  if(Math.min(Math.max(...x),Math.max(...y))-Math.max(Math.min(...x),Math.min(...y))<=1e-6)return false
 }
 return true
}
export function gridWarnings(p:Project){
 const list=p.objects.map(o=>({name:o.name,f:local(o)}))
 const grid=modularFrame(p)
 if(grid)list.push({name:'רשת תאים',f:grid})
 const warnings:string[]=[]
 for(let i=0;i<list.length;i++)for(const b of list.slice(i+1)){
  const a=list[i]
  if(intersectGrid(a.f,b.f))warnings.push(a.name+' / '+b.name)
 }
 return warnings
}
