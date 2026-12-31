import {it,expect} from 'vitest'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {dimensions18} from '../src/app/control18'
import {proposal} from '../src/app/edit20'
import {derive} from '../src/connect/engine'
import {buildEnvelope} from '../src/envelope'
import {computeFabrication} from '../src/fab/marks'
import {refusals,openRelease} from '../src/release'
import {sheetSet,allTables} from '../src/drawing/set'
import {dist} from '../src/core/vec'
const project=()=>parseProject(readFileSync('examples/5x10.k27','utf8'))
it('5x10 verifies model, joint references, part register, drawing content and production lock',()=>{
 const p=project(),m=derive(p),env=buildEnvelope(p,m.surfaces),fab=computeFabrication(p,m)
 const beams=m.elems.filter(e=>e.role==='rafter')
 expect(beams.length).toBeGreaterThanOrEqual(2)
 expect(beams.every(e=>e.profile==='IPE300')).toBe(true)
 expect(m.elems.filter(e=>e.role==='column'&&e.profile==='RHS200x200x8')).toHaveLength(4)
 const ids=new Set(m.elems.map(e=>e.id))
 for(const j of m.joints.values())expect(ids.has(j.site.sec.id)).toBe(true)
 expect(fab.parts.length).toBeGreaterThan(0)
 expect(fab.parts.every(x=>!!x.mark&&Number.isFinite(x.weight))).toBe(true)
 const sheets=sheetSet(p,m,fab),tables=allTables(p,m,fab,env)
 expect(sheets.length).toBeGreaterThan(0)
 expect(tables.length).toBeGreaterThan(0)
 for(const s of sheets)expect(s.make().ents.length,s.id).toBeGreaterThan(0)
 const input={kind:'production' as const,p,m,env,fab,current:()=>p}
 mkdirSync('verify/ui23',{recursive:true});if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('verify/ui23/acceptance.json',JSON.stringify({elements:ids.size,nodes:m.joints.size,parts:fab.parts.length,assemblies:fab.assemblies.length,sheets:sheets.length,tables:tables.length,gate:refusals(input),draft:refusals({...input,kind:'draft'})}))
 expect(refusals(input).map(q=>q.code)).toContain('OPEN_CHECKS')
 expect(()=>openRelease(input)).toThrow()
},120000)
it('23 common span and roof run follow mono and pitched sheds',()=>{
 const o=project().objects[0]!
 for(const roof of ['mono','double']){
  const x:typeof o={...o,params:{...o.params,nspan:3,roof,layout:''}}
  const d=dimensions18(x,true)
  expect(d.find(v=>v.key==='high')!.run).toBe(roof==='mono'?30000:5000)
  expect(d.find(v=>v.key==='right')!.p.x).toBeCloseTo(x.origin.x+30000)
  expect(d.filter(v=>v.gap)).toHaveLength(0)
  const h=d.find(v=>v.key==='span')!
  expect(dist(h.p,h.end)).toBeCloseTo(10000)
  const r=proposal(x,h,9000,'edit',0,12000)
  expect(r.next.params.span).toBe(9000)
  expect(r.impact.moved).toBeGreaterThan(0)
  expect(x.params.span).toBe(10000)
 }
})
