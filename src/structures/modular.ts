import {cell,checkRules,trimmers,impact,type FloorRules} from './storeys'
import {buildStructure,defaultParams,generatorOf} from './index'
import {cum} from './kit'
import type {Project,Grid,Elem} from '../model/types'
import {getProfile} from '../profiles/library'

export type Layout={x:number[],y:number[],z:number[],cells:number[][];rules?:FloorRules}
export const initialLayout=():Layout=>({x:[6000,6000,6000,6000],y:[5000,5000,5000],z:[4200,3600,3600,3600],cells:[[1,2,2,0],[1,4,4,2],[1,4,4,2]]})
const spans=(a:number[])=>a.slice(1).map((n,i)=>n-a[i])
export function layout(p:Project):Layout{
 if(!p.elements.length&&!p.objects.length&&!p.grid.levels.length&&!p.grid.x.length&&!p.grid.y.length)return initialLayout()
 const x=spans(p.grid.x.map(a=>a.pos)),y=spans(p.grid.y.map(a=>a.pos)),z=spans([0,...p.grid.levels.map(a=>a.z)])
 return {x,y,z,cells:p.modular24?.cells??[],rules:p.modular24?.rules}
}
function check(d:Layout){
 for(const k of ['x','y','z'] as const){
  const min=k==='z'?2000:800,max=k==='z'?9000:15000
  if(!d[k].length||d[k].length>40||d[k].some(n=>!Number.isFinite(n)||n<min||n>max))throw Error(k+' • טווח מותר '+min+' עד '+max+' מ״מ, עד 40 מרווחים')
 }
 if(d.cells.length){
  if(d.cells.length!==d.y.length||d.cells.some(row=>!Array.isArray(row)||row.length!==d.x.length||row.some(h=>!Number.isInteger(h)||h<0||h>d.z.length)))throw Error('מספר קומות לא חוקי')
  checkRules(d)
  const count=d.cells.flat().reduce((a,b)=>a+b,0)
  if(!count||count>400)throw Error('יש להגדיר בין 1 ל־400 תאי קומה פעילים')
 }
}
function gridOf(d:Layout,old:Grid):Grid{
 const axes=(k:'x'|'y')=>cum(d[k]).map((v,i)=>({pos:v+(old[k][0]?.pos??0),label:old[k][i]?.label||(k==='x'&&i<26?String.fromCharCode(65+i):String(i+1))}))
 return {x:axes('x'),y:axes('y'),levels:cum(d.z).slice(1).map((z,i)=>({z,label:old.levels[i]?.label||'L'+(i+1)}))}
}
// Native one-bay frames share a single support at each grid intersection.
// IDs describe grid topology, never dimensions or the order of zone construction.
export function frame(d:Layout,grid:Grid):Elem[]{
 check(d)
 const out=new Map<string,Elem>(),defaults=defaultParams(generatorOf('building'))
 d.cells.forEach((row,j)=>row.forEach((height,i)=>{
  for(let k=0;k<height;k++){
   const origin={x:grid.x[i].pos,y:grid.y[j].pos,z:grid.levels[k-1]?.z??0}
   const {elems}=buildStructure({gen:'building',id:'unit',name:'תא',origin,rot:0,params:{...defaults,bx:[d.x[i]],by:[d.y[j]],levels:[d.z[k]],braced:false,column:'HEB320',beamX:'IPE400',beamY:'IPE400',joist:'IPE300',joistStep:3000}})
   const rule=d.rules?.[cell(i,j,k)]
   if(rule&&rule!=='skip'){
    for(const e of trimmers(elems,rule,origin.x,origin.y,d.x[i],d.y[j],grid.levels[k].z)){
     const id=['M24',e.id,i,j,k+1].join('-')
     out.set(id,{...e,id,objId:undefined})
    }
   }
   let secondary=0
   for(const e of elems){
    const x=i+Number(e.a.x===grid.x[i+1].pos),y=j+Number(e.a.y===grid.y[j+1].pos)
    const tag=e.role==='column'?'C':e.a.x!==e.b.x?'X':e.a.x===origin.x||x>i?'Y':'J'+(++secondary)
    if(rule==='skip'&&e.role!=='column'||rule&&tag.startsWith('J'))continue
    const id=['M24',tag,x,y,k+1].join('-')
    if(!out.has(id))out.set(id,{...e,id,objId:undefined})
   }
  }
 }))
 return [...out.values()]
}
export const depth=(e:Elem)=>getProfile(e.profile).props.h
export function level(e:Elem,g:Grid){
 const top=e.role==='column'?Math.max(e.a.z,e.b.z):e.a.z+depth(e)/2
 return g.levels.findIndex(l=>Math.abs(l.z-top)<.1)
}
function shift(e:Elem,z:number):Elem{return {...e,a:{...e.a,z:e.a.z+z},b:{...e.b,z:e.b.z+z}}}
function section(e:Elem,profile:string){
 if(e.profile===profile)return e
 const next={...e,profile}
 return e.role==='beam'?shift(next,(depth(e)-depth(next))/2):next
}
function fit(p:Project,g:Grid){
 const map=(k:'x'|'y',v:number)=>{
  const old=p.grid[k],i=Math.max(0,old.findIndex(a=>a.pos>=v)-1)
  if(v<=old[0].pos)return v
  if(v>=old.at(-1)!.pos)return v+g[k].at(-1)!.pos-old.at(-1)!.pos
  // Preserve local eccentricities near axes, including paired girders.
  for(const n of [i,i+1])if(Math.abs(v-old[n].pos)<=250)return v+g[k][n].pos-old[n].pos
  // Interpolate the clear interval monotonically so that nearby points cannot swap sides.
  const half=(old[i+1].pos+old[i].pos)/2
  if(Math.abs(half-v)<.001)return (g[k][i+1].pos+g[k][i].pos)/2
  if(g[k][i].pos===old[i].pos&&g[k][i+1].pos===old[i+1].pos)return v
  const fraction=(v-old[i].pos-250)/(old[i+1].pos-old[i].pos-500)
  return g[k][i].pos+250+fraction*(g[k][i+1].pos-g[k][i].pos-500)
 }
 const heights=new Map([[0,0],...p.grid.levels.map((a,i):[number,number]=>[a.z,g.levels[i].z])])
 return p.elements.map(e=>{
  const k=level(e,p.grid)
  if(k<0||e.roll||e.up||!(e.role==='column'&&e.a.x===e.b.x&&e.a.y===e.b.y||e.role==='beam'&&e.a.z===e.b.z))throw Error('אלמנט שאינו קשור למפלס אופקי • '+e.id)
  const point=(v:Elem['a'])=>{
   const z=e.role==='column'?heights.get(v.z):v.z+g.levels[k].z-p.grid.levels[k].z
   if(z===undefined)throw Error('קצה עמוד מחוץ למפלס • '+e.id)
   return {x:map('x',v.x),y:map('y',v.y),z}
  }
  return {...e,a:point(e.a),b:point(e.b)}
 })
}
export function regenerate(p:Project,d:Layout,mode:"safe"|"preview"|"confirmed"="safe"):Project{
 if(p.objects.length&&!p.modular24)throw Error('מבנה ממחולל נשאר בעורך המבנה שלו. התחילו פרויקט ריק למידול אזורים.')
 check(d)
 const grid=gridOf(d,p.grid),old=layout(p)
 let elements:Elem[]
 if(!p.elements.length){
  if(!d.cells.length)throw Error('נדרש פרויקט חדש עם רשת אזורים')
  elements=frame(d,grid)
 }else{
  check(old)
  if(p.elements.some(e=>p.overrides[e.id]))throw Error("קיימות דריסות מקומיות. יש לבדוק אותן לפני שינוי רשת.")
  if((['x','y','z'] as const).some(key=>d[key].length!==old[key].length))throw Error('לא ניתן לשנות את מספר הצירים במודל קיים')
  if(!p.modular24){
   if(d.cells.length)throw Error('אין להחליף שלד קיים')
   elements=fit(p,grid)
  }else{
   if(![1,2].includes(p.modular24.version)||!old.cells.length||!d.cells.length)throw Error('הגדרת האזורים פגומה')
   const current=new Map(p.elements.map(e=>[e.id,e]))
   const baseline=frame(old,p.grid)
   if(current.size!==baseline.length||baseline.some(e=>{
    const c=current.get(e.id)
    if(!c||c.role!==e.role||c.up||c.roll)return true
    const a=section(e,c.profile)
    return (['x','y','z'] as const).some(k=>Math.abs(a.a[k]-c.a[k])>.01||Math.abs(a.b[k]-c.b[k])>.01)
   }))throw Error('זוהו עריכות גאומטריה ידניות. הבנייה נעצרה כדי לשמור אותן.')
   elements=frame(d,grid).map(e=>{
    const c=current.get(e.id)
    if(!c)return e
    const n=section(e,c.profile)
    return {...c,a:n.a,b:n.b}
   })
   const {removed,blocks}=impact(p,elements)
   if(mode!=='preview'&&blocks.length)throw Error(blocks.join(', '))
   if(removed.length&&mode==="safe")throw Error('שינוי זה ימחק אלמנטים קיימים. ניתן להרחיב אזורים או לשנות מידות בלי למחוק.')
  }
 }
 for(const {a,b,id} of elements){
  const length=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  if(!Number.isFinite(length)||length<1)throw Error('אורך אלמנט לא תקין • '+id)
 }
 if(new Set(elements.map(e=>e.id)).size!==elements.length)throw Error('מזהה כפול')
 return {...p,grid,elements,...(d.cells.length?{modular24:{version:2 as const,cells:d.cells,rules:d.rules}}:{})}
}
// Match equivalent members by plan geometry, excluding local profile exceptions.
export function peers(p:Project,e:Elem,lo:number,hi:number){
 const same=(a:Elem['a'],b:Elem['a'])=>Math.hypot(a.x-b.x,a.y-b.y)<.01
 return p.elements.filter(t=>{
  if(t.role!==e.role||t.profile!==e.profile||!(same(e.a,t.a)&&same(e.b,t.b)||same(e.a,t.b)&&same(e.b,t.a)))return false
  const k=level(t,p.grid)
  return k>=lo&&k<=hi
 })
}
export function revise(p:Project,e:Elem,lo:number,hi:number,profile:string){
 getProfile(profile)
 const targets=new Set(peers(p,e,lo,hi))
 if(!targets.has(e))throw Error('הבחירה מחוץ לטווח הקומות')
 return {...p,elements:p.elements.map(t=>targets.has(t)?section(t,profile):t)}
}
