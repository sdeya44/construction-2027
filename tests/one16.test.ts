import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {derive} from '../src/connect/engine'
import {computeFabrication} from '../src/fab/marks'
import {shopPart} from '../src/fab/shop16'
import {traceAssembly} from '../src/fab/one'
import {sheetSet} from '../src/drawing/set'
import {linkedSheets} from '../src/app/panels/Workshop16'
import {add,scale} from '../src/core/vec'
import {Raycaster,Vector3,DoubleSide,MeshBasicMaterial,Mesh,BufferGeometry,Float32BufferAttribute} from 'three'
it('links 82 parts, checks wall volumes, through-bores and undrilled opposite flange',()=>{
 const p=parseProject(readFileSync('examples/5x10.k27','utf8')),m=derive(p),f=computeFabrication(p,m),before=JSON.stringify(f.parts)
 const all=f.parts.map(t=>shopPart(m,t))
 expect(all.filter(t=>t.issue).map(t=>t.issue)).toEqual([])
 expect(all.length).toBe(82)
 expect(all.flatMap(t=>t.bores)).toHaveLength(220)
 const refs=sheetSet(p,m,f)
 for(const a of f.assemblies){
  const pack=traceAssembly(m,f,a.id),group=linkedSheets(refs,pack)
  expect(group.filter(x=>x.kind==='part').length).toBe(new Set(pack.parts.map(x=>x.mark)).size)
  expect(group.filter(x=>x.kind==='assembly').length).toBe(a.parts.length>1?1:0)
  expect(new Set(group.map(x=>x.id)).size).toBe(group.length)
 }
 for(const part of f.parts){
  const d=shopPart(m,part)
  expect(d.bores).toHaveLength(part.holes.length)
  expect(d.net).toBeGreaterThan(0)
  for(const h of d.bores)expect(Math.abs(h.volume/(Math.PI*h.d**2*h.depth/4)-1)).toBeLessThan(.004)
  if(part.mark==='pl2')expect(d.after!).toBeCloseTo((142.5*130-2*Math.PI*6.5**2)*8,-1)
  if(part.mark==='r1'){
   const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(d.solid.tris,3))
   const obj=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}))
   for(const h of d.bores){
    const a=add(h.at,scale(h.axis,-20))
    const hits=new Raycaster(new Vector3(a.x,a.y,a.z),new Vector3(h.axis.x,h.axis.y,h.axis.z)).intersectObject(obj,false)
    expect(hits[0]?.distance).toBeGreaterThan(280)
    expect(hits[0]?.distance).toBeLessThan(330)
   }
   g.dispose();obj.material.dispose()
  }
 }
 expect(JSON.stringify(f.parts)).toEqual(before)
 const plate=f.parts.find(t=>t.mark==='pl2')!
 for(const change of [{slot:30},{boltId:'missing'},{d:-5}]){
 const bad={...plate,holes:plate.holes.map((x,i)=>i?x:{...x,...change})}
 expect(shopPart(m,bad).net).toBeNull()
 }
},120000)
