import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {dimensions18,parameter18} from '../src/app/control18'
import {buildStructure} from '../src/structures'
import {dist} from '../src/core/vec'
import type {StructObj} from '../src/model/types'
const shed=parseProject(readFileSync('examples/5x10.k27','utf8')).objects[0]!
function change(o:StructObj,key:string,v:number){
 const [k,n]=parameter18(o,dimensions18(o).find(x=>x.key===key)!,v)
 return {...o,params:{...o.params,[k]:n}}
}
it('rebuilds both rafters with span, slope and overhang edits',()=>{
 const updated=change(change(change(shed,'span',9500),'slope',7),'left',500)
 const rs=buildStructure(updated).elems.filter(e=>e.role==='rafter')
 expect(rs.length).toBe(2)
 for(const r of rs)expect(dist(r.a,r.b)).toBeCloseTo(11000*Math.hypot(1,.07),5)
 expect(JSON.parse(String(updated.params.layout)).knees).toEqual(JSON.parse(String(shed.params.layout)).knees)
 expect(shed.params.span).toBe(10000)
})
it('local axis dimensions track translation and rotation and retain adjacent bays',()=>{
 const o=change({...shed,params:{...shed.params,bays:[5000,6000]},origin:{x:900,y:500,z:200},rot:90},'bay1',5300)
 expect(o.params.bays).toEqual([5000,5300])
 const dims=dimensions18(change(o,'height',4800))
 const w=dims.find(x=>x.key==='span')!
 expect(w.p).toEqual(o.origin)
 expect(w.end.x).toBeCloseTo(900)
 expect(w.end.y).toBeCloseTo(10500)
 expect(dims.find(x=>x.key==='height')!.end.z).toBe(5000)
})
it('does not offer unsupported handles or accept out-of-range dimensions',()=>{
 expect(dimensions18({...shed,params:{...shed.params,nspan:2}})).toEqual([])
 expect(dimensions18({...shed,params:{...shed.params,layout:'?'}})).toEqual([])
 for(const h of dimensions18(shed))for(const v of [NaN,h.min-1,h.max+1])expect(()=>parameter18(shed,h,v)).toThrow()
})
