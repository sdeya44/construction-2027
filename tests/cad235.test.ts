import {it,expect} from 'vitest'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {dimensions18} from '../src/app/control18'
import {proposal} from '../src/app/edit20'
import {derive} from '../src/connect/engine'
import {buildStructure} from '../src/structures'
import {capPoints} from '../src/app/view/caps235'
import {transform235} from '../src/app/transform235'
import {dist,v3} from '../src/core/vec'
const multi=()=>parseProject(readFileSync('examples/Multi235.k27','utf8')).objects[0]!
it('independent widths retain both adjacent spans and regenerate frame axes',()=>{
 for(const roof of ['mono','double']){
  const o=multi();o.params.roof=roof
  const h=dimensions18(o,true)
  const a=proposal(o,h.find(v=>v.key==='width1')!,7400,'edit',0,12000)
  expect(dimensions18(a.next,true).filter(v=>v.key==='span'||v.key.startsWith('width')).map(v=>v.value)).toEqual([6000,7400,5000])
  const xs=[...new Set(a.built.elems.filter(e=>e.role==='column').map(e=>e.a.x))].sort((a,b)=>a-b)
  expect(xs).toEqual([0,6000,13400,18400])
  const x=proposal(a.next,dimensions18(a.next,true)[0]!,5500,'edit',0,12000)
  expect(dimensions18(x.next,true).filter(v=>v.key.startsWith('width')).map(v=>v.value)).toEqual([7400,5000])
 }
})
it('rotates endpoints and local up around the selected pivot',()=>{
 const e={a:v3(100,0),b:v3(100,0,4000),id:'e',role:'column' as const,profile:'RHS200x200x8'}
 const r=transform235(e,v3(),v3(),90)
 expect(r.a.y).toBeCloseTo(100)
 expect(r.up?.y).toBeCloseTo(1)
 expect(dist(r.a,r.b)).toBeCloseTo(4000)
})
it('triangulates horizontal hollow sections without covering the central void',()=>{
 const m=derive(parseProject(readFileSync('examples/5x10.k27','utf8')))
 const columns=m.members.filter(e=>e.role==='column')
 expect(columns).toHaveLength(4)
 for(const e of columns){
  const pts=capPoints(e,{axis:'z',at:2000,sheet:false,flip:false})
  expect(pts.length).toBeGreaterThan(0)
  let area=0
  for(let i=0;i<pts.length;i+=9)area+=Math.abs((pts[i+3]!-pts[i]!)*(pts[i+7]!-pts[i+1]!)-(pts[i+4]!-pts[i+1]!)*(pts[i+6]!-pts[i]!))/2
  expect(area).toBeGreaterThan(5000);expect(area).toBeLessThan(6500)
 }
})
it('builds repeated larger shed layouts without invalid coordinates or duplicate element IDs',()=>{
 const o=multi();o.params.bays=Array(24).fill(5000);o.params.nspan=6
 const times=[]
 for(let i=0;i<5;i++){
  o.params.slope=5+i
  const start=performance.now(),r=buildStructure(o,12000)
  times.push({ms:Math.round(performance.now()-start),elements:r.elems.length,errors:r.issues.filter(v=>v.severity==='error').map(v=>v.code)})
  expect(r.elems.length).toBeGreaterThan(300)
  expect(new Set(r.elems.map(e=>e.id)).size).toBe(r.elems.length)
  expect(r.elems.every(e=>Number.isFinite(dist(e.a,e.b))&&dist(e.a,e.b)>0)).toBe(true)
 }
 mkdirSync('verify/ui235',{recursive:true})
 writeFileSync('verify/ui235/large.json',JSON.stringify(times))
})
