import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {dimensions18} from '../src/app/control18'
import {buildStructure} from '../src/structures'
import type {StructObj} from '../src/model/types'
const shed=parseProject(readFileSync('examples/5x10.k27','utf8')).objects[0]!
import {proposal,column20} from '../src/app/edit20'
function edit(o:StructObj,key:string,op:string,v?:number){
 const h=dimensions18(o).find(x=>x.key===key)!
 return proposal(o,h,v??h.value,op,0,12000)
}
it('edits axes while preserving the original end frames',()=>{
 const old=buildStructure(shed).elems.filter(e=>e.role==='column')
 const a=edit(shed,'bay0','split')
 expect(a.next.params.bays).toEqual([2500,2500])
 for(const e of old)expect(a.built.elems.find(x=>x.id===e.id)?.a).toEqual(e.a)
 const inner=a.added.find(e=>e.role==='column')!
 expect(column20(a.next,inner.id)?.key).toBe('bay0')
 expect(edit(a.next,'bay0','merge').next.params.bays).toEqual([5000])
})
it('adds and restores rows without editing the original shed',()=>{
 const a=edit(shed,'gapL1','insert')
 expect(a.built.elems.filter(e=>e.role==='purlin').length).toBe(10)
 expect(edit(a.next,'gapL1','auto').built.elems.filter(e=>e.role==='purlin').length).toBe(9)
 expect(()=>edit(shed,'gapL1','edit',9000)).toThrow()
})
it('changes an overhang and preview matches rebuilt elements',()=>{
 const a=edit(shed,'right','edit',800)
 expect(a.added.some(e=>e.role==='rafter')).toBe(true)
 expect(a.removed.some(e=>e.role==='column')).toBe(false)
 expect(buildStructure(a.next).elems).toEqual(a.built.elems)
})
